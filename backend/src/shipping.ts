import {PrismaClient,Prisma} from '@prisma/client';
import {BadRequestException,ConflictException,ForbiddenException,NotFoundException,UnauthorizedException} from '@nestjs/common';
import {readSession} from './auth';
import {rolesFor, allowed } from './access';
function optional(v:unknown,max=500){if(v==null||v==='')return null;if(typeof v!=='string'||!v.trim()||v.length>max)throw new BadRequestException('Invalid text');return v.trim();}
function date(v:unknown){const s=optional(v,40);if(!s)return null;const d=new Date(s);if(!Number.isFinite(d.getTime()))throw new BadRequestException('Invalid date');return d;}
export class ShippingService{
 constructor(private db:PrismaClient){}
 private async auth(token:string,write=false){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();if(!rolesFor(u).some(role=>role!=='SALES'&&allowed(role,'trade',write?'write':'read')))throw new ForbiddenException();return u;}
 async list(token:string,orderId:string){await this.auth(token);const order=await this.db.tradeOrder.findUnique({where:{id:orderId},include:{shipments:true,documents:{include:{attachment:{select:{name:true,mime:true,updatedAt:true}}}}}});if(!order||['DOMESTIC','DOMESTIC_PURCHASE'].includes(order.direction))throw new BadRequestException('Invalid order');return {shipments:order.shipments,documents:order.documents};}
 async attachment(token:string,orderId:string,id:string){await this.auth(token);const a=await this.db.documentAttachment.findFirst({where:{documentId:id,document:{orderId}}});if(!a)throw new BadRequestException('Attachment not found');return {name:a.name,mime:a.mime,base64:Buffer.from(a.data).toString('base64')};}
 async upload(token:string,orderId:string,id:string,b:Record<string,unknown>){const u=await this.auth(token,true);const name=optional(b.name,200),mime=optional(b.mime,100);if(!name||!mime||typeof b.base64!=='string'||b.base64.length>2796204||! /^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))throw new BadRequestException('Invalid file');const data=Buffer.from(b.base64,'base64');const valid=(mime==='application/pdf'&&data.subarray(0,5).toString()==='%PDF-')||(mime==='image/png'&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a')||(mime==='image/jpeg'&&data.subarray(0,3).toString('hex')==='ffd8ff')||(mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'&&data.subarray(0,4).toString('hex')==='504b0304');if(!valid||data.length>2097152)throw new BadRequestException('Unsupported file or exceeds 2 MB');return this.db.$transaction(async tx=>{if(!await tx.document.findFirst({where:{id,orderId,order:{status:{not:'CANCELLED'}}}}))throw new BadRequestException('Invalid document');await tx.documentAttachment.upsert({where:{documentId:id},create:{documentId:id,name,mime,data},update:{name,mime,data}});await tx.audit.create({data:{userId:u.id,action:'UPLOAD_ATTACHMENT',entity:'Document',entityId:id}});return {ok:true};});}
 async remove(token:string,orderId:string,kind:string,id:string){
  const user=await this.auth(token,true);
  if(kind!=='shipments'&&kind!=='documents') throw new BadRequestException('Loại hồ sơ không hợp lệ.');
  return this.db.$transaction(async tx=>{
   const order=await tx.tradeOrder.findUnique({where:{id:orderId},select:{direction:true,status:true}});
   if(!order||['DOMESTIC','DOMESTIC_PURCHASE'].includes(order.direction)) throw new NotFoundException('Không tìm thấy đơn nhập khẩu hoặc xuất khẩu.');
   if(!['DRAFT','TRANSIT'].includes(order.status)) throw new ConflictException('Chỉ được xóa hồ sơ của đơn nháp hoặc đang vận chuyển.');
   const where={id,orderId};
   const removed=kind==='shipments'?await tx.shipment.deleteMany({where}):await tx.document.deleteMany({where});
   if(!removed.count) throw new NotFoundException('Không tìm thấy hồ sơ trên đơn này.');
   await tx.audit.create({data:{userId:user.id,action:'DELETE',entity:kind,entityId:id}});
   return {id};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async save(token:string,orderId:string,kind:string,input:Record<string,unknown>,id?:string){const u=await this.auth(token,true);return this.db.$transaction(async tx=>{
 const order=await tx.tradeOrder.findUnique({where:{id:orderId}});if(!order||['DOMESTIC','DOMESTIC_PURCHASE'].includes(order.direction)||order.status==='CANCELLED')throw new BadRequestException('Invalid order');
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
