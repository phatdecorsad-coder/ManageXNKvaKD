import {enqueueOfficeEmail} from './office-email';
import { PrismaClient, Prisma } from '@prisma/client';
export async function officeMaintenance(db:PrismaClient,now=new Date()){
 const local=new Date(+now+7*3600000),day=local.toISOString().slice(0,10),hour=local.getUTCHours();
 return db.$transaction(async tx=>{
 await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(5842045)) AS lock_row`;
 const run=async(kind:string,fn:()=>Promise<number>)=>{
 const key='office-maintenance:'+day+':'+kind;
 if(await tx.setting.findUnique({where:{key}}))return;
 const count=await fn();
 await tx.setting.create({data:{key,value:{count,completedAt:now.toISOString()}}});
 };
 await run('purge',async()=> (await tx.officeEvidence.updateMany({where:{expiresAt:{lte:now},data:{not:null}},data:{data:null}})).count);
 if(hour>=5)await run('schedule',async()=>{
 const start=new Date(day+'T00:00:00+07:00'),end=new Date(+start+86400000);
 const shifts=await tx.officeShift.findMany({where:{startsAt:{gte:now,lt:end},membership:{approved:true,user:{active:true},department:{active:true}}},include:{membership:true}});
 const data=shifts.map(s=>({userId:s.membership.userId,kind:'SHIFT_REMINDER',title:'Bạn có lịch làm việc hôm nay',entityId:s.id}));
 await enqueueOfficeEmail(tx,day,'schedule',data,now);
 return (await tx.officeNotification.createMany({data})).count;
 });
 if(hour>=23)await run('attendance',async()=>{
 const rows=await tx.officeAttendance.findMany({where:{OR:[{actualOut:null},{status:'PENDING'}],membership:{approved:true,user:{active:true},department:{active:true}}},include:{membership:true}});
 const data:Prisma.OfficeNotificationCreateManyInput[]=[];
 for(const a of rows){
 if(!a.actualOut)data.push({userId:a.membership.userId,kind:'CHECKOUT_REMINDER',title:'Bạn còn bản ghi chấm công chưa kết thúc',entityId:a.id});
 else {const managers=await tx.officeMembership.findMany({where:{departmentId:a.membership.departmentId,manager:true,approved:true,user:{active:true}},select:{userId:true}});for(const m of managers)data.push({userId:m.userId,kind:'APPROVAL_REMINDER',title:'Có chấm công đang chờ phê duyệt',entityId:a.id});}
 }
 await enqueueOfficeEmail(tx,day,'attendance',data,now);
 return (await tx.officeNotification.createMany({data})).count;
 });
 },{timeout:60000});
}
