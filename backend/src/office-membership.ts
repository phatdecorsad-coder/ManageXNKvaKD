import {BadRequestException} from '@nestjs/common';
import {Prisma} from '@prisma/client';

function required(value:unknown,max:number){
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw new BadRequestException('Thông tin nhân viên không hợp lệ.');
 return value.trim();
}
export function membershipFields(body:Record<string,unknown>){
 const departmentId=required(body.departmentId,120),employeeCode=required(body.employeeCode,40),employeeName=required(body.employeeName,120);
 if(typeof body.manager!=='boolean'||typeof body.approved!=='boolean'||typeof body.hourlyRate!=='string'||!/^[0-9]{1,12}([.][0-9]{1,2})?$/.test(body.hourlyRate))
  throw new BadRequestException('Quyền hoặc đơn giá không hợp lệ.');
 return {departmentId,employeeCode,employeeName,manager:body.manager,approved:body.approved,hourlyRate:new Prisma.Decimal(body.hourlyRate)};
}
export async function assignMemberships(tx:Prisma.TransactionClient,actorId:string,userId:string,value:unknown,addOnly:boolean){
 if(!Array.isArray(value)||!value.length||value.length>100)throw new BadRequestException('Chọn từ 1 đến 100 phòng ban.');
 const entries=value.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw new BadRequestException('Phòng ban không hợp lệ.');
  return membershipFields(row as Record<string,unknown>);
 });
 if(new Set(entries.map(row=>row.departmentId)).size!==entries.length)throw new BadRequestException('Phòng ban bị trùng.');
 const rows=[];
 for(const {departmentId,...data} of entries){
  const department=await tx.officeDepartment.findUnique({where:{id:departmentId},select:{active:true}});
  if(!department||addOnly&&!department.active)throw new BadRequestException('Chọn phòng ban đang hoạt động.');
  const where={userId_departmentId:{userId,departmentId}};
  if(addOnly&&await tx.officeMembership.findUnique({where,select:{id:true}}))throw new BadRequestException('Tài khoản đã thuộc phòng ban này.');
  const row=await tx.officeMembership.upsert({where,create:{userId,departmentId,...data},update:data});
  await tx.audit.create({data:{userId:actorId,action:'SAVE',entity:'OfficeMembership',entityId:row.id}});
  rows.push(row);
 }
 return rows;
}
