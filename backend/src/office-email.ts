import {PrismaClient,Prisma} from '@prisma/client';
import {createHash} from 'node:crypto';
type Job={to:string;title:string;state:'PENDING'|'SENT'|'FAILED';attempts:number;nextAt:string;createdAt:string;providerId?:string};
export async function enqueueOfficeEmail(tx:Prisma.TransactionClient,day:string,kind:string,rows:{userId:string;title:string;entityId?:string|null}[],now:Date){
 if(process.env.OFFICE_EMAIL_ENABLED!=='true')return;
 const users=await tx.user.findMany({where:{id:{in:[...new Set(rows.map(r=>r.userId))]},active:true},select:{id:true,email:true}});
 const emails=new Map(users.map(u=>[u.id,u.email]));
 for(const r of rows){const to=emails.get(r.userId);if(!to)continue;
 const key='office-email:'+createHash('sha256').update(JSON.stringify([day,kind,r.userId,r.entityId])).digest('hex');
 const value:Job={to,title:r.title,state:'PENDING',attempts:0,nextAt:now.toISOString(),createdAt:now.toISOString()};
 await tx.setting.upsert({where:{key},create:{key,value},update:{}});
 }
}
export async function deliverOfficeEmail(db:PrismaClient){
 if(process.env.OFFICE_EMAIL_ENABLED!=='true')return;
 const apiKey=process.env.RESEND_API_KEY,from=process.env.OFFICE_EMAIL_FROM;
 if(!apiKey||!from)throw new Error('Office email configuration missing');
 const rows=await db.setting.findMany({where:{key:{startsWith:'office-email:'},value:{path:['state'],equals:'PENDING'}},take:20,orderBy:{key:'asc'}});
 for(const row of rows){
 const job=row.value as unknown as Job;
 if(Date.parse(job.nextAt)>Date.now())continue;
 // Provider idempotency expires after 24 hours; do not retry ambiguous older deliveries.
 if(Date.now()-Date.parse(job.createdAt)>=23*3600000){await db.setting.updateMany({where:{key:row.key,value:{equals:row.value as Prisma.InputJsonValue}},data:{value:{...job,state:'FAILED'}}});continue;}
 let value:Job;
 try{
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':row.key},body:JSON.stringify({from,to:[job.to],subject:'PHAT DECORS – '+job.title,text:job.title+'. Vui lòng đăng nhập hệ thống PHAT DECORS để xem chi tiết.'}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error('Provider rejected request');
 const result=await response.json() as {id?:string};if(!result.id)throw new Error('Missing provider id');
 value={...job,state:'SENT',attempts:job.attempts+1,providerId:result.id};
 }catch{const attempts=job.attempts+1;value={...job,attempts,state:attempts>=5?'FAILED':'PENDING',nextAt:new Date(Date.now()+Math.min(60,2**attempts)*60000).toISOString()};}
 await db.setting.updateMany({where:{key:row.key,value:{equals:row.value as Prisma.InputJsonValue}},data:{value}});
 }
}
