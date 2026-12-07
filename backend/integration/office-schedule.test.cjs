const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OfficeService}=require('../dist/office');
const {issueSession,hashPassword}=require('../dist/auth');
test('office schedule capacity and closure on isolated CI database',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient(),office=new OfficeService(db);
 try{
 const passwordHash=hashPassword('CI-schedule-password');
 const admin=await db.user.create({data:{email:'schedule-admin@example.invalid',passwordHash,role:'ADMIN'}});
 const a=issueSession(admin.id);
 const dept=await office.saveDepartment(a,{code:'CI-SCHEDULE',name:'CI Schedule',active:true});
 const workers=[];
 for(let i=0;i<2;i++){
 const u=await db.user.create({data:{email:'schedule-worker-'+i+'@example.invalid',passwordHash,role:'SALES'}});
 const m=await office.saveMember(a,{departmentId:dept.id,userId:u.id,employeeCode:'00'+i,employeeName:'Worker '+i,approved:true,manager:false,hourlyRate:'32000'});
 workers.push({token:issueSession(u.id),id:m.id});
 }
 const loc=await office.saveLocation(a,{departmentId:dept.id,code:'CI-LOC',name:'CI location',address:'CI test address',active:true});
 const day=new Date(Date.now()+3*86400000+25200000).toISOString().slice(0,10);
 const shift=(w,start='08:00',end='12:00')=>({membershipId:w.id,locationId:loc.id,startsAt:day+'T'+start+':00+07:00',endsAt:day+'T'+end+':00+07:00',breakMinutes:0});
 await assert.rejects(office.registerShift(workers[0].token,shift(workers[0])));
 await office.saveQuota(a,{locationId:loc.id,day,capacity:0});
 await assert.rejects(office.registerShift(workers[0].token,shift(workers[0])));
 await office.saveQuota(a,{locationId:loc.id,day,capacity:1});
 const results=await Promise.allSettled(workers.map(w=>office.registerShift(w.token,shift(w))));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const index=results.findIndex(r=>r.status==='fulfilled'),winner=workers[index],loser=workers[1-index];
 assert.equal((await office.quota(a,loc.id,day)).registered,1);
 await assert.rejects(office.registerShift(loser.token,shift(loser)));
 await assert.rejects(office.registerShift(winner.token,shift(winner,'11:00','13:00')));
 const adjacent=await office.registerShift(winner.token,shift(winner,'12:00','16:00'));
 assert.equal((await office.quota(a,loc.id,day)).registered,1);
 await office.closeSchedule(a,{departmentId:dept.id,day,closed:true});
 await assert.rejects(office.cancelShift(winner.token,adjacent.id));
 await assert.rejects(office.registerShift(winner.token,shift(winner,'16:00','18:00')));
 await assert.rejects(office.closeSchedule(winner.token,{departmentId:dept.id,day,closed:false}));
 await office.closeSchedule(a,{departmentId:dept.id,day,closed:false});
 await office.cancelShift(winner.token,adjacent.id);
 assert.equal((await office.quota(a,loc.id,day)).registered,1);
 }finally{await db.$disconnect()}
});
