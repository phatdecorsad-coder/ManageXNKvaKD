import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import { allowed } from './access';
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
 async balances(token:string,warehouseId:string) {
 await this.authorize(token,'read');
 const rows=await this.db.stockMovement.groupBy({by:['productId'],where:{warehouseId},_sum:{quantitySigned:true}});
 return rows.map(r=>({productId:r.productId,quantity:r._sum.quantitySigned??zero}));
 }
 async post(token:string,input:{reference:string;productId:string;warehouseId:string;lineId?:string;direction:'IN'|'OUT';quantity:string;unitCost?:string}) {
 const user=await this.authorize(token,'write');
 if(!input.reference?.trim()||input.reference.length>100||!['IN','OUT'].includes(input.direction)) throw new BadRequestException('Invalid movement');
 const quantity=positive(input.quantity,4);
 return this.db.$transaction(async tx=>{
 const product=await tx.product.findUnique({where:{id:input.productId}});
 if(!product) throw new BadRequestException('Unknown product');
 const warehouse=await tx.warehouse.findUnique({where:{id:input.warehouseId}});
 if(!warehouse) throw new BadRequestException('Unknown warehouse');
 if(input.lineId) {
 const line=await tx.orderLine.findUnique({where:{id:input.lineId},include:{order:true,movements:true}});
 if(!line||line.productId!==input.productId||line.order.status==='CANCELLED'||line.order.status==='COMPLETED'||(line.order.direction==='IMPORT')!==(input.direction==='IN')) throw new BadRequestException('Invalid order line');
 const moved=line.movements.reduce((s,m)=>s.plus(m.quantitySigned.abs()),zero);
 if(moved.plus(quantity).gt(line.quantity)) throw new BadRequestException('Movement exceeds order quantity');
 } else if(user.role!=='ADMIN') throw new ForbiddenException('Unlinked adjustments require administrator');
 const rows=await tx.stockMovement.findMany({where:{productId:input.productId,warehouseId:input.warehouseId},select:{quantitySigned:true,unitCost:true}});
 const balance=rows.reduce((s,m)=>s.plus(m.quantitySigned),zero);
 const value=rows.reduce((s,m)=>s.plus(m.quantitySigned.mul(m.unitCost)),zero);
 if(input.direction==='OUT'&&quantity.gt(balance)) throw new BadRequestException('Insufficient stock');
 const unitCost=input.direction==='IN'?positive(input.unitCost??'',4):value.div(balance).toDecimalPlaces(4);
 if(!unitCost.isFinite()||unitCost.lt(0)) throw new BadRequestException('Invalid inventory valuation');
 const movement=await tx.stockMovement.create({data:{reference:input.reference.trim(),productId:input.productId,warehouseId:input.warehouseId,lineId:input.lineId,date:new Date(),quantitySigned:input.direction==='IN'?quantity:quantity.neg(),unitCost}});
 await tx.audit.create({data:{userId:user.id,action:'POST_STOCK',entity:'StockMovement',entityId:movement.id}});
 return movement;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
}
