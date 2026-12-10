import {hasRole} from './access';
import {Prisma,PrismaClient} from '@prisma/client';
import {BadRequestException,ForbiddenException,UnauthorizedException,ConflictException} from '@nestjs/common';
import {readSession} from './auth';
export function monthOf(d:Date){return new Date(d.getTime()+7*3600000).toISOString().slice(0,7);}
export async function periodGuard(tx:Prisma.TransactionClient,month:string){await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(5842026)`;await tx.setting.upsert({where:{key:'period-write-fence'},create:{key:'period-write-fence',value:false},update:{value:false}});const s=await tx.setting.findUnique({where:{key:'period:'+month}});if(s?.value===true)throw new ConflictException('Kỳ kế toán đã khóa: '+month);}
export class PeriodService{
 constructor(private db:PrismaClient){}
 async user(token:string){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();if(!hasRole(u,'ADMIN','DIRECTOR','ACCOUNTANT'))throw new ForbiddenException();return u;}
 async list(token:string){await this.user(token);return this.db.setting.findMany({where:{key:{startsWith:'period:'},value:{equals:true}},select:{key:true},orderBy:{key:'desc'}});}
 async set(token:string,month:string,b:Record<string,unknown>){const u=await this.user(token);if(!hasRole(u,'ADMIN'))throw new ForbiddenException();if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)||month>monthOf(new Date())||typeof b.locked!=='boolean'||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500)throw new BadRequestException('Invalid period or reason');const locked=b.locked,reason=b.reason;return this.db.$transaction(async tx=>{await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(5842026)`;await tx.setting.upsert({where:{key:'period-write-fence'},create:{key:'period-write-fence',value:false},update:{value:false}});await tx.setting.upsert({where:{key:'period:'+month},create:{key:'period:'+month,value:locked},update:{value:locked}});await tx.audit.create({data:{userId:u.id,action:locked?'LOCK_PERIOD':'UNLOCK_PERIOD',entity:'AccountingPeriod',entityId:month}});await tx.setting.upsert({where:{key:'period-reason:'+month},create:{key:'period-reason:'+month,value:reason},update:{value:reason}});return {month,locked};});}
}
