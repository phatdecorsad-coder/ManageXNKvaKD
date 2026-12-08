import { hasOrderFinancialFields, orderTotals, parseOrderFinancials, validateOrderTotal } from './order-totals';
import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma, Direction } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { allowed, Area, Action } from './access';
import { readSession } from './auth';

async function auth(db: PrismaClient, token: string, area: Area, action: Action) {
 const id = readSession(token);
 if (!id) throw new UnauthorizedException();
 const user = await db.user.findUnique({where:{id}});
 if (!user?.active) throw new UnauthorizedException();
 if (!allowed(user.role,area,action)) throw new ForbiddenException();
 return user;
}
function str(v: unknown, max=200): string {
 if(typeof v!=='string'||!v.trim()||v.trim().length>max) throw new BadRequestException('Invalid text');
 return v.trim();
}
function opt(v: unknown,max=200) { return v==null||v===''?null:str(v,max); }
function decimal(v: unknown, scale: number, positive=false) {
 try {
 if(typeof v!=='string'&&typeof v!=='number') throw new Error();
 const n=new Prisma.Decimal(v);
 if(!n.isFinite()||n.lt(0)||(positive&&n.isZero())||n.decimalPlaces()>scale||n.gte(new Prisma.Decimal(10).pow(20-scale))) throw new Error();
 return n;
 } catch { throw new BadRequestException('Invalid numeric value'); }
}
function date(v: unknown) {
 if(v==null||v==='') return null;
 const s=str(v,40), d=new Date(s);
 if(!Number.isFinite(d.getTime())) throw new BadRequestException('Invalid date');
 return d;
}
export class TradeService {
 constructor(private db: PrismaClient) {}
 async savePartner(token:string,input:Record<string,unknown>,id?:string) {
 const u=await auth(this.db,token,'partners','write');
 const supplier=input.supplier===true, customer=input.customer===true;
 if(!supplier&&!customer) throw new BadRequestException('Select partner type');
 const data={code:str(input.code,100),name:str(input.name,500),supplier,customer,country:opt(input.country),email:opt(input.email),phone:opt(input.phone,50),address:opt(input.address,500)};
 return this.db.$transaction(async tx=>{
 const p=id?await tx.partner.update({where:{id},data}):await tx.partner.create({data});
 await tx.audit.create({data:{userId:u.id,action:id?'UPDATE':'CREATE',entity:'Partner',entityId:p.id}});
 return p;
 });
 }
 async importPartners(token:string,input:unknown){
 const u=await auth(this.db,token,'partners','write');
 if(!Array.isArray(input)||input.length<1||input.length>100)throw new BadRequestException('Import 1–100 partners per batch');
 const seen=new Set<string>();
 const rows=input.map((v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new BadRequestException('Invalid partner row');const b=v as Record<string,unknown>;const code=str(b.code,100),name=str(b.name,500),supplier=b.supplier===true,customer=b.customer===true;if(!supplier&&!customer)throw new BadRequestException('Select partner type');if(seen.has(code.toLowerCase()))throw new BadRequestException('Duplicate code: '+code);seen.add(code.toLowerCase());const email=opt(b.email);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new BadRequestException('Invalid email: '+code);return {code,name,supplier,customer,email,country:opt(b.country),phone:opt(b.phone,50),address:opt(b.address,500)};});
 return this.db.$transaction(async tx=>{let created=0;const skipped:string[]=[];for(const data of rows){const exists=await tx.partner.findFirst({where:{code:{equals:data.code,mode:'insensitive'}},select:{id:true}});if(exists){skipped.push(data.code);continue;}const result=await tx.partner.createMany({data:[data],skipDuplicates:true});if(!result.count){skipped.push(data.code);continue;}const p=await tx.partner.findUniqueOrThrow({where:{code:data.code}});await tx.audit.create({data:{userId:u.id,action:'IMPORT',entity:'Partner',entityId:p.id}});created++;}return {created,skipped};},{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async listOrders(token:string,direction:Direction,page=1) {
 const u=await auth(this.db,token,'trade','read');
 this.checkDirection(u.role,direction);
 if(!Number.isSafeInteger(page)||page<1||page>100000) throw new BadRequestException('Invalid page');
 const orders=await this.db.tradeOrder.findMany({where:{direction},orderBy:{createdAt:'desc'},skip:(page-1)*50,take:50,include:{partner:true,lines:{include:{product:true}}}});
 return orders.map(order=>this.withTotals(order));
 }
 private withTotals<T extends Parameters<typeof orderTotals>[0]>(order:T) {
  const {netGoods, ...totals}=orderTotals(order);
  return {...order,otherCharges:order.otherCharges??[],totals};
 }
 async updateFinancials(token:string,id:string,input:Record<string,unknown>) {
  const user=await auth(this.db,token,'finance','write');
  if(user.role!=='ADMIN'&&user.role!=='ACCOUNTANT') throw new ForbiddenException();
  const data=parseOrderFinancials(input);
  return this.db.$transaction(async tx=>{
   const order=await tx.tradeOrder.findUnique({where:{id},include:{lines:true,payments:true}});
   if(!order||order.status==='CANCELLED') throw new BadRequestException('Đơn không hợp lệ hoặc đã hủy');
   if(order.recognizedAt) await periodGuard(tx,monthOf(order.recognizedAt));
   const totals=validateOrderTotal({...order,...data});
   const paid=order.payments.reduce((sum,payment)=>sum.plus(payment.amountVnd),new Prisma.Decimal(0));
   if(totals.payableTotal.lt(paid)) throw new BadRequestException('Tổng thanh toán thấp hơn số đã thanh toán');
   const updated=await tx.tradeOrder.update({where:{id},data,include:{lines:true}});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE_ORDER_FINANCIALS',entity:'TradeOrder',entityId:id}});
   return this.withTotals(updated);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 private checkDirection(role:string,direction:Direction) {
 if(!Object.values(Direction).includes(direction)) throw new BadRequestException('Invalid direction');
 if(role==='SALES'&&direction!=='DOMESTIC'||role==='TRADE'&&direction==='DOMESTIC') throw new ForbiddenException();
 }
 async complete(token:string,id:string,input:Record<string,unknown>){
  const user=await auth(this.db,token,'trade','write');
  const recognizedAt=date(input.recognizedAt);
  if(!recognizedAt||recognizedAt.getTime()>Date.now()) {
   throw new BadRequestException('Ngày ghi nhận phải hợp lệ và không được ở tương lai.');
  }
  const businessDate=(value:Date)=>new Date(value.getTime()+7*3600000).toISOString().slice(0,10);
  return this.db.$transaction(async tx=>{
   await periodGuard(tx,monthOf(recognizedAt));
   const order=await tx.tradeOrder.findUnique({where:{id},include:{lines:{include:{
    product:{select:{sku:true}},movements:{select:{quantitySigned:true,date:true}},
   }}}});
   if(!order||!['DRAFT','TRANSIT'].includes(order.status)) {
    throw new BadRequestException('Chỉ có thể hoàn tất đơn nháp hoặc đơn đang vận chuyển.');
   }
   this.checkDirection(user.role,order.direction);
   const inbound=order.direction==='IMPORT';
   const movementType=inbound?'nhập':'xuất';
   const problems:string[]=[];
   let latestMovement:Date|undefined;
   for(const line of order.lines){
    const net=line.movements.reduce((sum,movement)=>sum.plus(movement.quantitySigned),new Prisma.Decimal(0));
    const posted=inbound?net:net.neg();
    if(!posted.eq(line.quantity)) {
     problems.push(line.product.sku+': đã '+movementType+' '+posted.toFixed()+' / '+line.quantity.toFixed()+'.');
    }
    for(const movement of line.movements){
     if(!latestMovement||movement.date>latestMovement)latestMovement=movement.date;
    }
   }
   const messages:string[]=[];
   if(problems.length){
    messages.push('Chưa đủ số lượng ghi sổ '+movementType+' kho liên kết với đơn '+order.code+'.',...problems.slice(0,5));
    if(problems.length>5) messages.push('Còn '+(problems.length-5)+' dòng hàng cần đối chiếu.');
   }
   if(latestMovement&&businessDate(latestMovement)>businessDate(recognizedAt)){
    const [year,month,day]=businessDate(latestMovement).split('-');
    messages.push('Ngày ghi nhận phải từ '+day+'/'+month+'/'+year+' trở đi, theo phiếu kho mới nhất.');
   }
   if(messages.length) throw new BadRequestException({message:messages.join('\n'),stockIncomplete:problems.length>0});
   const result=await tx.tradeOrder.update({where:{id},data:{status:'COMPLETED',recognizedAt}});
   await tx.audit.create({data:{userId:user.id,action:'COMPLETE_ORDER',entity:'TradeOrder',entityId:id}});
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async updateDraft(token:string,id:string,input:Record<string,unknown>) {
 const u=await auth(this.db,token,'trade','write');
 if(hasOrderFinancialFields(input)) throw new BadRequestException('Dùng chức năng tài chính của đơn để lưu thuế và khoản cộng');
 const direction=input.direction as Direction;
 this.checkDirection(u.role,direction);
 const currency=str(input.currency,3).toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Invalid currency');
 const exchangeRate=decimal(input.exchangeRate,6,true);
 if((currency==='VND'&&!exchangeRate.eq(1))||(direction==='DOMESTIC'&&currency!=='VND')) throw new BadRequestException('Invalid currency/rate');
 if(!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>500) throw new BadRequestException('Invalid order lines');
 const lines=input.lines.map((l:Record<string,unknown>)=>{
  if(!l||typeof l!=='object'||Array.isArray(l)) throw new BadRequestException('Invalid line');
  const quantity=decimal(l.quantity,4,true),unitPrice=decimal(l.unitPrice,4),discountVnd=decimal(l.discountVnd??0,2);
  if(discountVnd.gt(quantity.mul(unitPrice).mul(exchangeRate))) throw new BadRequestException('Discount exceeds merchandise');
  return {productId:str(l.productId),quantity,unitPrice,discountVnd};
 });
 const incoterm=opt(input.incoterm,3);
 if(incoterm&&!['EXW','FCA','CPT','CIP','DAP','DPU','DDP','FAS','FOB','CFR','CIF'].includes(incoterm)) throw new BadRequestException('Invalid Incoterm');
 const partnerId=str(input.partnerId);
 const code=str(input.code,100);
 return this.db.$transaction(async tx=>{
  const order=await tx.tradeOrder.findUnique({where:{id},include:{lines:{include:{movements:true,tax:true}}}});
  if(!order||order.status!=='DRAFT') throw new BadRequestException('Chỉ được sửa đơn đang ở trạng thái nháp');
  this.checkDirection(u.role,order.direction);
  if(order.direction!==direction) throw new BadRequestException('Không được thay đổi loại đơn');
  if(order.lines.some(l=>l.movements.length>0||l.tax)) throw new BadRequestException('Đơn đã phát sinh nghiệp vụ kho hoặc thuế, không thể thay đổi dòng hàng');
  const [logistics,shipments,payments,documents]=await Promise.all([
   tx.logistics.count({where:{orderId:id}}),tx.shipment.count({where:{orderId:id}}),
   tx.payment.count({where:{orderId:id}}),tx.document.count({where:{orderId:id}})
  ]);
  if(logistics||shipments||payments||documents) throw new BadRequestException('Đơn đã phát sinh nghiệp vụ liên quan, không thể sửa');
  const partner=await tx.partner.findUnique({where:{id:partnerId}});
  if(!partner||(direction==='IMPORT'?!partner.supplier:!partner.customer)) throw new BadRequestException('Invalid partner');
  if(!order.orderTaxRate.isZero()||order.otherCharges!==null) validateOrderTotal({...order,exchangeRate,lines});
  await tx.orderLine.deleteMany({where:{orderId:id}});
  const result=await tx.tradeOrder.update({where:{id},data:{code,partnerId,currency,exchangeRate,incoterm,dueAt:date(input.dueAt),lines:{create:lines}},include:{lines:true}});
  await tx.audit.create({data:{userId:u.id,action:'UPDATE_DRAFT',entity:'TradeOrder',entityId:id}});
  return this.withTotals(result);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async createDraft(token:string,input:Record<string,unknown>) {
 const u=await auth(this.db,token,'trade','write');
 if(hasOrderFinancialFields(input)) throw new BadRequestException('Dùng chức năng tài chính của đơn để lưu thuế và khoản cộng');
 const direction=input.direction as Direction;
 this.checkDirection(u.role,direction);
 const currency=str(input.currency,3).toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Invalid currency');
 const exchangeRate=decimal(input.exchangeRate,6,true);
 if(currency==='VND'&&!exchangeRate.eq(1)||direction==='DOMESTIC'&&currency!=='VND') throw new BadRequestException('Invalid currency/rate');
 if(!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>500) throw new BadRequestException('Invalid order lines');
 const lines=input.lines.map((l:Record<string,unknown>)=>{
 if(!l||typeof l!=='object') throw new BadRequestException('Invalid line');
 const quantity=decimal(l.quantity,4,true),unitPrice=decimal(l.unitPrice,4),discountVnd=decimal(l.discountVnd??0,2);
 if(discountVnd.gt(quantity.mul(unitPrice).mul(exchangeRate))) throw new BadRequestException('Discount exceeds merchandise');
 return {productId:str(l.productId),quantity,unitPrice,discountVnd};
 });
 const incoterm=opt(input.incoterm,3);
 if(incoterm&&!['EXW','FCA','CPT','CIP','DAP','DPU','DDP','FAS','FOB','CFR','CIF'].includes(incoterm)) throw new BadRequestException('Invalid Incoterm');
 const partnerId=str(input.partnerId);
 return this.db.$transaction(async tx=>{
 const partner=await tx.partner.findUnique({where:{id:partnerId}});
 if(!partner||(direction==='IMPORT'?!partner.supplier:!partner.customer)) throw new BadRequestException('Invalid partner');
 const order=await tx.tradeOrder.create({data:{code:str(input.code,100),direction,partnerId,currency,exchangeRate,incoterm,dueAt:date(input.dueAt),lines:{create:lines}},include:{lines:true}});
 await tx.audit.create({data:{userId:u.id,action:'CREATE_DRAFT',entity:'TradeOrder',entityId:order.id}});
 return this.withTotals(order);
 });
 }
}
