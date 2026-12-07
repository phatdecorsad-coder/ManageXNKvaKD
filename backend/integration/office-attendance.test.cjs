const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OfficeService}=require('../dist/office');
const {issueSession,hashPassword}=require('../dist/auth');
test('attendance evidence and edit grants on isolated CI database',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient(),office=new OfficeService(db);
 try{
 const passwordHash=hashPassword('CI-attendance-password');
 const users=await Promise.all(['admin','worker','peer'].map((name,i)=>db.user.create({data:{email:'attendance-'+name+'@example.invalid',passwordHash,role:i===0?'ADMIN':'SALES'}})));
 const [a,e,p]=users.map(u=>issueSession(u.id));
 const dept=await office.saveDepartment(a,{code:'CI-ATT',name:'CI Attendance',active:true});
 const m=await office.saveMember(a,{departmentId:dept.id,userId:users[1].id,employeeCode:'001',employeeName:'Worker',approved:true,manager:false,hourlyRate:'32000'});
 await office.saveMember(a,{departmentId:dept.id,userId:users[2].id,employeeCode:'002',employeeName:'Peer',approved:true,manager:false,hourlyRate:'32000'});
 const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
 const input={membershipId:m.id,reason:'CI outside shift',latitude:10.8,longitude:106.7,accuracy:10,photo};
 await assert.rejects(office.checkIn(e,{...input,latitude:91}));
 await assert.rejects(office.checkIn(e,{...input,photo:'invalid'}));
 await assert.rejects(office.checkIn(e,{...input,reason:''}));
 await assert.rejects(office.checkIn(p,input));
 const row=await office.checkIn(e,input);
 assert.equal(row.status,'OPEN_PENDING');
 await assert.rejects(office.checkIn(e,input));
 const evidence=await db.officeEvidence.findFirstOrThrow({where:{attendanceId:row.id,kind:'IN'}});
 assert.equal((await office.viewEvidence(e,evidence.id)).photo,photo);
 await assert.rejects(office.viewEvidence(p,evidence.id));
 await assert.rejects(office.checkOut(p,row.id,input));
 // Backdate the isolated fixture to avoid waiting for a real shift.
 const start=new Date(Date.now()-3600000);
 await db.officeAttendance.update({where:{id:row.id},data:{actualIn:start}});
 const closed=await office.checkOut(e,row.id,input);
 assert.equal(closed.status,'PENDING');
 await assert.rejects(office.checkOut(e,row.id,input));
 const edit={actualIn:start.toISOString(),actualOut:closed.actualOut.toISOString(),breakMinutes:0,reason:'CI correction'};
 await assert.rejects(office.editAttendance(e,row.id,edit));
 await office.grantAttendanceEdit(a,row.id,{reason:'CI grant'});
 await assert.rejects(office.editAttendance(e,row.id,{...edit,breakMinutes:-1}));
 await office.editAttendance(e,row.id,edit);
 await assert.rejects(office.editAttendance(e,row.id,edit));
 await db.officeEvidence.update({where:{id:evidence.id},data:{expiresAt:new Date(Date.now()-1000)}});
 await assert.rejects(office.viewEvidence(e,evidence.id));
 await assert.rejects(office.purgeEvidence(e));
 await office.purgeEvidence(a);
 const purged=await db.officeEvidence.findUniqueOrThrow({where:{id:evidence.id}});
 assert.equal(purged.data,null);assert.equal(purged.latitude,10.8);
 }finally{await db.$disconnect()}
});
