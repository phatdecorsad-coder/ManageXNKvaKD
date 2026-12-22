import {isPurchase} from './trade-direction';
import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import { allowed } from './access';
import {orderTotals} from './order-totals';
import {merchandise,allocate,importTax,landedCost} from './finance';
const zero = new Prisma.Decimal(0);
function positive(value: string, scale: number) {
 let n: Prisma.Decimal;
 try { n = new Prisma.Decimal(value); } catch { throw new BadRequestException('Invalid quantity or cost'); }
 if (!n.isFinite() || n.lte(0) || n.decimalPlaces()>scale || n.gte(new Prisma.Decimal(10).pow(20-scale))) throw new BadRequestException('Invalid quantity or cost');
 return n;
}
export class InventoryService {
 constructor(private db: PrismaClient) {}
 private async authorize(token:string, action:'read'|'write') {
 const id=readSession(token);
 if(!id) throw new UnauthorizedException();
 const user=await this.db.user.findUnique({where:{id}});
 if(!user?.active) throw new UnauthorizedException();
 if(!allowed(user.role,'warehouse',action)) throw new ForbiddenException();
 return user;
 }
 async slipTemplate(token:string,direction:string,input?:Record<string,unknown>){
  const user=await this.authorize(token,'read');
  if(direction!=='IN'&&direction!=='OUT')throw new BadRequestException('Loại phiếu không hợp lệ.');
  const key='stock-slip-template:'+direction;
  if(input===undefined){
   const setting=await this.db.setting.findUnique({where:{key}});
   return {template:setting?.value??null};
  }
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const {title,notes,leftSignature,rightSignature,columns,fontSize,showLogo}=input;
  const limits=[[title,160],[notes,2500],[leftSignature,100],[rightSignature,100]] as const;
  if(limits.some(([value,limit])=>typeof value!=='string'||value.trim().length>limit)||
   typeof title!=='string'||!title.trim()||typeof fontSize!=='number'||!Number.isInteger(fontSize)||fontSize<9||fontSize>14||
   typeof showLogo!=='boolean'||!Array.isArray(columns)||columns.length<2||columns.length>6||
   columns.some(column=>!['index','item','origin','quantity','unit','warranty'].includes(column))||
   new Set(columns).size!==columns.length||!columns.includes('item')||!columns.includes('quantity'))
   throw new BadRequestException('Mẫu in không hợp lệ. Cần giữ tên hàng và số lượng.');
  const value={title:title.trim(),notes:(notes as string).trim(),leftSignature:(leftSignature as string).trim(),
   rightSignature:(rightSignature as string).trim(),columns:columns as string[],fontSize,showLogo};
  return this.db.$transaction(async tx=>{
   await tx.setting.upsert({where:{key},create:{key,value},update:{value}});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE',entity:'StockSlipTemplate',entityId:direction}});
   return {template:value};
  });
 }
 async slipData(token:string,ids:string[]){
  await this.authorize(token,'read');
  if(!ids.length||ids.length>50||ids.some(id=>!id||id.length>120)||new Set(ids).size!==ids.length)
   throw new BadRequestException('Chọn tối đa 50 dòng ghi sổ.');
  const rows=await this.db.stockMovement.findMany({
   where:{id:{in:ids}},select:{id:true,reference:true,date:true,quantitySigned:true,
    warehouse:{select:{id:true,name:true,code:true}},product:{select:{sku:true,name:true,origin:true,unit:true}},
    line:{select:{order:{select:{id:true,code:true,partner:{select:{name:true,address:true}}}}}}},
  });
  if(rows.length!==ids.length)throw new BadRequestException('Có dòng ghi sổ đã bị xóa hoặc không tồn tại.');
  const first=rows[0],direction=first.quantitySigned.gt(0)?'IN':'OUT',order=first.line?.order;
  const day=(date:Date)=>new Date(+date+25200000).toISOString().slice(0,10);
  if(rows.some(row=>row.warehouse.id!==first.warehouse.id||row.quantitySigned.gt(0)!==(direction==='IN')||
   row.line?.order.id!==order?.id||day(row.date)!==day(first.date)))
   throw new BadRequestException('Các dòng phải cùng kho, loại nhập/xuất, đơn liên kết và ngày ghi sổ.');
  const byId=new Map(rows.map(row=>[row.id,row]));
  const details=await this.db.setting.findMany({where:{key:{in:ids.map(id=>'stock-slip-details:'+id)}}});
  const metadata=new Map(details.map(row=>[row.key,row.value]));
  return {direction,warehouse:{name:first.warehouse.name,code:first.warehouse.code},date:first.date,
   orderCode:order?.code??null,partner:order?.partner??null,
   rows:ids.map(id=>{
    const row=byId.get(id)!;
    return {id,reference:row.reference,product:row.product,quantity:row.quantitySigned.abs(),
     details:metadata.get('stock-slip-details:'+id)??null};
   })};
 }
 async saveSlipDetails(token:string,id:string,input:Record<string,unknown>){
  const user=await this.authorize(token,'write');
  const value:Record<string,string>={};
  for(const [key,limit] of Object.entries({recipient:160,taxCode:40,serial:500,warranty:160})){
   if(typeof input?.[key]!=='string'||(input[key] as string).trim().length>limit)
    throw new BadRequestException('Thông tin in phiếu không hợp lệ.');
   value[key]=(input[key] as string).trim();
  }
  return this.db.$transaction(async tx=>{
   if(!await tx.stockMovement.findUnique({where:{id},select:{id:true}}))throw new BadRequestException('Không tìm thấy dòng ghi sổ.');
   const key='stock-slip-details:'+id;
   await tx.setting.upsert({where:{key},create:{key,value},update:{value}});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE_PRINT_DETAILS',entity:'StockMovement',entityId:id}});
   return {details:value};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async orders(token:string,direction:string,page=1,orderId?:string){
  await this.authorize(token,'write');
  if(direction!=='IMPORT'&&direction!=='EXPORT'&&direction!=='DOMESTIC'&&direction!=='DOMESTIC_PURCHASE')
   throw new BadRequestException('Loại đơn không hợp lệ.');
  if(!Number.isSafeInteger(page)||page<1||page>100000)throw new BadRequestException('Trang không hợp lệ.');
  const orders=await this.db.tradeOrder.findMany({
   where:{direction,...(orderId?{id:orderId}:{}),status:{in:['DRAFT','TRANSIT']}},
   select:{id:true,code:true,lines:{select:{id:true,productId:true,quantity:true,product:{select:{id:true,sku:true,name:true}},
    movements:{select:{quantitySigned:true}}}}},
   orderBy:{createdAt:'desc'},skip:(page-1)*50,take:50,
  });
  return orders.map(order=>({...order,lines:order.lines.map(({movements,...line})=>{
   const posted=movements.reduce((total,row)=>total.plus(row.quantitySigned.abs()),zero);
   return {...line,posted,remaining:line.quantity.minus(posted)};
  })}));
 }
 async warehouses(token:string){await this.authorize(token,'read');return this.db.warehouse.findMany({orderBy:{code:'asc'}});}
 async createWarehouse(token:string,input:{code:string;name:string}){const u=await this.authorize(token,'write');if(u.role!=='ADMIN')throw new ForbiddenException();if(typeof input.code!=='string'||typeof input.name!=='string'||!input.code.trim()||!input.name.trim()||input.code.length>100||input.name.length>500)throw new BadRequestException('Invalid warehouse');return this.db.$transaction(async tx=>{const w=await tx.warehouse.create({data:{code:input.code.trim(),name:input.name.trim()}});await tx.audit.create({data:{userId:u.id,action:'CREATE',entity:'Warehouse',entityId:w.id}});return w;});}
 async changeWarehouse(token:string,id:string,input?:{code:string;name:string}) {
  const user=await this.authorize(token,'write');
  const code=input?.code, name=input?.name;
  if(input!==undefined&&(typeof code!=='string'||typeof name!=='string'||!code.trim()||!name.trim()||code.trim().length>100||name.trim().length>500))
   throw new BadRequestException('Mã kho hoặc tên kho không hợp lệ.');
  return this.db.$transaction(async tx=>{
   if(!await tx.warehouse.findUnique({where:{id}})) throw new BadRequestException('Không tìm thấy kho.');
   if(input===undefined&&await tx.stockMovement.count({where:{warehouseId:id}}))
    throw new BadRequestException('Kho đã có lịch sử nhập xuất nên không thể xóa.');
   if(code&&await tx.warehouse.findFirst({where:{id:{not:id},code:{equals:code.trim(),mode:'insensitive'}}}))
    throw new BadRequestException('Mã kho đã được sử dụng.');
   const warehouse=code&&name?await tx.warehouse.update({where:{id},data:{code:code.trim(),name:name.trim()}}):await tx.warehouse.delete({where:{id}});
   await tx.audit.create({data:{userId:user.id,action:input?'UPDATE':'DELETE',entity:'Warehouse',entityId:id}});
   return warehouse;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async changeMovement(token:string,id:string,input?:{reference:string;quantity:string}) {
  const user=await this.authorize(token,'write');
  const reference=input?.reference;
  if(input!==undefined&&(typeof reference!=='string'||!reference.trim()||reference.trim().length>100))
   throw new BadRequestException('Mã phiếu không hợp lệ.');
  const quantity=input===undefined?zero:positive(input.quantity,4);
  return this.db.$transaction(async tx=>{
   const m=await tx.stockMovement.findUnique({where:{id},include:{line:{include:{order:true}}}});
   if(!m) throw new BadRequestException('Không tìm thấy phiếu kho.');
   if(!await tx.audit.findFirst({where:{entity:'StockMovement',entityId:id,action:'POST_STOCK'},select:{id:true}}))
    throw new BadRequestException('Chỉ sửa hoặc xóa phiếu ghi sổ trực tiếp. Phiếu chuyển kho, kiểm kê và nhập Excel có quy trình riêng.');
   if(!m.line&&user.role!=='ADMIN') throw new ForbiddenException();
   if(m.line?.order.status==='COMPLETED'&&user.role!=='ADMIN')
    throw new BadRequestException('Đơn liên kết đã hoàn tất. Admin có thể mở lại đơn trong module Thương mại để điều chỉnh phiếu kho.');
   if(m.line?.order.status==='CANCELLED')
    throw new BadRequestException('Đơn liên kết đã hủy.');
   await periodGuard(tx,monthOf(m.date));
   const signed=m.quantitySigned.gt(0)?quantity:quantity.neg();
   if(!signed.eq(m.quantitySigned)){
    const scope={warehouseId:m.warehouseId,productId:m.productId,id:{not:id}};
    if(await tx.stockMovement.findFirst({where:{...scope,date:{gte:m.date}},select:{id:true}}))
     throw new BadRequestException('Đã có giao dịch kho sau phiếu này. Hãy dùng kiểm kê và điều chỉnh tồn.');
    const prior=await tx.stockMovement.aggregate({where:scope,_sum:{quantitySigned:true}});
    if((prior._sum.quantitySigned??zero).plus(signed).lt(0))
     throw new BadRequestException('Thao tác sẽ làm tồn kho âm.');
    if(m.line){
     const other=await tx.stockMovement.aggregate({where:{lineId:m.line.id,id:{not:id}},_sum:{quantitySigned:true}});
     if((other._sum.quantitySigned??zero).abs().plus(quantity).gt(m.line.quantity))
      throw new BadRequestException('Số lượng vượt mức còn lại của dòng đơn hàng.');
    }
   }
   const order=m.line?.order;
   if(order?.status==='COMPLETED'){
    if(order.recognizedAt)await periodGuard(tx,monthOf(order.recognizedAt));
    if(!signed.eq(m.quantitySigned)){
     if(await tx.payment.count({where:{orderId:order.id}}))
      throw new BadRequestException('Đơn đã thanh toán. Cần đối chiếu khoản thanh toán trước khi thay đổi số lượng hoặc xóa phiếu.');
     await tx.tradeOrder.update({where:{id:order.id},data:{status:'DRAFT',recognizedAt:null}});
     const audit=await tx.audit.create({data:{userId:user.id,action:'REOPEN_ORDER',entity:'TradeOrder',entityId:order.id}});
     await tx.setting.create({data:{key:'order-reopen-audit:'+audit.id,value:{reason:'Điều chỉnh phiếu kho '+m.reference,previousRecognizedAt:order.recognizedAt?.toISOString()??null}}});
    }
   }
   if(reference&&await tx.stockMovement.findFirst({where:{id:{not:id},reference:reference.trim()},select:{id:true}}))
    throw new BadRequestException('Mã phiếu đã được sử dụng.');
   const movement=reference?await tx.stockMovement.update({where:{id},data:{reference:reference.trim(),quantitySigned:signed}}):await tx.stockMovement.delete({where:{id}});
   if(!input)await tx.setting.deleteMany({where:{key:'stock-slip-details:'+id}});
   await tx.audit.create({data:{userId:user.id,action:input?'UPDATE_STOCK':'DELETE_STOCK',entity:'StockMovement',entityId:id}});
   return movement;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async importOpening(token:string,input:unknown){
 const u=await this.authorize(token,'write');if(u.role!=='ADMIN')throw new ForbiddenException();
 if(!Array.isArray(input)||input.length<1||input.length>100)throw new BadRequestException('Import 1–100 rows');
 const field=(v:unknown,max:number)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new BadRequestException('Invalid field');return v.trim();};
 const seen=new Set<string>();const rows=input.map((v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new BadRequestException('Invalid row');const b=v as Record<string,unknown>;const sku=field(b.sku,100),warehouseCode=field(b.warehouseCode,100),key=JSON.stringify([sku,warehouseCode]);if(seen.has(key))throw new BadRequestException('Duplicate SKU/warehouse');seen.add(key);return {sku,warehouseCode,quantity:positive(field(b.quantity,40),4),unitCost:positive(field(b.unitCost,40),4)};});
 return this.db.$transaction(async tx=>{const date=new Date();await periodGuard(tx,monthOf(date));let created=0;const skipped:string[]=[];for(const row of rows){const p=await tx.product.findUnique({where:{sku:row.sku},select:{id:true}}),w=await tx.warehouse.findUnique({where:{code:row.warehouseCode},select:{id:true}});if(!p||!w)throw new BadRequestException('Unknown SKU or warehouse: '+row.sku+' / '+row.warehouseCode);const reference='OPEN:'+p.id+':'+w.id;const prior=await tx.stockMovement.findUnique({where:{reference}});if(prior){if(prior.productId===p.id&&prior.warehouseId===w.id&&prior.quantitySigned.eq(row.quantity)&&prior.unitCost.eq(row.unitCost)){skipped.push(row.sku+' / '+row.warehouseCode);continue;}throw new BadRequestException('Opening balance differs: '+row.sku);}if(await tx.stockMovement.count({where:{productId:p.id,warehouseId:w.id}}))throw new BadRequestException('Existing stock history: '+row.sku+' / '+row.warehouseCode);const m=await tx.stockMovement.create({data:{reference,productId:p.id,warehouseId:w.id,date,quantitySigned:row.quantity,unitCost:row.unitCost}});await tx.audit.create({data:{userId:u.id,action:'IMPORT_OPENING',entity:'StockMovement',entityId:m.id}});created++;}return {created,skipped};},{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async importWarehouses(token:string,input:unknown){const u=await this.authorize(token,'write');if(u.role!=='ADMIN')throw new ForbiddenException();if(!Array.isArray(input)||input.length<1||input.length>100)throw new BadRequestException('Import 1–100 warehouses');const seen=new Set<string>();const rows=input.map((v:unknown)=>{if(!v||typeof v!=='object')throw new BadRequestException('Invalid row');const b=v as Record<string,unknown>;if(typeof b.code!=='string'||typeof b.name!=='string'||!b.code.trim()||!b.name.trim()||b.code.length>100||b.name.length>500)throw new BadRequestException('Invalid warehouse');const code=b.code.trim(),name=b.name.trim();if(seen.has(code.toLowerCase()))throw new BadRequestException('Duplicate warehouse');seen.add(code.toLowerCase());return {code,name};});return this.db.$transaction(async tx=>{let created=0;const skipped:string[]=[];for(const data of rows){if(await tx.warehouse.findFirst({where:{code:{equals:data.code,mode:'insensitive'}}})){skipped.push(data.code);continue;}const w=await tx.warehouse.create({data});await tx.audit.create({data:{userId:u.id,action:'IMPORT',entity:'Warehouse',entityId:w.id}});created++;}return {created,skipped};},{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 async movements(token:string,warehouseId:string,page=1){
  await this.authorize(token,'read');
  if(!Number.isSafeInteger(page)||page<1||page>100000)throw new BadRequestException('Trang không hợp lệ.');
  return this.db.$transaction(async tx=>{
   const rows=await tx.stockMovement.findMany({
    where:{warehouseId},include:{product:true,line:{include:{tax:true,order:{select:{code:true,direction:true,orderTaxRate:true}}}}},
    orderBy:[{date:'desc'},{id:'desc'}],skip:(page-1)*50,take:50,
   });
   if(!rows.length)return [];
   const products=[...new Set(rows.map(row=>row.productId))];
   const running=await tx.$queryRaw<{id:string;quantityAfter:Prisma.Decimal}[]>`
    SELECT id, "quantityAfter" FROM (
     SELECT id, SUM("quantitySigned") OVER (
      PARTITION BY "productId" ORDER BY date, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
     ) AS "quantityAfter"
     FROM "StockMovement" WHERE "warehouseId"=${warehouseId} AND "productId" IN (${Prisma.join(products)})
    ) AS stock WHERE id IN (${Prisma.join(rows.map(row=>row.id))})`;
   const byId=new Map(running.map(row=>[row.id,row.quantityAfter]));
   return rows.map(({line,...row})=>{
    const quantityAfter=byId.get(row.id)!;
    const tax=line?.tax;
    const customs=tax&&row.quantitySigned.gt(0)?importTax(tax.customsValue,tax.dutyRate,tax.otherTax,tax.vatRate,tax.nonDeductibleVat):null;
    const share=line?row.quantitySigned.abs().div(line.quantity):zero;
    return {...row,quantityAfter,quantityBefore:quantityAfter.minus(row.quantitySigned),
     movementValue:row.quantitySigned.abs().mul(row.unitCost).toDecimalPlaces(2),
     orderCode:line?.order.code??null,orderTaxRate:line?.order.orderTaxRate??null,
     customs:customs&&tax?{duty:customs.duty.mul(share).toDecimalPlaces(2),vat:customs.vat.mul(share).toDecimalPlaces(2),
      other:tax.otherTax.mul(share).toDecimalPlaces(2),nonDeductibleVat:tax.nonDeductibleVat.mul(share).toDecimalPlaces(2)}:null};
   });
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async balances(token:string,warehouseId:string) {
 await this.authorize(token,'read');
 const rows=await this.db.stockMovement.findMany({where:{warehouseId},include:{product:true}});
 const map=new Map<string,{product:typeof rows[number]['product'];quantity:Prisma.Decimal;value:Prisma.Decimal}>();
 for(const r of rows){const x=map.get(r.productId)??{product:r.product,quantity:zero,value:zero};x.quantity=x.quantity.plus(r.quantitySigned);x.value=x.value.plus(r.quantitySigned.mul(r.unitCost));map.set(r.productId,x);}
 return Array.from(map.values()).map(x=>({...x,unitCost:x.quantity.gt(0)?x.value.div(x.quantity):null}));
 }
 async reconcile(token:string,input:{reference:string;productId:string;warehouseId:string;expected:string;actual:string;reason:string;unitCost?:string}){
 const user=await this.authorize(token,'write');if(user.role!=='ADMIN')throw new ForbiddenException();
 if(typeof input?.reference!=='string'||!input.reference.trim()||input.reference.trim().length>100||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>500)throw new BadRequestException('Invalid reconciliation reference or reason');
 const parse=(v:string)=>{if(typeof v!=='string')throw new BadRequestException('Invalid count');return /^0(?:\.0{1,4})?$/.test(v)?zero:positive(v,4);};
 const expected=parse(input.expected),actual=parse(input.actual);
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(new Date()));
 if(!await tx.product.findUnique({where:{id:input.productId}})||!await tx.warehouse.findUnique({where:{id:input.warehouseId}}))throw new BadRequestException('Unknown product or warehouse');
 const rows=await tx.stockMovement.findMany({where:{productId:input.productId,warehouseId:input.warehouseId},select:{quantitySigned:true,unitCost:true}});
 const balance=rows.reduce((s,m)=>s.plus(m.quantitySigned),zero),value=rows.reduce((s,m)=>s.plus(m.quantitySigned.mul(m.unitCost)),zero);
 if(!balance.eq(expected))throw new BadRequestException('Stock changed; refresh and recount');
 const delta=actual.minus(balance);if(delta.eq(0))throw new BadRequestException('No adjustment required');
 const unitCost=balance.gt(0)?value.div(balance).toDecimalPlaces(4):positive(input.unitCost??'',4);
 if(!unitCost.isFinite()||unitCost.lt(0))throw new BadRequestException('Invalid inventory valuation');
 const movement=await tx.stockMovement.create({data:{reference:input.reference.trim(),productId:input.productId,warehouseId:input.warehouseId,date:new Date(),quantitySigned:delta,unitCost}});
 await tx.audit.create({data:{userId:user.id,action:'RECONCILE_STOCK',entity:'StockMovement',entityId:movement.id}});
 await tx.setting.create({data:{key:'reconciliation:'+movement.id,value:{reason:input.reason.trim(),expected:expected.toString(),actual:actual.toString(),delta:delta.toString()}}});
 return movement;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async transfer(token:string,input:{reference:string;productId:string;fromWarehouseId:string;toWarehouseId:string;quantity:string}){
 const user=await this.authorize(token,'write');
 if(typeof input?.reference!=='string'||!input.reference.trim()||input.reference.trim().length>90||typeof input.productId!=='string'||typeof input.fromWarehouseId!=='string'||typeof input.toWarehouseId!=='string'||input.fromWarehouseId===input.toWarehouseId)throw new BadRequestException('Invalid transfer');
 const quantity=positive(input.quantity,4),reference=input.reference.trim();
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(new Date()));
 const warehouses=await tx.warehouse.count({where:{id:{in:[input.fromWarehouseId,input.toWarehouseId]}}});
 if(warehouses!==2||!await tx.product.findUnique({where:{id:input.productId}}))throw new BadRequestException('Unknown warehouse or product');
 const rows=await tx.stockMovement.findMany({where:{productId:input.productId,warehouseId:input.fromWarehouseId},select:{quantitySigned:true,unitCost:true}});
 const balance=rows.reduce((s,m)=>s.plus(m.quantitySigned),zero),value=rows.reduce((s,m)=>s.plus(m.quantitySigned.mul(m.unitCost)),zero);
 if(balance.lt(quantity))throw new BadRequestException('Insufficient stock');
 const unitCost=value.div(balance).toDecimalPlaces(4);
 if(!unitCost.isFinite()||unitCost.lt(0))throw new BadRequestException('Invalid inventory valuation');
 const date=new Date();
 const out=await tx.stockMovement.create({data:{reference:reference+':OUT',productId:input.productId,warehouseId:input.fromWarehouseId,date,quantitySigned:quantity.neg(),unitCost}});
 const incoming=await tx.stockMovement.create({data:{reference:reference+':IN',productId:input.productId,warehouseId:input.toWarehouseId,date,quantitySigned:quantity,unitCost}});
 await tx.audit.create({data:{userId:user.id,action:'TRANSFER_OUT',entity:'StockMovement',entityId:out.id}});
 await tx.audit.create({data:{userId:user.id,action:'TRANSFER_IN',entity:'StockMovement',entityId:incoming.id}});
 return {out,incoming};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async post(token:string,input:{reference:string;productId:string;warehouseId:string;lineId?:string;direction:'IN'|'OUT';quantity:string;unitCost?:string}) {
 const user=await this.authorize(token,'write');
 if(!input.reference?.trim()||input.reference.length>100||!['IN','OUT'].includes(input.direction)) throw new BadRequestException('Invalid movement');
 const quantity=positive(input.quantity,4);
 return this.db.$transaction(async tx=>{await periodGuard(tx,monthOf(new Date()));
 const product=await tx.product.findUnique({where:{id:input.productId}});
 if(!product) throw new BadRequestException('Unknown product');
 const warehouse=await tx.warehouse.findUnique({where:{id:input.warehouseId}});
 if(!warehouse) throw new BadRequestException('Unknown warehouse');
 let linkedCost:Prisma.Decimal|undefined;
 if(input.lineId) {
 const line=await tx.orderLine.findUnique({where:{id:input.lineId},include:{order:true,movements:true}});
 if(!line||line.productId!==input.productId||line.order.status==='CANCELLED'||line.order.status==='COMPLETED'||isPurchase(line.order.direction)!==(input.direction==='IN')) throw new BadRequestException('Invalid order line');
 const moved=line.movements.reduce((s,m)=>s.plus(m.quantitySigned.abs()),zero);
 if(moved.plus(quantity).gt(line.quantity)) throw new BadRequestException('Movement exceeds order quantity');
 if(input.direction==='IN'){
 const order=await tx.tradeOrder.findUniqueOrThrow({where:{id:line.orderId},include:{lines:{include:{tax:true},orderBy:{id:'asc'}},logistics:true}});
 const goods=order.lines.map(l=>merchandise(l.quantity,l.unitPrice,order.exchangeRate).minus(l.discountVnd));
 const domestic=order.direction==='DOMESTIC_PURCHASE';
 const logistics=order.logistics.reduce((s,l)=>s.plus(l.amountVnd),zero);
 const shares=allocate(domestic?logistics.plus(orderTotals(order).otherChargesTotal):logistics,goods);
 const i=order.lines.findIndex(l=>l.id===line.id),tax=order.lines[i].tax;
 if(!domestic&&!tax)throw new BadRequestException('Chưa có dữ liệu Thuế NK cho dòng hàng này. Hãy lưu thông tin thuế trước khi nhập kho.');
 linkedCost=line.lockedUnitCost??landedCost(goods[i],shares[i],!domestic&&tax?importTax(tax.customsValue,tax.dutyRate,tax.otherTax,tax.vatRate,tax.nonDeductibleVat).costTax:zero,line.quantity).unitCost.toDecimalPlaces(4);
 }
 } else if(user.role!=='ADMIN') throw new ForbiddenException('Unlinked adjustments require administrator');
 const rows=await tx.stockMovement.findMany({where:{productId:input.productId,warehouseId:input.warehouseId},select:{quantitySigned:true,unitCost:true}});
 const balance=rows.reduce((s,m)=>s.plus(m.quantitySigned),zero);
 const value=rows.reduce((s,m)=>s.plus(m.quantitySigned.mul(m.unitCost)),zero);
 if(input.direction==='OUT'&&quantity.gt(balance)) throw new BadRequestException('Insufficient stock');
 const unitCost=input.direction==='IN'?(linkedCost??positive(input.unitCost??'',4)):(quantity.eq(balance)?value.div(quantity):value.div(balance)).toDecimalPlaces(4);
 if(!unitCost.isFinite()||unitCost.lt(0)) throw new BadRequestException('Invalid inventory valuation');
 const movement=await tx.stockMovement.create({data:{reference:input.reference.trim(),productId:input.productId,warehouseId:input.warehouseId,lineId:input.lineId,date:new Date(),quantitySigned:input.direction==='IN'?quantity:quantity.neg(),unitCost}});
 await tx.audit.create({data:{userId:user.id,action:'POST_STOCK',entity:'StockMovement',entityId:movement.id}});
 return movement;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
