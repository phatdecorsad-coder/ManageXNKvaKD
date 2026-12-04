import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import { allowed } from './access';
import { merchandise, allocate, importTax, landedCost } from './finance';
const zero = new Prisma.Decimal(0);
export class LogisticsService {
 constructor(private db: PrismaClient) {}
 private async auth(token:string,action:'read'|'write') {
 const id=readSession(token);
 if(!id) throw new UnauthorizedException();
 const u=await this.db.user.findUnique({where:{id}});
 if(!u?.active) throw new UnauthorizedException();
 if(!allowed(u.role,'finance',action)) throw new ForbiddenException();
 return u;
 }
 async costing(token:string,orderId:string) {
 await this.auth(token,'read');
 const order=await this.db.tradeOrder.findUnique({where:{id:orderId},include:{lines:{include:{tax:true},orderBy:{id:'asc'}},logistics:true}});
 if(!order||order.direction!=='IMPORT'||order.status==='CANCELLED') throw new BadRequestException('Invalid import order');
 const goods=order.lines.map(l=>merchandise(l.quantity,l.unitPrice,order.exchangeRate).minus(l.discountVnd));
 const logistics=order.logistics.reduce((s,l)=>s.plus(l.amountVnd),zero);
 const shares=allocate(logistics,goods);
 return order.lines.map((l,i)=>{
 const tax=l.tax?importTax(l.tax.customsValue,l.tax.dutyRate,l.tax.otherTax,l.tax.vatRate,l.tax.nonDeductibleVat):null;
 return {lineId:l.id,productId:l.productId,quantity:l.quantity,taxInput:l.tax,goods:goods[i],logistics:shares[i],tax,landed:tax?landedCost(goods[i],shares[i],tax.costTax,l.quantity):null};
 });
 }
 async list(token:string,orderId:string) {
 await this.auth(token,'read');
 return this.db.logistics.findMany({where:{orderId},orderBy:{date:'desc'}});
 }
 async saveTax(token:string,lineId:string,input:Record<string,unknown>) {
 const u=await this.auth(token,'write');
 function num(k:string,scale:number,max:string){try{const v=input[k];if(typeof v!=='string'&&typeof v!=='number')throw new Error();const n=new Prisma.Decimal(v);if(!n.isFinite()||n.lt(0)||n.decimalPlaces()>scale||n.gte(max))throw new Error();return n;}catch{throw new BadRequestException('Invalid '+k);}}
 const data={customsValue:num('customsValue',2,'1000000000000000000'),dutyRate:num('dutyRate',6,'1000'),otherTax:num('otherTax',2,'1000000000000000000'),vatRate:num('vatRate',6,'1.000001'),nonDeductibleVat:num('nonDeductibleVat',2,'1000000000000000000')};
 try{importTax(data.customsValue,data.dutyRate,data.otherTax,data.vatRate,data.nonDeductibleVat);}catch{throw new BadRequestException('Invalid tax amounts');}
 return this.db.$transaction(async tx=>{
 const line=await tx.orderLine.findUnique({where:{id:lineId},include:{order:{include:{lines:{include:{movements:true}}}}}});
 if(!line||line.order.direction!=='IMPORT'||['COMPLETED','CANCELLED'].includes(line.order.status)||line.order.lines.some(l=>l.movements.length))throw new BadRequestException('Order cost is locked or invalid');
 const tax=await tx.importTax.upsert({where:{lineId},create:{lineId,...data},update:data});
 await tx.audit.create({data:{userId:u.id,action:'SAVE_TAX',entity:'ImportTax',entityId:tax.id}});
 return tax;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async addExpense(token:string,input:{orderId:string;date:string;description:string;amountVnd:string}) {
 const u=await this.auth(token,'write');
 let amount:Prisma.Decimal;
 try { amount=new Prisma.Decimal(input.amountVnd); } catch { throw new BadRequestException('Invalid amount'); }
 const date=new Date(input.date);
 if(!amount.isFinite()||amount.lte(0)||amount.decimalPlaces()>2||amount.gte('1000000000000000000')||!Number.isFinite(date.getTime())||typeof input.description!=='string'||!input.description.trim()||input.description.length>1000) throw new BadRequestException('Invalid expense');
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(date));
 const order=await tx.tradeOrder.findUnique({where:{id:input.orderId},include:{lines:{include:{movements:true}}}});
 if(!order||order.status==='CANCELLED'||order.status==='COMPLETED'||order.direction==='DOMESTIC'||order.lines.some(l=>l.movements.length>0)) throw new BadRequestException('Order cost is locked or invalid');
 const expense=await tx.logistics.create({data:{orderId:order.id,date,description:input.description.trim(),amountVnd:amount}});
 await tx.audit.create({data:{userId:u.id,action:'ADD_LOGISTICS',entity:'Logistics',entityId:expense.id}});
 return expense;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
