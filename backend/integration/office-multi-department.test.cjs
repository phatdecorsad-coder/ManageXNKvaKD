const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OfficeService}=require('../dist/office');
const {SystemService}=require('../dist/system');
const {issueSession,hashPassword}=require('../dist/auth');

test('one user has department-specific permissions and consolidated attendance and payroll',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient(),office=new OfficeService(db),system=new SystemService(db);
 const password='CI-multi-department-password',suffix=Date.now().toString(36);
 try{
  const admin=await db.user.create({data:{email:'multi-dept-admin-'+suffix+'@example.invalid',passwordHash:hashPassword(password),role:'ADMIN'}});
  const token=issueSession(admin.id);
  const [first,second,third]=await Promise.all(['A','B','C'].map(code=>office.saveDepartment(token,{code:'MULTI-'+code+'-'+suffix,name:'Multi '+code,active:true})));
  const assignment=(departmentId,manager,hourlyRate='30000')=>({departmentId,manager,hourlyRate,approved:true,employeeCode:'001',employeeName:'Một nhân viên'});
  const invalidEmail='multi-dept-invalid-'+suffix+'@example.invalid';
  await assert.rejects(system.create(token,{email:invalidEmail,password,role:'SALES',memberships:[assignment(first.id,false),assignment('missing',false)]}));
  assert.equal(await db.user.count({where:{email:invalidEmail}}),0);
  const employee=await system.create(token,{email:'multi-dept-worker-'+suffix+'@example.invalid',password,role:'SALES',
   memberships:[assignment(first.id,true),assignment(second.id,false,'45000')]});
  const staff=issueSession(employee.id);
  const [one,two]=await office.accountMemberships(token,employee.id);
  assert.deepEqual([one.manager,two.manager],[true,false]);
  const added=await office.accountMemberships(token,employee.id,{memberships:[assignment(third.id,false)]});
  assert.equal(added.length,1);
  await assert.rejects(office.accountMemberships(token,employee.id,{memberships:[assignment(first.id,false)]}));
  await assert.rejects(office.accountMemberships(staff,employee.id),{status:403});
  assert.equal((await office.departments(staff)).length,3);
  const location={code:'MAIN',name:'Office',address:'CI',active:true};
  await office.saveLocation(staff,{...location,departmentId:first.id});
  await assert.rejects(office.saveLocation(staff,{...location,departmentId:second.id}),{status:403});
  const now=new Date(Date.now()+25200000),month=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,7);
  const input={membershipId:one.id,actualIn:month+'-05T08:00:00+07:00',actualOut:month+'-05T12:00:00+07:00',breakMinutes:0,reason:'CI fixture'};
  const firstRecord=await office.supplementAttendance(token,input);
  await assert.rejects(office.supplementAttendance(token,{...input,membershipId:two.id}),/chồng lấn/);
  const secondRecord=await office.supplementAttendance(token,{...input,membershipId:two.id,
   actualIn:month+'-05T13:00:00+07:00',actualOut:month+'-05T17:00:00+07:00'});
  for(const row of [firstRecord,secondRecord])await office.approveAttendance(token,row.id,{approved:true,reason:'CI approval'});
  await office.finalizePayroll(token,first.id,{month});
  const pay=await office.peopleSummary(staff,month,'payroll');
  assert.equal(pay.totals.minutes,480);
  assert.equal(String(pay.totals.net),'300000');
  assert.deepEqual(pay.rows.map(row=>row.finalized),[true,false,false]);
  assert.equal(pay.people.length,0);
  const attendance=await office.peopleSummary(token,month,'attendance',employee.id);
  assert.equal(attendance.totals.records,2);
  assert.equal(attendance.totals.minutes,480);
  await assert.rejects(office.peopleSummary(staff,month,'payroll',admin.id),{status:403});
 }finally{await db.$disconnect()}
});
