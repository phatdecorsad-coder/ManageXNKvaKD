const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OfficeService}=require('../dist/office');
const {issueSession,hashPassword}=require('../dist/auth');

test('mixed attendance uses approved actual minutes at both rates',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient(),office=new OfficeService(db);
 try{
  const passwordHash=hashPassword('CI-mixed-attendance-password');
  const [admin,employee,manager]=await Promise.all(['admin','staff','manager'].map((name,index)=>db.user.create({
   data:{email:'mixed-'+name+'@example.invalid',passwordHash,role:index===0?'ADMIN':'SALES'},
  })));
  const a=issueSession(admin.id),e=issueSession(employee.id),m=issueSession(manager.id);
  const department=await office.saveDepartment(a,{code:'CI-MIXED',name:'CI Mixed attendance',active:true});
  const staff=await office.saveMember(a,{departmentId:department.id,userId:employee.id,employeeCode:'001',employeeName:'Staff',approved:true,manager:false,hourlyRate:'30000'});
  await office.saveMember(a,{departmentId:department.id,userId:manager.id,employeeCode:'002',employeeName:'Manager',approved:true,manager:true,hourlyRate:'30000'});
  await office.overtimePolicy(a,department.id,{rate:'50000'});
  const now=new Date(Date.now()+25200000),month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,7);
  const workPlan={regularMinutes:480,overtimeMinutes:120,overtimeRate:''};
  const base={membershipId:staff.id,reason:'CI mixed attendance',actualIn:month+'-12T08:00:00+07:00',actualOut:month+'-12T18:00:00+07:00',breakMinutes:60};
  const saved=await office.supplementAttendance(e,{...base,workPlan});
  assert.equal(saved.status,'PENDING');
  assert.equal(saved.paidMinutes,540);
  assert.deepEqual(saved.workPlan,{...workPlan,overtimeRate:'50000'});
  await assert.rejects(office.approveAttendance(m,saved.id,{approved:true,reason:'CI'}),{status:403});
  await office.approveAttendance(a,saved.id,{approved:true,reason:'CI'});
  const [row]=await office.payrollPreview(a,department.id,month);
  assert.equal(row.minutes,540);
  assert.equal(row.overtimeMinutes,60);
  assert.equal(String(row.overtimePay),'50000');
  assert.equal(String(row.net),'290000');

  const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
  const open=await office.checkIn(e,{membershipId:staff.id,reason:'CI camera',latitude:10.8,longitude:106.7,accuracy:10,photo,breakMinutes:60,
   workPlan:{...workPlan,overtimeRate:'65000'}});
  assert.equal(open.status,'OPEN_PENDING');
  assert.equal(open.workPlan.overtimeRate,'65000');
  const planned=await db.setting.findUnique({where:{key:'office-planned-end:'+open.id}});
  assert.equal(Date.parse(planned.value)-+open.actualIn,11*3600000);
 }finally{await db.$disconnect()}
});
