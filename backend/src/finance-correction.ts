import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { periodGuard, monthOf } from './period';

export async function guardCorrectionPeriods(tx:Prisma.TransactionClient,...dates:Date[]) {
 for(const month of new Set(dates.map(monthOf)))await periodGuard(tx,month);
}

export async function auditCorrection(tx:Prisma.TransactionClient,userId:string,entity:string,entityId:string,before:unknown,editing:boolean) {
 const event=await tx.audit.create({data:{userId,action:editing?'UPDATE_'+entity:'DELETE_'+entity,entity,entityId}});
 await tx.setting.create({data:{key:'finance-correction:'+event.id,value:JSON.parse(JSON.stringify(before)) as Prisma.InputJsonValue}});
}

export function financeConflict(error:unknown):never {
 if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')
  throw new ConflictException('Mã chứng từ hoặc mã tài khoản đã được sử dụng.');
 if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034')
  throw new ConflictException('Dữ liệu vừa thay đổi. Tải lại và thực hiện lại thao tác.');
 throw error;
}
