const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {CashService}=require('../dist/cash.js');
const {PeriodService,monthOf}=require('../dist/period.js');
const {issueSession}=require('../dist/auth.js');
test('concurrent withdrawals cannot overdraw and finance access is restricted',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
 const admin=await db.user.create({data:{email:'concurrent-ci@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
 const sales=await db.user.create({data:{email:'concurrent-sales@example.invalid',passwordHash:'test-only',role:'SALES'}});
 const director=await db.user.create({data:{email:'concurrent-director@example.invalid',passwordHash:'test-only',role:'DIRECTOR'}});
 const token=issueSession(admin.id),cash=new CashService(db),period=new PeriodService(db);
 const a=await cash.create(token,{code:'CI-RACE-BANK',name:'Race bank',kind:'BANK',opening:'100'});
 const post=(reference,t=token)=>cash.post(t,{accountId:a.id,reference,kind:'OUT',amount:'80',description:'CI concurrency'});
 const results=await Promise.allSettled([post('CI-RACE-1'),post('CI-RACE-2')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await cash.accounts(token)).find(x=>x.id===a.id).balance.toString(),'20');
 assert.equal(await db.cashEntry.count({where:{accountId:a.id}}),1);
 await assert.rejects(cash.accounts(issueSession(sales.id)),e=>e.getStatus()===403);
 await assert.rejects(post('CI-RACE-D',issueSession(director.id)),e=>e.getStatus()===403);
 await assert.rejects(cash.accounts('invalid'),e=>e.getStatus()===401);
 await db.user.update({where:{id:director.id},data:{active:false}});
 await assert.rejects(cash.accounts(issueSession(director.id)),e=>e.getStatus()===401);
 const month=monthOf(new Date());
 await period.set(token,month,{locked:true,reason:'CI lock'});
 try{await assert.rejects(cash.post(token,{accountId:a.id,reference:'CI-RACE-LOCK',kind:'IN',amount:'1',description:'CI lock'}),/Kỳ kế toán đã khóa/);}
 finally{await period.set(token,month,{locked:false,reason:'CI unlock'});}
 assert.equal(await db.cashEntry.count({where:{accountId:a.id}}),1);
 }finally{await db.$disconnect()}
});
