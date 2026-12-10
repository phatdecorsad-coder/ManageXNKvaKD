const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {issueSession}=require('../dist/auth');
const {allowed,rolesFor}=require('../dist/access');
const {SystemService}=require('../dist/system');
const {TradeService}=require('../dist/trade');

test('administrators can assign several roles without combining incompatible order permissions',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try {
  const system=new SystemService(db);
  const trade=new TradeService(db);
  const admin=await db.user.create({data:{email:'roles-admin@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
  const adminToken=issueSession(admin.id);
  assert.deepEqual(rolesFor(admin),['ADMIN']);
  const email='roles-employee@example.invalid';
  const password='test-only-account-password';
  const employee=await system.create(adminToken,{email,password,roles:['SALES','ACCOUNTANT']});
  const employeeToken=issueSession(employee.id);
  assert.deepEqual(rolesFor(employee),['SALES','ACCOUNTANT']);
  assert.equal(allowed(employee,'finance','write'),true);
  assert.equal(allowed(employee,'warehouse','write'),false);
  await assert.rejects(system.update(employeeToken,admin.id,{roles:['SALES'],active:true}),{status:403});
  await assert.rejects(system.update(adminToken,employee.id,{roles:[],active:true}),{status:400});
  await assert.rejects(system.update(adminToken,employee.id,{roles:['SALES','SALES'],active:true}),{status:400});
  await assert.rejects(system.update(adminToken,employee.id,{roles:['UNKNOWN'],active:true}),{status:400});

  const partner=await db.partner.create({data:{code:'ROLES-PARTNER',name:'Test partner',supplier:true,customer:true}});
  const product=await db.product.create({data:{sku:'ROLES-PRODUCT',name:'Test product'}});
  const draft=(token,direction)=>trade.createDraft(token,{
   code:'ROLES-'+direction,direction,partnerId:partner.id,currency:'VND',exchangeRate:'1',
   lines:[{productId:product.id,quantity:'1',unitPrice:'100'}],
  });
  await draft(employeeToken,'DOMESTIC');
  await assert.rejects(draft(employeeToken,'IMPORT'),{status:403});

  const changed=await system.update(adminToken,employee.id,{roles:['SALES','TRADE'],active:true});
  assert.equal(allowed(changed,'finance','write'),false);
  const latest=await db.user.findUniqueOrThrow({where:{id:employee.id}});
  assert.equal(latest.sessionVersion,1);
  await draft(issueSession(employee.id,latest.sessionVersion),'IMPORT');
  const locked=await system.update(adminToken,employee.id,{active:false});
  assert.deepEqual(rolesFor(locked),['SALES','TRADE']);
  assert.equal(locked.active,false);
 } finally {
  await db.$disconnect();
 }
});
