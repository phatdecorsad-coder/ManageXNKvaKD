import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import { allowed } from './access';
import { merchandise, allocate, importTax, landedCost } from './finance';
const zero = new Prisma.Decimal(0);
type ExpenseInput = {date:string;description:string;amountVnd:string};

function expenseData(input:ExpenseInput) {
 let amountVnd:Prisma.Decimal;
 try { amountVnd=new Prisma.Decimal(input.amountVnd); }
 catch { throw new BadRequestException('Chi phí logistics phải là số hợp lệ.'); }
 if(!amountVnd.isFinite()||amountVnd.lte(0)||amountVnd.decimalPlaces()>2||amountVnd.gte('1000000000000000000'))
  throw new BadRequestException('Chi phí logistics phải lớn hơn 0 và có tối đa 2 chữ số thập phân.');
 const date=new Date(input.date);
 if(typeof input.date!=='string'||!Number.isFinite(date.getTime()))
  throw new BadRequestException('Ngày chi phí logistics không hợp lệ.');
 if(typeof input.description!=='string'||!input.description.trim()||input.description.length>1000)
  throw new BadRequestException('Nhập nội dung chi phí logistics từ 1 đến 1.000 ký tự.');
 return {date,description:input.description.trim(),amountVnd};
}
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
 return this.costRows(order);
 }
 private costRows(order:Prisma.TradeOrderGetPayload<{include:{lines:{include:{tax:true}},logistics:true}}>){
 const goods=order.lines.map(l=>merchandise(l.quantity,l.unitPrice,order.exchangeRate).minus(l.discountVnd));
 const logistics=order.logistics.reduce((s,l)=>s.plus(l.amountVnd),zero);
 const shares=allocate(logistics,goods);
 return order.lines.map((l,i)=>{
 const tax=l.tax?importTax(l.tax.customsValue,l.tax.dutyRate,l.tax.otherTax,l.tax.vatRate,l.tax.nonDeductibleVat):null;
 const calculated=landedCost(goods[i],shares[i],tax?.costTax??zero,l.quantity);
 const landed=l.lockedUnitCost===null?calculated:{unitCost:l.lockedUnitCost,total:l.lockedUnitCost.mul(l.quantity).toDecimalPlaces(2)};
 return {lineId:l.id,productId:l.productId,quantity:l.quantity,taxInput:l.tax,suggestedCustomsValue:goods[i].toDecimalPlaces(2),
  goods:goods[i],logistics:shares[i],tax,landed,calculated,unitCostOverride:l.lockedUnitCost};
 });
 }
 async changeUnitCost(token:string,lineId:string,input?:Record<string,unknown>){
  const user=await this.auth(token,'write');
  if(user.role!=='ADMIN')throw new ForbiddenException();
  let override:Prisma.Decimal|null=null;
  if(input!==undefined){
   const value=input.unitCost;
   if(typeof value!=='string'||!/^\d{1,16}(?:\.\d{1,4})?$/.test(value))
    throw new BadRequestException('Nhập giá vốn đơn vị hợp lệ, tối đa 4 chữ số thập phân.');
   override=new Prisma.Decimal(value);
  }
  return this.db.$transaction(async tx=>{
   await periodGuard(tx,monthOf(new Date()));
   const line=await tx.orderLine.findUnique({where:{id:lineId},include:{order:true,movements:true}});
   if(!line||line.order.direction!=='IMPORT'||line.order.status==='CANCELLED')
    throw new NotFoundException('Không tìm thấy dòng nhập khẩu có thể điều chỉnh.');
   if(line.order.recognizedAt)await periodGuard(tx,monthOf(line.order.recognizedAt));
   if(override===null&&line.lockedUnitCost===null)return {id:line.id};
   const movementIds=line.movements.map(movement=>movement.id);
   for(const movement of line.movements){
    await periodGuard(tx,monthOf(movement.date));
    const later=await tx.stockMovement.findFirst({
     where:{warehouseId:movement.warehouseId,productId:movement.productId,date:{gte:movement.date},id:{notIn:movementIds}},
     select:{reference:true},
    });
    if(later)throw new ConflictException('Đã có giao dịch kho '+later.reference+' sau phiếu '+movement.reference+'.');
   }
   if(movementIds.length){
    const order=await tx.tradeOrder.findUniqueOrThrow({
     where:{id:line.orderId},include:{lines:{include:{tax:true},orderBy:{id:'asc'}},logistics:true},
    });
    const row=this.costRows(order).find(row=>row.lineId===lineId)!;
    const unitCost=override??row.calculated.unitCost.toDecimalPlaces(4);
    await tx.stockMovement.updateMany({where:{id:{in:movementIds}},data:{unitCost}});
   }
   await tx.orderLine.update({where:{id:lineId},data:{lockedUnitCost:override}});
   const audit=await tx.audit.create({data:{userId:user.id,action:override===null?'RESET_UNIT_COST':'SET_UNIT_COST',entity:'OrderLine',entityId:lineId}});
   await tx.setting.create({data:{key:'unit-cost-audit:'+audit.id,value:{previous:line.lockedUnitCost?.toString()??null,next:override?.toString()??null,
    receipts:line.movements.map(movement=>({id:movement.id,previous:movement.unitCost.toString()}))}}});
   return {id:line.id};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async list(token:string,orderId:string) {
 await this.auth(token,'read');
 return this.db.logistics.findMany({where:{orderId},orderBy:{date:'desc'}});
 }
 private async assertCostEditable(tx:Prisma.TransactionClient,orderId:string,status:string) {
  if(!['DRAFT','TRANSIT'].includes(status)) {
   throw new ConflictException('Chỉ được thay đổi chi phí của đơn nháp hoặc đang vận chuyển.');
  }
  const posted=await tx.orderLine.findFirst({
   where:{orderId,OR:[{movements:{some:{}}},{lockedUnitCost:{not:null}}]},
   select:{id:true},
  });
  if(posted) throw new ConflictException('Giá vốn đã khóa vì đơn có nghiệp vụ kho hoặc giá vốn đã chốt.');
 }
 async deleteExpense(token:string,id:string) {
  const user=await this.auth(token,'write');
  return this.db.$transaction(async tx=>{
   const fee=await tx.logistics.findUnique({where:{id},include:{order:{select:{status:true,direction:true}}}});
   if(!fee) throw new NotFoundException('Không tìm thấy chi phí logistics.');
   await periodGuard(tx,monthOf(fee.date));
   if(user.role!=='ADMIN')await this.assertCostEditable(tx,fee.orderId,fee.order.status);
   await tx.logistics.delete({where:{id}});
   await tx.audit.create({data:{userId:user.id,action:'DELETE_LOGISTICS',entity:'Logistics',entityId:id}});
   return {id};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async deleteTax(token:string,lineId:string) {
  const user=await this.auth(token,'write');
  return this.db.$transaction(async tx=>{
   const tax=await tx.importTax.findUnique({where:{lineId},include:{line:{
    select:{orderId:true,order:{select:{direction:true,status:true}}},
   }}});
   if(!tax||tax.line.order.direction!=='IMPORT') throw new NotFoundException('Không tìm thấy thuế nhập khẩu của dòng hàng.');
   await periodGuard(tx,monthOf(new Date()));
   if(user.role!=='ADMIN')await this.assertCostEditable(tx,tax.line.orderId,tax.line.order.status);
   await tx.importTax.delete({where:{lineId}});
   await tx.audit.create({data:{userId:user.id,action:'DELETE_TAX',entity:'ImportTax',entityId:tax.id}});
   return {id:tax.id};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async saveTax(token:string,lineId:string,input:Record<string,unknown>) {
 const u=await this.auth(token,'write');
 function num(k:string,scale:number,max:string){try{const v=input[k];if(typeof v!=='string'&&typeof v!=='number')throw new Error();const n=new Prisma.Decimal(v);if(!n.isFinite()||n.lt(0)||n.decimalPlaces()>scale||n.gte(max))throw new Error();return n;}catch{throw new BadRequestException('Giá trị không hợp lệ: '+({customsValue:'trị giá tính thuế',dutyRate:'thuế suất nhập khẩu',otherTax:'thuế khác',vatRate:'VAT (0–100%)',nonDeductibleVat:'VAT không khấu trừ'} as Record<string,string>)[k]);}}
 const data={customsValue:num('customsValue',2,'1000000000000000000'),dutyRate:num('dutyRate',6,'1000'),otherTax:num('otherTax',2,'1000000000000000000'),vatRate:num('vatRate',6,'1.000001'),nonDeductibleVat:num('nonDeductibleVat',2,'1000000000000000000')};
 try{importTax(data.customsValue,data.dutyRate,data.otherTax,data.vatRate,data.nonDeductibleVat);}catch{throw new BadRequestException('VAT không khấu trừ không được vượt tổng VAT nhập khẩu.');}
 return this.db.$transaction(async tx=>{
 await periodGuard(tx,monthOf(new Date()));
 const line=await tx.orderLine.findUnique({where:{id:lineId},include:{order:{select:{direction:true,status:true}}}});
 if(!line||line.order.direction!=='IMPORT')throw new NotFoundException('Không tìm thấy dòng hàng nhập khẩu.');
 await this.assertCostEditable(tx,line.orderId,line.order.status);
 const tax=await tx.importTax.upsert({where:{lineId},create:{lineId,...data},update:data});
 await tx.audit.create({data:{userId:u.id,action:'SAVE_TAX',entity:'ImportTax',entityId:tax.id}});
 return tax;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async addExpense(token:string,input:ExpenseInput&{orderId:string}) {
  const user=await this.auth(token,'write'),data=expenseData(input);
  return this.db.$transaction(async tx=>{
   await periodGuard(tx,monthOf(data.date));
   const order=await tx.tradeOrder.findUnique({where:{id:input.orderId},select:{id:true,status:true,direction:true}});
   if(!order)
    throw new NotFoundException('Không tìm thấy đơn nhập khẩu hoặc xuất khẩu.');
   await this.assertCostEditable(tx,order.id,order.status);
   const expense=await tx.logistics.create({data:{orderId:order.id,...data}});
   await tx.audit.create({data:{userId:user.id,action:'ADD_LOGISTICS',entity:'Logistics',entityId:expense.id}});
   return expense;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async updateExpense(token:string,id:string,input:ExpenseInput) {
  const user=await this.auth(token,'write'),data=expenseData(input);
  return this.db.$transaction(async tx=>{
   const fee=await tx.logistics.findUnique({where:{id},include:{order:{select:{status:true,direction:true}}}});
   if(!fee)
    throw new NotFoundException('Không tìm thấy chi phí logistics.');
   const previousMonth=monthOf(fee.date),nextMonth=monthOf(data.date);
   await periodGuard(tx,previousMonth);
   if(nextMonth!==previousMonth)await periodGuard(tx,nextMonth);
   await this.assertCostEditable(tx,fee.orderId,fee.order.status);
   const expense=await tx.logistics.update({where:{id},data});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE_LOGISTICS',entity:'Logistics',entityId:id}});
   return expense;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
