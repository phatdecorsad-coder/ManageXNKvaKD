import {isPurchase,purchaseDirections} from './trade-direction';
import { orderTotals } from './order-totals';
import {cashPost,correctCashPosting} from './cash';
import {auditCorrection,financeConflict,guardCorrectionPeriods} from './finance-correction';
import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import {hasRole, allowed } from './access';
const zero = new Prisma.Decimal(0);
function money(v: unknown) {
 try {
 if(typeof v!=='string'&&typeof v!=='number') throw new Error();
 const n=new Prisma.Decimal(v);
 if(!n.isFinite()||n.lt(0)||n.decimalPlaces()>2||n.gte('1000000000000000000')) throw new Error();
 return n;
 } catch { throw new BadRequestException('Invalid monetary amount'); }
}
function required(v: unknown,max=200) {
 if(typeof v!=='string'||!v.trim()||v.trim().length>max) throw new BadRequestException('Invalid text');
 return v.trim();
}
function validDate(v: string) {
 const d=new Date(v);
 if(!Number.isFinite(d.getTime())) throw new BadRequestException('Invalid date');
 return d;
}
function expenseFields(input:Record<string,unknown>){
 const netAmount=money(input.netAmount),nonDeductibleVat=money(input.nonDeductibleVat??0),paidAmount=money(input.paidAmount??0);
 if(netAmount.plus(nonDeductibleVat).isZero())throw new BadRequestException('Chi phí phải lớn hơn 0.');
 return {reference:required(input.reference,100),date:validDate(required(input.date)),category:required(input.category,200),
  description:required(input.description,1000),netAmount,nonDeductibleVat,paidAmount};
}
async function includeCashAccount<T extends {id:string}>(tx:Prisma.TransactionClient,rows:T[],source:string){
 const entries=await tx.cashEntry.findMany({where:{source,sourceId:{in:rows.map(row=>row.id)}},select:{sourceId:true,accountId:true}});
 const accounts=new Map(entries.map(entry=>[entry.sourceId,entry.accountId]));
 return rows.map(row=>({...row,accountId:accounts.get(row.id)??null}));
}
export class AccountingService {
 constructor(private db: PrismaClient) {}
 private async auth(token:string,action:'read'|'write') {
 const id=readSession(token);
 if(!id) throw new UnauthorizedException();
 const user=await this.db.user.findUnique({where:{id}});
 if(!user?.active) throw new UnauthorizedException();
 if(!allowed(user,'finance',action)) throw new ForbiddenException();
 return user;
 }
 async openingList(token:string,type:string,page=1){await this.auth(token,'read');if(type!=='PAYABLE'&&type!=='RECEIVABLE'||!Number.isSafeInteger(page)||page<1||page>100000)throw new BadRequestException('Invalid filter');const rows=await this.db.openingDebt.findMany({where:{type},include:{partner:true,payments:true},orderBy:{code:'asc'},skip:(page-1)*50,take:50});return rows.map(r=>{const paid=r.payments.reduce((s,p)=>s.plus(p.amountVnd),zero),remaining=r.amount.minus(paid);return {id:r.id,code:r.code,partner:r.partner.name,amount:r.amount,paid,remaining,dueAt:r.dueAt,overdue:remaining.gt(0)&&!!r.dueAt&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(r.dueAt)<new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())};});}
 async importOpening(token:string,input:unknown){const u=await this.auth(token,'write');if(!hasRole(u,'ADMIN'))throw new ForbiddenException();if(!Array.isArray(input)||input.length<1||input.length>100)throw new BadRequestException('Import 1–100 debts');const seen=new Set<string>();const rows=input.map((v:unknown)=>{if(!v||typeof v!=='object')throw new BadRequestException('Invalid row');const b=v as Record<string,unknown>,code=required(b.code,100),partnerCode=required(b.partnerCode,100),amount=money(b.amount),type=b.type;if(type!=='PAYABLE'&&type!=='RECEIVABLE'||amount.isZero()||seen.has(code))throw new BadRequestException('Invalid or duplicate debt');seen.add(code);return {code,partnerCode,amount,type:type as 'PAYABLE'|'RECEIVABLE',dueAt:b.dueAt?validDate(required(b.dueAt)):null};});return this.db.$transaction(async tx=>{const date=new Date();await periodGuard(tx,monthOf(date));let created=0;const skipped:string[]=[];for(const r of rows){const partner=await tx.partner.findUnique({where:{code:r.partnerCode}});if(!partner||(r.type==='PAYABLE'?!partner.supplier:!partner.customer))throw new BadRequestException('Invalid partner: '+r.partnerCode);const old=await tx.openingDebt.findUnique({where:{code:r.code}});if(old){if(old.partnerId!==partner.id||old.type!==r.type||!old.amount.eq(r.amount)||old.dueAt?.getTime()!==r.dueAt?.getTime())throw new BadRequestException('Existing debt differs: '+r.code);skipped.push(r.code);continue;}const d=await tx.openingDebt.create({data:{code:r.code,partnerId:partner.id,type:r.type,amount:r.amount,dueAt:r.dueAt,date}});await tx.audit.create({data:{userId:u.id,action:'IMPORT_OPENING_DEBT',entity:'OpeningDebt',entityId:d.id}});created++;}return {created,skipped};},{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 async openingHistory(token:string,id:string){
  await this.auth(token,'read');
  return this.db.$transaction(async tx=>includeCashAccount(tx,await tx.openingPayment.findMany({where:{debtId:id},orderBy:{date:'desc'}}),'OPENING_PAYMENT'),
   {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async openingPayment(token:string,b:Record<string,unknown>){const u=await this.auth(token,'write'),amountVnd=money(b.amountVnd),date=validDate(required(b.date)),reference=required(b.reference,100),debtId=required(b.debtId,100);if(amountVnd.isZero()||date>new Date())throw new BadRequestException('Invalid payment');return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(date));const d=await tx.openingDebt.findUnique({where:{id:debtId},include:{payments:true}});if(!d||monthOf(date)<monthOf(d.date)||d.payments.reduce((s,p)=>s.plus(p.amountVnd),zero).plus(amountVnd).gt(d.amount))throw new BadRequestException('Invalid debt or payment exceeds balance');const p=await tx.openingPayment.create({data:{reference,debtId,date,amountVnd}});await cashPost(tx,{accountId:required(b.accountId),reference:'OPENPAY:'+reference,date,amount:d.type==='PAYABLE'?amountVnd.neg():amountVnd,description:'Opening debt '+d.code,source:'OPENING_PAYMENT',sourceId:p.id});await tx.audit.create({data:{userId:u.id,action:'POST_OPENING_PAYMENT',entity:'OpeningPayment',entityId:p.id}});return p;},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 async balances(token:string,page=1,type='ALL') {
 await this.auth(token,'read');
 if(!Number.isSafeInteger(page)||page<1||page>100000) throw new BadRequestException('Invalid page');
 if(!['ALL','PAYABLE','RECEIVABLE'].includes(type))throw new BadRequestException('Invalid balance type');
 const orders=await this.db.tradeOrder.findMany({where:{status:'COMPLETED',...(type==='PAYABLE'?{direction:{in:purchaseDirections}}:type==='RECEIVABLE'?{direction:{in:['EXPORT','DOMESTIC'] as ('EXPORT'|'DOMESTIC')[]}}:{})},include:{lines:true,payments:true,partner:true},orderBy:{id:'asc'},skip:(page-1)*50,take:50});
 return orders.map(o=>{
 const amount=orderTotals(o).payableTotal;
 const paid=o.payments.reduce((s,p)=>s.plus(p.amountVnd),zero);
 const remaining=amount.minus(paid);
 return {id:o.id,code:o.code,partner:o.partner.name,type:isPurchase(o.direction)?'PAYABLE':'RECEIVABLE',amount,paid,remaining,dueAt:o.dueAt,overdue:remaining.gt(0)&&!!o.dueAt&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(o.dueAt)<new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())};
 });
 }
 async paymentHistory(token:string,orderId:string){
  await this.auth(token,'read');
  return this.db.$transaction(async tx=>includeCashAccount(tx,await tx.payment.findMany({where:{orderId},orderBy:[{date:'desc'},{id:'desc'}]}),'PAYMENT'),
   {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async payment(token:string,input:{reference:string;orderId:string;date:string;amountVnd:string;accountId:string}) {
 const u=await this.auth(token,'write');
 const amountVnd=money(input.amountVnd);
 if(amountVnd.isZero()) throw new BadRequestException('Payment must be positive');
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(validDate(input.date)));
 const order=await tx.tradeOrder.findUnique({where:{id:input.orderId},include:{lines:true,payments:true}});
 if(!order||order.status==='CANCELLED') throw new BadRequestException('Invalid order');
 const total=orderTotals(order).payableTotal;
 const paid=order.payments.reduce((s,p)=>s.plus(p.amountVnd),zero);
 if(paid.plus(amountVnd).gt(total)) throw new BadRequestException('Payment exceeds order balance');
 const p=await tx.payment.create({data:{reference:required(input.reference,100),orderId:order.id,date:validDate(input.date),amountVnd}});
 await cashPost(tx,{accountId:required(input.accountId),reference:'PAY:'+p.reference,date:p.date,amount:isPurchase(order.direction)?amountVnd.neg():amountVnd,description:'Order '+order.code,source:'PAYMENT',sourceId:p.id});
 await tx.audit.create({data:{userId:u.id,action:'POST_PAYMENT',entity:'Payment',entityId:p.id}});
 return p;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async changePayment(token:string,id:string,opening:boolean,input?:Record<string,unknown>){
  const user=await this.auth(token,'write');
  if(!hasRole(user,'ADMIN'))throw new ForbiddenException();
  const data=input?{reference:required(input.reference,100),date:validDate(required(input.date)),amountVnd:money(input.amountVnd)}:null;
  if(data&&data.amountVnd.isZero())throw new BadRequestException('Số tiền thanh toán phải lớn hơn 0.');
  const source=opening?'OPENING_PAYMENT':'PAYMENT';
  return this.db.$transaction(async tx=>{
   const old=opening?await tx.openingPayment.findUnique({where:{id}}):await tx.payment.findUnique({where:{id}});
   if(!old)throw new NotFoundException('Không tìm thấy phiếu thanh toán.');
   await guardCorrectionPeriods(tx,old.date,...(data?[data.date]:[]));
   const cash=await tx.cashEntry.findUnique({where:{source_sourceId:{source,sourceId:id}}});
   if(!cash)throw new ConflictException('Phiếu thiếu bút toán quỹ liên kết. Cần đối chiếu trước khi điều chỉnh.');
   if(data){
    let payable:boolean, amount:Prisma.Decimal, paid:Prisma.Decimal, description:string;
    if('debtId' in old){
     const debt=await tx.openingDebt.findUniqueOrThrow({where:{id:old.debtId},include:{payments:true}});
     if(monthOf(data.date)<monthOf(debt.date))throw new BadRequestException('Ngày thanh toán trước kỳ ghi nhận công nợ đầu kỳ.');
     payable=debt.type==='PAYABLE';amount=debt.amount;description='Opening debt '+debt.code;
     paid=debt.payments.reduce((sum,p)=>p.id===id?sum:sum.plus(p.amountVnd),zero);
    }else{
     const order=await tx.tradeOrder.findUniqueOrThrow({where:{id:old.orderId},include:{lines:true,payments:true}});
     if(order.status==='CANCELLED')throw new ConflictException('Đơn đã hủy.');
     payable=isPurchase(order.direction);amount=orderTotals(order).payableTotal;description='Order '+order.code;
     paid=order.payments.reduce((sum,p)=>p.id===id?sum:sum.plus(p.amountVnd),zero);
    }
    if(paid.plus(data.amountVnd).gt(amount))throw new BadRequestException('Tổng thanh toán vượt số phải thanh toán.');
    await correctCashPosting(tx,cash,{accountId:required(input?.accountId),reference:(opening?'OPENPAY:':'PAY:')+data.reference,
     date:+old.date===+data.date?cash.date:data.date,amount:payable?data.amountVnd.neg():data.amountVnd,description,source,sourceId:id});
   }else await correctCashPosting(tx,cash);
   const result=opening?(data?await tx.openingPayment.update({where:{id},data}):await tx.openingPayment.delete({where:{id}})):
    (data?await tx.payment.update({where:{id},data}):await tx.payment.delete({where:{id}}));
   await auditCorrection(tx,user.id,opening?'OpeningPayment':'Payment',id,{record:old,cash},!!data);
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch(financeConflict);
 }
 async expense(token:string,input:Record<string,unknown>) {
  const user=await this.auth(token,'write'),data=expenseFields(input);
  return this.db.$transaction(async tx=>{
   await periodGuard(tx,monthOf(data.date));
   const expense=await tx.operatingExpense.create({data});
   if(data.paidAmount.gt(0))await cashPost(tx,{accountId:required(input.accountId),reference:'EXP:'+data.reference,date:data.date,
    amount:data.paidAmount.neg(),description:data.description,source:'EXPENSE',sourceId:expense.id});
   await tx.audit.create({data:{userId:user.id,action:'POST_EXPENSE',entity:'OperatingExpense',entityId:expense.id}});
   return expense;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async changeExpense(token:string,id:string,input?:Record<string,unknown>){
  const user=await this.auth(token,'write');
  if(!hasRole(user,'ADMIN'))throw new ForbiddenException();
  const data=input?expenseFields(input):null;
  return this.db.$transaction(async tx=>{
   const old=await tx.operatingExpense.findUnique({where:{id}});
   if(!old)throw new NotFoundException('Không tìm thấy khoản chi phí.');
   await guardCorrectionPeriods(tx,old.date,...(data?[data.date]:[]));
   const cash=await tx.cashEntry.findUnique({where:{source_sourceId:{source:'EXPENSE',sourceId:id}}});
   if(old.paidAmount.gt(0)&&!cash)throw new ConflictException('Chi phí thiếu bút toán quỹ liên kết. Cần đối chiếu trước khi điều chỉnh.');
   await correctCashPosting(tx,cash,data&&data.paidAmount.gt(0)?{
    accountId:required(input?.accountId),reference:'EXP:'+data.reference,date:cash&&+old.date===+data.date?cash.date:data.date,
    amount:data.paidAmount.neg(),description:data.description,source:'EXPENSE',sourceId:id,
   }:undefined);
   const result=data?await tx.operatingExpense.update({where:{id},data}):await tx.operatingExpense.delete({where:{id}});
   await auditCorrection(tx,user.id,'OperatingExpense',id,{record:old,cash},!!data);
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch(financeConflict);
 }
 async expenses(token:string,from:string,to:string,page=1,category=''){
 await this.auth(token,'read');
 const gte=validDate(from),lt=validDate(to);
 if(gte>=lt||!Number.isSafeInteger(page)||page<1||page>100000||category.length>200)throw new BadRequestException('Invalid filter');
 const where={date:{gte,lt},...(category?{category}:{})};
 return this.db.$transaction(async tx=>{
 const items=await tx.operatingExpense.findMany({where,orderBy:[{date:'desc'},{id:'desc'}],skip:(page-1)*50,take:50});
 const count=await tx.operatingExpense.count({where});
 const groups=await tx.operatingExpense.groupBy({by:['category'],where,_sum:{netAmount:true,nonDeductibleVat:true,paidAmount:true}});
 return {items:await includeCashAccount(tx,items,'EXPENSE'),count,groups:groups.map(g=>({category:g.category,expense:(g._sum.netAmount??zero).plus(g._sum.nonDeductibleVat??zero),paid:g._sum.paidAmount??zero}))};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async expenseTotal(token:string,from:string,to:string) {
 await this.auth(token,'read');
 const gte=validDate(from),lt=validDate(to);
 if(gte>=lt) throw new BadRequestException('Invalid period');
 const r=await this.db.operatingExpense.aggregate({where:{date:{gte,lt}},_sum:{netAmount:true,nonDeductibleVat:true,paidAmount:true}});
 return {expense:(r._sum.netAmount??zero).plus(r._sum.nonDeductibleVat??zero),paid:r._sum.paidAmount??zero};
 }
}
