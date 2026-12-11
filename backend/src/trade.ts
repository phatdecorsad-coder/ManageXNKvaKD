import {isPurchase} from './trade-direction';
import { hasOrderFinancialFields, orderTotals, parseOrderFinancials, validateOrderTotal } from './order-totals';
import {quotationDefaults} from './quotation-defaults';
import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma, Direction } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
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
 async listOrders(token:string,direction:Direction,page=1,archiveMode: "include"|"only"|"exclude"="exclude") {
 const u=await auth(this.db,token,'trade','read');
 this.checkDirection(u.role,direction);
 if(archiveMode==='only'&&u.role!=='ADMIN')throw new ForbiddenException();
 if(!Number.isSafeInteger(page)||page<1||page>100000) throw new BadRequestException('Invalid page');
 const markers=await this.db.setting.findMany({where:{key:{startsWith:'deleted-order:'}},select:{key:true}});
 const archived=new Set(markers.map(({key})=>key.slice('deleted-order:'.length)));
 const orders=await this.db.tradeOrder.findMany({where:{direction,...(archiveMode==='only'?{id:{in:[...archived]}}:archiveMode==='exclude'&&archived.size?{id:{notIn:[...archived]}}:{})},orderBy:{createdAt:'desc'},skip:(page-1)*50,take:50,include:{partner:true,lines:{include:{product:true}}}});
 return orders.map(order=>({...this.withTotals(order),archived:archived.has(order.id)}));
 }
 async quotation(token:string,id:string,input?:Record<string,unknown>){
  const actor=await auth(this.db,token,'trade','read');
  if(input!==undefined&&actor.role!=='ADMIN')throw new ForbiddenException();
  const key='order-quotation:'+id;
  return this.db.$transaction(async tx=>{
   const order=await tx.tradeOrder.findUnique({where:{id},include:{partner:{select:{name:true,address:true,phone:true,email:true}},
    lines:{include:{product:{select:{sku:true,name:true,origin:true,unit:true,imageUrl:true}}}}}});
   if(!order||isPurchase(order.direction)||order.status==='CANCELLED')throw new NotFoundException('Báo giá không khả dụng.');
   this.checkDirection(actor.role,order.direction);
   if(input!==undefined){
    const fields:Record<string,number>={companyName:500,taxCode:80,companyAddress:500,companyContact:500,title:180,
     customer:500,address:500,contact:300,code:100,date:10,staff:160,phone:60,validity:120,configuration:200,
     section:160,intro:2000,serviceLife:200,notes:3000,about:4000,terms:4000,signature:250,customerSignature:250};
    const values:Record<string,Prisma.InputJsonValue>={};
    for(const [field,max] of Object.entries(fields)){
     const value=input[field];
     if(typeof value!=='string'||value.trim().length>max)throw new BadRequestException('Trường báo giá không hợp lệ: '+field);
     values[field]=value.trim();
    }
    if(!values.title||!values.code||!values.companyName||!values.date||
     !/^\d{4}-\d{2}-\d{2}$/.test(String(values.date))||
     !Number.isFinite(Date.parse(String(values.date)))||
     new Date(String(values.date)).toISOString().slice(0,10)!==values.date)
     throw new BadRequestException('Cần nhập công ty, tiêu đề, mã và ngày báo giá hợp lệ.');
    for(const [field,max] of Object.entries({panelCount:1000000,watts:10000,sunHours:24,efficiency:100})){
     const value=input[field];
     if(value!==''){
      const n=decimal(value,4,true);
      if(n.gt(max)||(field==='panelCount'&&!n.isInteger()))throw new BadRequestException('Thông số ước tính không hợp lệ.');
     }
     values[field]=String(value);
    }
    const descriptions=input.lines;
    if(!Array.isArray(descriptions)||descriptions.length>order.lines.length)throw new BadRequestException('Dòng báo giá không hợp lệ.');
    const valid=new Set(order.lines.map(line=>line.id)), seen=new Set<string>();
    values.lines=descriptions.map((item:unknown)=>{
     const row=item as Record<string,unknown>|null;
     if(typeof row?.id!=='string'||!valid.has(row.id)||seen.has(row.id))throw new BadRequestException('Dòng báo giá đã thay đổi. Vui lòng tải lại.');
     seen.add(row.id);
     return {id:row.id,description:opt(row.description,2000)??'',manufacturer:opt(row.manufacturer,160)??''};
    });
    await tx.setting.upsert({where:{key},create:{key,value:values},update:{value:values}});
    await tx.audit.create({data:{userId:actor.id,action:'UPDATE_QUOTATION',entity:'TradeOrder',entityId:id}});
    return {fields:values};
   }
   const settings=await tx.setting.findMany({where:{key:{in:['company',key]}}});
   const {partner,lines,code,currency,exchangeRate,orderTaxRate,orderTaxNote,otherCharges,createdAt}=order;
   const discountTotal=lines.reduce((sum,line)=>sum.plus(line.discountVnd),new Prisma.Decimal(0));
   const {netGoods,...totals}=orderTotals(order);
   const grossLines=lines.map(line=>line.quantity.mul(line.unitPrice).mul(exchangeRate).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_UP));
   return {partner,lines:lines.map(({id,quantity,unitPrice,discountVnd,product})=>({id,quantity,unitPrice,discountVnd,product})),
    code,currency,exchangeRate,createdAt,orderTaxRate,orderTaxNote,otherCharges:otherCharges??[],totals,
    defaults:quotationDefaults,discountTotal,grossLines,grossTotal:netGoods.plus(discountTotal).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_UP),
    company:settings.find(s=>s.key==='company')?.value??{},fields:settings.find(s=>s.key===key)?.value??null};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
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
   if(order.direction==='DOMESTIC_PURCHASE'&&
    !orderTotals(order).otherChargesTotal.eq(orderTotals({...order,...data}).otherChargesTotal)&&
    await tx.stockMovement.count({where:{line:{orderId:id}}}))
    throw new BadRequestException('Đã ghi sổ nhập kho. Không thể đổi tổng khoản cộng đang tính trong giá vốn.');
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
  if(!recognizedAt||+recognizedAt>Date.now())throw new BadRequestException('Ngày ghi nhận phải hợp lệ và không được ở tương lai.');
  const businessDate=(value:Date)=>new Date(+value+25200000).toISOString().slice(0,10);
  return this.db.$transaction(async tx=>{
   await periodGuard(tx,monthOf(recognizedAt));
   const order=await tx.tradeOrder.findUnique({where:{id},include:{lines:{include:{
    product:{select:{sku:true}},movements:{select:{quantitySigned:true,date:true}},
   }}}});
   if(!order||!['DRAFT','TRANSIT'].includes(order.status))throw new BadRequestException('Chỉ có thể hoàn tất đơn nháp hoặc đang vận chuyển.');
   this.checkDirection(user.role,order.direction);
   const inbound=isPurchase(order.direction),kind=inbound?'nhập':'xuất';
   const discrepancies:string[]=[],issues:string[]=[];
   let latest='';
   for(const line of order.lines){
    const net=line.movements.reduce((sum,m)=>sum.plus(m.quantitySigned),new Prisma.Decimal(0));
    const posted=inbound?net:net.neg();
    if(!posted.eq(line.quantity))discrepancies.push(line.product.sku+': đã '+kind+' '+posted.toFixed()+' / cần '+line.quantity.toFixed()+'.');
    for(const movement of line.movements){
     const day=businessDate(movement.date);
     if(day>latest)latest=day;
    }
   }
   if(discrepancies.length){
    issues.push('Số lượng ghi sổ '+kind+' kho liên kết với đơn '+order.code+' chưa khớp.',...discrepancies.slice(0,5));
    if(discrepancies.length>5)issues.push('Còn '+(discrepancies.length-5)+' dòng cần đối chiếu.');
   }
   if(latest>businessDate(recognizedAt))issues.push('Ngày ghi nhận phải từ '+latest.split('-').reverse().join('/')+' trở đi, theo phiếu kho mới nhất.');
   if(issues.length)throw new BadRequestException(issues.join('\n'));
   const result=await tx.tradeOrder.update({where:{id},data:{status:'COMPLETED',recognizedAt}});
   await tx.audit.create({data:{userId:user.id,action:'COMPLETE_ORDER',entity:'TradeOrder',entityId:id}});
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async reopen(token:string,id:string,input:Record<string,unknown>){
  const user=await auth(this.db,token,'trade','write');
  if(user.role!=='ADMIN')throw new ForbiddenException();
  if(typeof input.reason!=='string'||!input.reason.trim()||input.reason.trim().length>500)
   throw new BadRequestException('Nhập lý do mở lại đơn từ 1 đến 500 ký tự.');
  const reason=input.reason.trim();
  return this.db.$transaction(async tx=>{
   const order=await tx.tradeOrder.findUnique({where:{id},select:{status:true,recognizedAt:true,_count:{select:{payments:true}}}});
   if(!order)throw new NotFoundException('Không tìm thấy đơn.');
   if(order.status!=='COMPLETED'||!order.recognizedAt)throw new ConflictException('Chỉ mở lại đơn đã hoàn tất và có ngày ghi nhận.');
   await periodGuard(tx,monthOf(order.recognizedAt));
   if(order._count.payments)throw new ConflictException('Đơn đã thanh toán. Cần đối chiếu và điều chỉnh khoản thanh toán trước khi mở lại.');
   const result=await tx.tradeOrder.update({where:{id},data:{status:'DRAFT',recognizedAt:null}});
   const audit=await tx.audit.create({data:{userId:user.id,action:'REOPEN_ORDER',entity:'TradeOrder',entityId:id}});
   await tx.setting.create({data:{key:'order-reopen-audit:'+audit.id,value:{reason,previousRecognizedAt:order.recognizedAt.toISOString()}}});
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 private async orderDeletion(tx:Prisma.TransactionClient,id:string){
  const order=await tx.tradeOrder.findUnique({where:{id},select:{
   code:true,direction:true,status:true,recognizedAt:true,
   _count:{select:{logistics:true,shipments:true,payments:true,documents:true}},
   lines:{select:{lockedUnitCost:true,tax:{select:{id:true}},movements:{select:{reference:true}}}},
  }});
  if(!order)throw new NotFoundException('Không tìm thấy đơn. Đơn có thể đã được xóa.');
  const references=order.lines.flatMap(line=>line.movements.map(movement=>movement.reference));
  const taxCount=order.lines.filter(line=>line.tax).length;
  const dependencies=[
   ...(references.length?[references.length+' phiếu kho ('+[...new Set(references)].slice(0,10).join(', ')+')']:[]),
   ...(order.lines.some(line=>line.lockedUnitCost!==null)?['Giá vốn đã chốt']:[]),
   ...(taxCount?[taxCount+' hồ sơ thuế NK']:[]),
   ...(order._count.logistics?[order._count.logistics+' chi phí logistics']:[]),
   ...(order._count.shipments?[order._count.shipments+' bản ghi vận chuyển']:[]),
   ...(order._count.payments?[order._count.payments+' khoản thanh toán']:[]),
   ...(order._count.documents?[order._count.documents+' chứng từ']:[]),
  ];
  return {order,dependencies,archive:dependencies.length>0||order.status!=='DRAFT'||!!order.recognizedAt};
 }
 async deletionPreview(token:string,id:string){
  const user=await auth(this.db,token,'trade','write');
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const {dependencies,archive}=await this.orderDeletion(this.db,id);
  return {dependencies,archive};
 }
 async deleteDraft(token:string,id:string) {
  const user=await auth(this.db,token,'trade','write');
  try {
   return await this.db.$transaction(async tx=>{
    const {order,dependencies,archive}=await this.orderDeletion(tx,id);
    this.checkDirection(user.role,order.direction);
    const key='deleted-order:'+id;
    if(archive){
     if(user.role!=='ADMIN')throw new ConflictException(dependencies.length?'Đơn đang liên kết: '+dependencies.join(', '):'Chỉ được xóa đơn đang ở trạng thái nháp.');
     const value={code:order.code,deletedAt:new Date().toISOString(),dependencies};
     await tx.setting.upsert({where:{key},create:{key,value},update:{value}});
     await tx.audit.create({data:{userId:user.id,action:'ARCHIVE_ORDER',entity:'TradeOrder',entityId:id}});
     return {id,archived:true,dependencies};
    }
    await tx.setting.deleteMany({where:{key}});
    await tx.orderLine.deleteMany({where:{orderId:id}});
    await tx.setting.deleteMany({where:{key:'order-quotation:'+id}});
    await tx.tradeOrder.delete({where:{id}});
    await tx.audit.create({data:{userId:user.id,action:'DELETE_DRAFT',entity:'TradeOrder',entityId:id}});
    return {id};
   },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  } catch(error) {
   if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2003','P2025','P2034'].includes(error.code)) {
    throw new ConflictException('Đơn vừa thay đổi hoặc phát sinh nghiệp vụ. Tải lại danh sách rồi kiểm tra trước khi xóa.');
   }
   throw error;
  }
 }
 async updateDraft(token:string,id:string,input:Record<string,unknown>) {
 const u=await auth(this.db,token,'trade','write');
 if(hasOrderFinancialFields(input)) throw new BadRequestException('Dùng chức năng tài chính của đơn để lưu thuế và khoản cộng');
 const direction=input.direction as Direction;
 this.checkDirection(u.role,direction);
 const currency=str(input.currency,3).toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Invalid currency');
 const exchangeRate=decimal(input.exchangeRate,6,true);
 if((currency==='VND'&&!exchangeRate.eq(1))||(['DOMESTIC','DOMESTIC_PURCHASE'].includes(direction)&&currency!=='VND')) throw new BadRequestException('Invalid currency/rate');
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
  if(!partner||(isPurchase(direction)?!partner.supplier:!partner.customer)) throw new BadRequestException('Invalid partner');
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
 if(currency==='VND'&&!exchangeRate.eq(1)||['DOMESTIC','DOMESTIC_PURCHASE'].includes(direction)&&currency!=='VND') throw new BadRequestException('Invalid currency/rate');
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
 if(!partner||(isPurchase(direction)?!partner.supplier:!partner.customer)) throw new BadRequestException('Invalid partner');
 const order=await tx.tradeOrder.create({data:{code:str(input.code,100),direction,partnerId,currency,exchangeRate,incoterm,dueAt:date(input.dueAt),lines:{create:lines}},include:{lines:true}});
 await tx.audit.create({data:{userId:u.id,action:'CREATE_DRAFT',entity:'TradeOrder',entityId:order.id}});
 return this.withTotals(order);
 });
 }
}
