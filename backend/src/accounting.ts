import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import { allowed } from './access';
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
export class AccountingService {
 constructor(private db: PrismaClient) {}
 private async auth(token:string,action:'read'|'write') {
 const id=readSession(token);
 if(!id) throw new UnauthorizedException();
 const user=await this.db.user.findUnique({where:{id}});
 if(!user?.active) throw new UnauthorizedException();
 if(!allowed(user.role,'finance',action)) throw new ForbiddenException();
 return user;
 }
 async balances(token:string,page=1,type='ALL') {
 await this.auth(token,'read');
 if(!Number.isSafeInteger(page)||page<1||page>100000) throw new BadRequestException('Invalid page');
 if(!['ALL','PAYABLE','RECEIVABLE'].includes(type))throw new BadRequestException('Invalid balance type');
 const orders=await this.db.tradeOrder.findMany({where:{status:'COMPLETED',...(type==='PAYABLE'?{direction:'IMPORT' as const}:type==='RECEIVABLE'?{direction:{in:['EXPORT','DOMESTIC'] as ('EXPORT'|'DOMESTIC')[]}}:{})},include:{lines:true,payments:true,partner:true},orderBy:{id:'asc'},skip:(page-1)*50,take:50});
 return orders.map(o=>{
 const amount=o.lines.reduce((s,l)=>s.plus(l.quantity.mul(l.unitPrice).mul(o.exchangeRate).minus(l.discountVnd)),zero).toDecimalPlaces(2);
 const paid=o.payments.reduce((s,p)=>s.plus(p.amountVnd),zero);
 const remaining=amount.minus(paid);
 return {id:o.id,code:o.code,partner:o.partner.name,type:o.direction==='IMPORT'?'PAYABLE':'RECEIVABLE',amount,paid,remaining,dueAt:o.dueAt,overdue:remaining.gt(0)&&!!o.dueAt&&new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(o.dueAt)<new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())};
 });
 }
 async paymentHistory(token:string,orderId:string){await this.auth(token,'read');return this.db.payment.findMany({where:{orderId},orderBy:[{date:'desc'},{id:'desc'}]});}
 async payment(token:string,input:{reference:string;orderId:string;date:string;amountVnd:string}) {
 const u=await this.auth(token,'write');
 const amountVnd=money(input.amountVnd);
 if(amountVnd.isZero()) throw new BadRequestException('Payment must be positive');
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(validDate(input.date)));
 const order=await tx.tradeOrder.findUnique({where:{id:input.orderId},include:{lines:true,payments:true}});
 if(!order||order.status==='CANCELLED') throw new BadRequestException('Invalid order');
 const total=order.lines.reduce((s,l)=>s.plus(l.quantity.mul(l.unitPrice).mul(order.exchangeRate).minus(l.discountVnd)),zero).toDecimalPlaces(2);
 const paid=order.payments.reduce((s,p)=>s.plus(p.amountVnd),zero);
 if(paid.plus(amountVnd).gt(total)) throw new BadRequestException('Payment exceeds order balance');
 const p=await tx.payment.create({data:{reference:required(input.reference,100),orderId:order.id,date:validDate(input.date),amountVnd}});
 await tx.audit.create({data:{userId:u.id,action:'POST_PAYMENT',entity:'Payment',entityId:p.id}});
 return p;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async expense(token:string,input:{reference:string;date:string;category:string;description:string;netAmount:string;nonDeductibleVat?:string;paidAmount?:string}) {
 const u=await this.auth(token,'write');
 const netAmount=money(input.netAmount),nonDeductibleVat=money(input.nonDeductibleVat??0),paidAmount=money(input.paidAmount??0);
 if(netAmount.plus(nonDeductibleVat).isZero())throw new BadRequestException('Expense must be positive');
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(validDate(input.date)));
 const e=await tx.operatingExpense.create({data:{reference:required(input.reference,100),date:validDate(input.date),category:required(input.category),description:required(input.description,1000),netAmount,nonDeductibleVat,paidAmount}});
 await tx.audit.create({data:{userId:u.id,action:'POST_EXPENSE',entity:'OperatingExpense',entityId:e.id}});
 return e;
 });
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
 return {items,count,groups:groups.map(g=>({category:g.category,expense:(g._sum.netAmount??zero).plus(g._sum.nonDeductibleVat??zero),paid:g._sum.paidAmount??zero}))};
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
