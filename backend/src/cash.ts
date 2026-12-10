import {Prisma,PrismaClient} from '@prisma/client';
import {BadRequestException,ConflictException,ForbiddenException,NotFoundException,UnauthorizedException} from '@nestjs/common';
import {readSession} from './auth';
import {hasRole, allowed } from './access';
import {periodGuard,monthOf} from './period';
import {auditCorrection,financeConflict,guardCorrectionPeriods} from './finance-correction';
const zero=new Prisma.Decimal(0);
function str(v:unknown,max=200){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new BadRequestException('Invalid text');return v.trim();}
function money(v:unknown){try{if(typeof v!=='string'||!/^\d{1,18}(\.\d{1,2})?$/.test(v))throw Error();return new Prisma.Decimal(v)}catch{throw new BadRequestException('Invalid amount')}}
type CashPosting={accountId:string;reference:string;date:Date;amount:Prisma.Decimal;description:string;source:string;sourceId?:string};
type PostingBalance=Pick<CashPosting,'date'|'amount'>;

function postingDate(date:Date){
 const now=new Date();
 const vnDay=(d:Date)=>Math.floor((d.getTime()+25200000)/86400000);
 return vnDay(date)===vnDay(now)&&(date.getTime()+25200000)%86400000===0?now:date;
}
async function assertCashBalance(tx:Prisma.TransactionClient,accountId:string,entry?:PostingBalance,ignoreId?:string,opening?:Prisma.Decimal){
 const account=await tx.cashAccount.findUnique({where:{id:accountId}});
 if(!account||entry&&(!Number.isFinite(+entry.date)||entry.date<account.openedAt||entry.date>new Date()||entry.amount.isZero()))
  throw new BadRequestException('Tài khoản, số tiền hoặc ngày ghi sổ không hợp lệ.');
 const entries=await tx.cashEntry.findMany({
  where:{accountId,...(ignoreId?{id:{not:ignoreId}}:{})},select:{date:true,amount:true},
 });
 const timeline=new Map<number,Prisma.Decimal>();
 for(const row of entry?[...entries,entry]:entries)
  timeline.set(+row.date,(timeline.get(+row.date)??zero).plus(row.amount));
 let balance=opening??account.opening;
 for(const timestamp of [...timeline.keys()].sort((a,b)=>a-b)){
  balance=balance.plus(timeline.get(timestamp)!);
  if(balance.lt(0))throw new BadRequestException('Insufficient cash balance: thao tác làm quỹ âm tại một thời điểm.');
 }
}
export async function cashPost(tx:Prisma.TransactionClient,input:CashPosting){
 const data={...input,date:postingDate(input.date)};
 await assertCashBalance(tx,data.accountId,data);
 return tx.cashEntry.create({data});
}
export async function correctCashPosting(tx:Prisma.TransactionClient,old:{id:string;accountId:string;date:Date}|null,input?:CashPosting) {
 if(!old)return input?cashPost(tx,input):null;
 await guardCorrectionPeriods(tx,old.date,...(input?[input.date]:[]));
 if(!input){
  await assertCashBalance(tx,old.accountId,undefined,old.id);
  return tx.cashEntry.delete({where:{id:old.id}});
 }
 const data={...input,date:+input.date===+old.date?old.date:postingDate(input.date)};
 if(data.accountId!==old.accountId)await assertCashBalance(tx,old.accountId,undefined,old.id);
 await assertCashBalance(tx,data.accountId,data,old.id);
 return tx.cashEntry.update({where:{id:old.id},data});
}
export class CashService{
 constructor(private db:PrismaClient){}
 private async auth(token:string,action:'read'|'write'){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();if(!allowed(u,'finance',action))throw new ForbiddenException();return u;}
 async accounts(token:string){await this.auth(token,'read');return this.db.$transaction(async tx=>{const accounts=await tx.cashAccount.findMany({orderBy:{code:'asc'}});const sums=await tx.cashEntry.groupBy({by:['accountId'],_sum:{amount:true}});const map=new Map(sums.map(s=>[s.accountId,s._sum.amount??zero]));return accounts.map(a=>({...a,balance:a.opening.plus(map.get(a.id)??zero)}));},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});}
 async create(token:string,b:Record<string,unknown>){const u=await this.auth(token,'write');if(!hasRole(u,'ADMIN'))throw new ForbiddenException();const code=str(b.code,100),name=str(b.name),kind=str(b.kind),opening=money(b.opening);if(!['CASH','BANK'].includes(kind))throw new BadRequestException('Invalid account type');return this.db.$transaction(async tx=>{const openedAt=new Date();await periodGuard(tx,monthOf(openedAt));const a=await tx.cashAccount.create({data:{code,name,kind,opening,openedAt}});await tx.audit.create({data:{userId:u.id,action:'CREATE_CASH_ACCOUNT',entity:'CashAccount',entityId:a.id}});return a;});}
 async post(token:string,b:Record<string,unknown>){const u=await this.auth(token,'write'),accountId=str(b.accountId),reference=str(b.reference,100),description=str(b.description,500),amount=money(b.amount),kind=str(b.kind);if(amount.isZero()||!['IN','OUT','TRANSFER'].includes(kind))throw new BadRequestException('Invalid voucher');return this.db.$transaction(async tx=>{const date=new Date();await periodGuard(tx,monthOf(date));const e=await cashPost(tx,{accountId,reference:kind==='TRANSFER'?reference+':OUT':reference,date,amount:kind==='IN'?amount:amount.neg(),description,source:kind==='TRANSFER'?'TRANSFER':'MANUAL'});if(kind==='TRANSFER'){const dest=str(b.destination);if(dest===accountId)throw new BadRequestException('Same account');await cashPost(tx,{accountId:dest,reference:reference+':IN',date,amount,description,source:'TRANSFER'});}await tx.audit.create({data:{userId:u.id,action:kind,entity:'CashEntry',entityId:e.id}});return e;},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 async changeAccount(token:string,id:string,input?:Record<string,unknown>){
  const user=await this.auth(token,'write');
  if(!hasRole(user,'ADMIN'))throw new ForbiddenException();
  const data=input?{code:str(input.code,100),name:str(input.name),kind:str(input.kind),opening:money(input.opening)}:null;
  if(data&&!['CASH','BANK'].includes(data.kind))throw new BadRequestException('Loại tài khoản không hợp lệ.');
  return this.db.$transaction(async tx=>{
   const account=await tx.cashAccount.findUnique({where:{id},include:{_count:{select:{entries:true}}}});
   if(!account)throw new NotFoundException('Không tìm thấy tài khoản quỹ.');
   if(!data&&account._count.entries)throw new ConflictException('Tài khoản còn giao dịch. Xử lý các chứng từ liên kết trước khi xóa.');
   if(!data||!data.opening.eq(account.opening)||data.kind!==account.kind){
    await guardCorrectionPeriods(tx,account.openedAt);
    if(data)await assertCashBalance(tx,id,undefined,undefined,data.opening);
   }
   const result=data?await tx.cashAccount.update({where:{id},data}):await tx.cashAccount.delete({where:{id}});
   await auditCorrection(tx,user.id,'CashAccount',id,account,!!data);
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch(financeConflict);
 }
 async changeManualEntry(token:string,id:string,input?:Record<string,unknown>){
  const user=await this.auth(token,'write');
  if(!hasRole(user,'ADMIN'))throw new ForbiddenException();
  const data=input?{reference:str(input.reference,100),description:str(input.description,500),amount:money(input.amount)}:null;
  return this.db.$transaction(async tx=>{
   const entry=await tx.cashEntry.findUnique({where:{id}});
   if(!entry)throw new NotFoundException('Không tìm thấy phiếu quỹ.');
   if(entry.source!=='MANUAL')throw new ConflictException('Phiếu liên kết hoặc chuyển nội bộ phải được điều chỉnh từ nghiệp vụ gốc.');
   const result=await correctCashPosting(tx,entry,data?{
    ...data,accountId:entry.accountId,date:entry.date,source:'MANUAL',amount:entry.amount.lt(0)?data.amount.neg():data.amount,
   }:undefined);
   await auditCorrection(tx,user.id,'CashEntry',id,entry,!!data);
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch(financeConflict);
 }
 async daily(token:string,month:string){
  await this.auth(token,'read');
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw new BadRequestException('Invalid month');
  const [year,number]=month.split('-').map(Number);
  const start=new Date(Date.UTC(year,number-1,1)-25200000);
  const end=new Date(Date.UTC(year,number,1)-25200000);
  return this.db.$transaction(async tx=>{
   const [opening,prior,newAccounts,entries]=await Promise.all([
    tx.cashAccount.aggregate({where:{openedAt:{lt:start}},_sum:{opening:true}}),
    tx.cashEntry.aggregate({where:{date:{lt:start}},_sum:{amount:true}}),
    tx.cashAccount.findMany({where:{openedAt:{gte:start,lt:end}},select:{openedAt:true,opening:true}}),
    tx.$queryRaw<{day:string;inflow:Prisma.Decimal;outflow:Prisma.Decimal;net:Prisma.Decimal}[]>`
     SELECT to_char("date" + interval '7 hours','YYYY-MM-DD') AS day,
      COALESCE(sum(amount) FILTER (WHERE amount > 0 AND source <> 'TRANSFER'),0) AS inflow,
      COALESCE(-sum(amount) FILTER (WHERE amount < 0 AND source <> 'TRANSFER'),0) AS outflow,
      sum(amount) AS net
     FROM "CashEntry" WHERE "date" >= ${start} AND "date" < ${end} GROUP BY 1
    `,
   ]);
   const key=(date:Date)=>new Date(+date+25200000).toISOString().slice(0,10);
   const added=new Map<string,Prisma.Decimal>();
   for(const account of newAccounts){
    const day=key(account.openedAt);
    added.set(day,(added.get(day)??zero).plus(account.opening));
   }
   const grouped=new Map(entries.map(row=>[row.day,row]));
   const today=key(new Date());
   const days=[];
   let balance=(opening._sum.opening??zero).plus(prior._sum.amount??zero),received=zero,spent=zero;
   for(let date=+start;date<+end;date+=86400000){
    const day=key(new Date(date));
    if(day>today)break;
    const entry=grouped.get(day);
    balance=balance.plus(added.get(day)??zero).plus(entry?.net??zero);
    received=received.plus(entry?.inflow??zero);
    spent=spent.plus(entry?.outflow??zero);
    days.push({day,balance,received,spent});
   }
   return {days};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async summary(token:string,year:number){await this.auth(token,'read');if(!Number.isInteger(year)||year<2000||year>2099)throw new BadRequestException('Invalid year');const boundary=(m:number)=>new Date(Date.UTC(year,m,1)-25200000);return this.db.$transaction(async tx=>{const accounts=await tx.cashAccount.findMany({where:{openedAt:{lt:boundary(12)}},select:{opening:true,openedAt:true}});const prior=await tx.cashEntry.aggregate({where:{date:{lt:boundary(0)}},_sum:{amount:true}});let balance=accounts.filter(a=>a.openedAt<boundary(0)).reduce((s,a)=>s.plus(a.opening),prior._sum.amount??zero);const months=[];for(let m=0;m<12;m++){const gte=boundary(m),lt=boundary(m+1),start=balance,initial=accounts.filter(a=>a.openedAt>=gte&&a.openedAt<lt).reduce((s,a)=>s.plus(a.opening),zero);const where={date:{gte,lt}};const groups=await tx.cashEntry.groupBy({by:['source'],where:{...where,amount:{gt:0}},_sum:{amount:true}});const negatives=await tx.cashEntry.groupBy({by:['source'],where:{...where,amount:{lt:0}},_sum:{amount:true}});const sum=(rows:typeof groups)=>rows.filter(g=>g.source!=='TRANSFER').reduce((s,g)=>s.plus(g._sum.amount??zero),zero);const inflow=sum(groups),outflow=sum(negatives).abs(),transferNet=[...groups,...negatives].filter(g=>g.source==='TRANSFER').reduce((s,g)=>s.plus(g._sum.amount??zero),zero),net=inflow.minus(outflow);balance=start.plus(initial).plus(net).plus(transferNet);const bySource=(rows:typeof groups)=>rows.filter(g=>g.source!=='TRANSFER').map(g=>({source:g.source,amount:(g._sum.amount??zero).abs()}));months.push({month:year+'-'+String(m+1).padStart(2,'0'),start,initial,inflow,outflow,net,transferNet,end:balance,inflowSources:bySource(groups),outflowSources:bySource(negatives)});}return {year,months};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});}
 async reconcile(token:string,id:string,input:unknown){await this.auth(token,'read');if(!input||typeof input!=='object')throw new BadRequestException('Invalid statement');const b=input as Record<string,unknown>,month=str(b.month,7);if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!Array.isArray(b.rows)||b.rows.length>5000)throw new BadRequestException('Invalid statement period or size');const [y,m]=month.split('-').map(Number),gte=new Date(Date.UTC(y,m-1,1)-25200000),lt=new Date(Date.UTC(y,m,1)-25200000);const seen=new Set<string>();const rows=b.rows.map((v:unknown)=>{if(!v||typeof v!=='object')throw new BadRequestException('Invalid row');const r=v as Record<string,unknown>,reference=str(r.reference,200),date=str(r.date,10);if(seen.has(reference)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!date.startsWith(month+'-'))throw new BadRequestException('Duplicate reference or invalid date');seen.add(reference);const d=new Date(date+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)throw new BadRequestException('Invalid calendar date');const raw=str(r.amount,22),amount=raw.startsWith('-')?money(raw.slice(1)).neg():money(raw);if(amount.isZero())throw new BadRequestException('Zero amount');return {reference,date,amount};});return this.db.$transaction(async tx=>{const a=await tx.cashAccount.findUnique({where:{id}});if(!a||a.kind!=='BANK')throw new BadRequestException('Select bank account');const entries=await tx.cashEntry.findMany({where:{accountId:id,date:{gte,lt}},select:{id:true,reference:true,date:true,amount:true},take:10001});if(entries.length>10000)throw new BadRequestException('Ledger exceeds reconciliation limit');const day=(d:Date)=>new Date(d.getTime()+25200000).toISOString().slice(0,10);const key=(d:string,n:Prisma.Decimal)=>d+'|'+n.toFixed(2);const groups=new Map<string,typeof entries>();for(const e of entries){const k=key(day(e.date),e.amount);const g=groups.get(k)??[];g.push(e);groups.set(k,g);}const counts=new Map<string,number>();for(const r of rows){const k=key(r.date,r.amount);counts.set(k,(counts.get(k)??0)+1);}const used=new Set<string>();const results=rows.map(r=>{const k=key(r.date,r.amount),candidates=groups.get(k)??[];const match=candidates.length===1&&counts.get(k)===1?candidates[0]:null;if(match)used.add(match.id);return {...r,status:match?'CANDIDATE':candidates.length?'AMBIGUOUS':'MISSING_LEDGER',ledgerReference:match?.reference??null};});const unmatched=entries.filter(e=>!used.has(e.id));const statementNet=rows.reduce((s,r)=>s.plus(r.amount),zero),ledgerNet=entries.reduce((s,r)=>s.plus(r.amount),zero);return {month,results,unmatched,statementNet,ledgerNet,difference:statementNet.minus(ledgerNet)};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});}
 async entries(token:string,id:string,month:string,page=1){await this.auth(token,'read');if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||!Number.isSafeInteger(page)||page<1||page>100000)throw new BadRequestException('Invalid filter');const [y,m]=month.split('-').map(Number),gte=new Date(Date.UTC(y,m-1,1)-25200000),lt=new Date(Date.UTC(y,m,1)-25200000);return this.db.$transaction(async tx=>{const a=await tx.cashAccount.findUnique({where:{id}});if(!a)throw new BadRequestException('Invalid account');const where={accountId:id,date:{gte,lt}};const items=await tx.cashEntry.findMany({where,orderBy:[{date:'desc'},{id:'desc'}],skip:(page-1)*50,take:50});const before=await tx.cashEntry.aggregate({where:{accountId:id,date:{lt:gte}},_sum:{amount:true}});const inflow=await tx.cashEntry.aggregate({where:{...where,amount:{gt:0}},_sum:{amount:true}});const outflow=await tx.cashEntry.aggregate({where:{...where,amount:{lt:0}},_sum:{amount:true}});const start=(a.openedAt<gte?a.opening:zero).plus(before._sum.amount??zero),initial=a.openedAt>=gte&&a.openedAt<lt?a.opening:zero;return {items,start,initial,inflow:inflow._sum.amount??zero,outflow:(outflow._sum.amount??zero).abs(),end:start.plus(initial).plus(inflow._sum.amount??zero).plus(outflow._sum.amount??zero)};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});}
}
