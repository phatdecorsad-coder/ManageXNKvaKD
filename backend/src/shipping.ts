import {PrismaClient,Prisma} from '@prisma/client';
import {BadRequestException,ForbiddenException,UnauthorizedException} from '@nestjs/common';
import {readSession} from './auth';
import {allowed} from './access';
function optional(v:unknown,max=500){if(v==null||v==='')return null;if(typeof v!=='string'||!v.trim()||v.length>max)throw new BadRequestException('Invalid text');return v.trim();}
function date(v:unknown){const s=optional(v,40);if(!s)return null;const d=new Date(s);if(!Number.isFinite(d.getTime()))throw new BadRequestException('Invalid date');return d;}
export class ShippingService{
 constructor(private db:PrismaClient){}
 private async auth(token:string,write=false){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();if(u.role==='SALES'||!allowed(u.role,'trade',write?'write':'read'))throw new ForbiddenException();return u;}
 async list(token:string,orderId:string){await this.auth(token);const order=await this.db.tradeOrder.findUnique({where:{id:orderId},include:{shipments:true,documents:true}});if(!order||order.direction==='DOMESTIC')throw new BadRequestException('Invalid order');return {shipments:order.shipments,documents:order.documents};}
 async save(token:string,orderId:string,kind:string,input:Record<string,unknown>,id?:string){const u=await this.auth(token,true);return this.db.$transaction(async tx=>{
 const order=await tx.tradeOrder.findUnique({where:{id:orderId}});if(!order||order.direction==='DOMESTIC'||order.status==='CANCELLED')throw new BadRequestException('Invalid order');
 let result:{id:string};
 if(kind==='shipments'){
 const data={forwarder:optional(input.forwarder),container:optional(input.container),billOfLading:optional(input.billOfLading),departure:date(input.departure),eta:date(input.eta),arrivedAt:date(input.arrivedAt)};
 if(data.departure&&((data.eta&&data.eta<data.departure)||(data.arrivedAt&&data.arrivedAt<data.departure)))throw new BadRequestException('Invalid shipment dates');
 if(id&&!await tx.shipment.findFirst({where:{id,orderId}}))throw new BadRequestException('Invalid shipment');
 result=id?await tx.shipment.update({where:{id},data}):await tx.shipment.create({data:{orderId,...data}});
 }else if(kind==='documents'){
 const type=optional(input.type,100),storageKey=optional(input.storageKey,2000);
 if(!type||!storageKey)throw new BadRequestException('Document type and reference required');
 const data={type,storageKey,dueAt:date(input.dueAt)};
 if(id&&!await tx.document.findFirst({where:{id,orderId}}))throw new BadRequestException('Invalid document');
 result=id?await tx.document.update({where:{id},data}):await tx.document.create({data:{orderId,...data}});
 }else throw new BadRequestException('Invalid kind');
 await tx.audit.create({data:{userId:u.id,action:id?'UPDATE':'CREATE',entity:kind,entityId:result.id}});return result;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
}
