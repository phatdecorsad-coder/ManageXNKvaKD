const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {PrismaClient}=require('@prisma/client');
const {hashPassword}=require('../dist/auth.js');
const {createHmac}=require('node:crypto');
test('HTTP security smoke test on isolated CI database',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 const origin='https://erp.example.invalid',base='http://127.0.0.1:31991/api';
 const child=spawn(process.execPath,['dist/main.js'],{env:{...process.env,PORT:'31991',CORS_ORIGIN:origin},stdio:'ignore'});
 const call=(path,method='GET',body,token,headers={})=>fetch(base+path,{method,headers:{...headers,...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
 try{
 let ready=false;for(let i=0;i<60;i++){try{if((await call('/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,'API did not start');
 const password='CI-test-password-123';
 const u=await db.user.create({data:{email:'http-ci@example.invalid',passwordHash:hashPassword(password),role:'SALES'}});
 assert.equal((await call('/products')).status,401);
 assert.equal((await call('/auth/login','POST',{email:1,password})).status,400);
 const login=await call('/auth/login','POST',{email:u.email,password});assert.equal(login.status,201);
 const {token,role}=await login.json();assert.equal(role,'SALES');
 assert.equal((await call('/products','GET',undefined,token)).status,200);
 assert.equal((await call('/users','GET',undefined,token)).status,403);
 assert.equal((await call('/products','POST',{sku:'CI-HTTP',name:'Forbidden'},token)).status,403);
 const expired=Buffer.from(JSON.stringify({sub:u.id,ver:0,exp:1})).toString('base64url');
 const signature=createHmac('sha256',process.env.JWT_SECRET).update(expired).digest('base64url');
 assert.equal((await call('/products','GET',undefined,expired+'.'+signature)).status,401);
 await db.user.update({where:{id:u.id},data:{sessionVersion:{increment:1}}});
 assert.equal((await call('/products','GET',undefined,token)).status,401);
 const admin=await db.user.create({data:{email:'office-admin-ci@example.invalid',passwordHash:hashPassword(password),role:'ADMIN'}});
 const adminToken=(await (await call('/auth/login','POST',{email:admin.email,password})).json()).token;
 const multiEmail='multi-roles-ci@example.invalid';
 const createMulti=await call('/users','POST',{email:multiEmail,password,roles:['SALES','WAREHOUSE']},adminToken);
 assert.equal(createMulti.status,201);
 const multi=await createMulti.json();
 assert.deepEqual(multi.roles,['WAREHOUSE','SALES']);
 const path='/users/'+multi.id;
 const signIn=async()=>(await call('/auth/login','POST',{email:multiEmail,password})).json();
 const account=await signIn();
 assert.deepEqual(account.roles,multi.roles);
 assert.equal((await call('/orders?direction=DOMESTIC','GET',undefined,account.token)).status,200);
 assert.equal((await call('/warehouse-orders?direction=DOMESTIC','GET',undefined,account.token)).status,200);
 assert.equal((await call('/users','GET',undefined,account.token)).status,403);
 assert.equal((await call('/periods','GET',undefined,account.token)).status,403);
 assert.equal((await call(path,'PUT',{roles:['ADMIN']},account.token)).status,403);
 assert.equal((await call('/users/'+admin.id,'PUT',{roles:['SALES']},adminToken)).status,403);
 for(const invalid of [[],['SALES','SALES'],['ADMIN','UNKNOWN'],['DIRECTOR',null],'ADMIN']){
  assert.equal((await call(path,'PUT',{roles:invalid},adminToken)).status,400);
 }
 assert.equal((await call(path,'PUT',{roles:['TRADE'],role:'ADMIN'},adminToken)).status,400);
 const locked=await call(path,'PUT',{active:false},adminToken);
 assert.deepEqual((await locked.json()).roles,multi.roles);
 assert.equal((await call('/products','GET',undefined,account.token)).status,401);
 const unlocked=await call(path,'PUT',{active:true},adminToken);
 assert.deepEqual((await unlocked.json()).roles,multi.roles);
 const afterUnlock=await signIn();
 assert.equal((await call(path,'PUT',{roles:['SALES','ACCOUNTANT'],expectedRoles:multi.roles},adminToken)).status,200);
 assert.equal((await call('/products','GET',undefined,afterUnlock.token)).status,401);
 assert.equal((await call(path,'PUT',{roles:['TRADE'],expectedRoles:multi.roles},adminToken)).status,400);
 const combined=await signIn();
 assert.deepEqual(combined.roles,['ACCOUNTANT','SALES']);
 assert.equal((await call('/orders?direction=IMPORT','GET',undefined,combined.token)).status,200);
 assert.equal((await call('/orders','POST',{direction:'IMPORT'},combined.token)).status,403);
 assert.equal((await call('/periods','GET',undefined,combined.token)).status,200);
 assert.equal((await call('/periods/2026-01','PUT',{locked:true,reason:'test'},combined.token)).status,403);
 assert.equal((await call(path,'PUT',{roles:['SALES']},adminToken)).status,200);
 const onlySales=await signIn();
 assert.equal((await call('/periods','GET',undefined,onlySales.token)).status,403);
 assert.equal((await call('/warehouse-orders?direction=DOMESTIC','GET',undefined,onlySales.token)).status,403);
 assert.equal((await call('/orders?direction=DOMESTIC','GET',undefined,onlySales.token)).status,200);
 const email='office-registration-ci@example.invalid';
 assert.equal((await call('/auth/register','POST',{email,password,role:'ADMIN'})).status,201);
 const employee=await db.user.findUniqueOrThrow({where:{email}});
 assert.equal(employee.active,false);assert.equal(employee.role,'SALES');
 assert.equal((await call('/auth/login','POST',{email,password})).status,401);
 assert.equal((await call('/users/'+employee.id,'PUT',{roles:['ADMIN','SALES'],active:true},adminToken)).status,403);
 assert.equal((await call('/users/'+employee.id,'PUT',{role:'SALES',active:true},adminToken)).status,200);
 const employeeToken=(await (await call('/auth/login','POST',{email,password})).json()).token;
 await db.product.create({data:{sku:'CI-ORDER-PRICE',name:'Price fixture',purchasePrice:100000,salePrice:150000}});
 const catalogPath='/products?search=CI-ORDER-PRICE&orderDirection=';
 assert.equal((await call(catalogPath+'IMPORT','GET',undefined,employeeToken)).status,403);
 const tradeUser=await db.user.create({data:{email:'trade-price-ci@example.invalid',passwordHash:hashPassword(password),role:'TRADE'}});
 const tradeToken=(await (await call('/auth/login','POST',{email:tradeUser.email,password})).json()).token;
 const [imports,exports]=await Promise.all(['IMPORT','EXPORT'].map(async direction=>
  (await (await call(catalogPath+direction,'GET',undefined,tradeToken)).json()).items[0]));
 assert.equal(imports.orderPriceVnd,'100000');
 assert.equal(exports.orderPriceVnd,'150000');
 assert.equal(exports.purchasePrice,undefined);
 const priced=await db.product.findUniqueOrThrow({where:{sku:'CI-ORDER-PRICE'}});
 const refresh='/products/'+priced.id+'/order-price?direction=IMPORT';
 assert.equal((await call(refresh,'GET',undefined,employeeToken)).status,403);
 assert.deepEqual(await (await call(refresh,'GET',undefined,tradeToken)).json(),{orderPriceVnd:'100000'});

 // A sales account can use sale prices only. Granting a second role adds its own order scope.
 const pricePath=direction=>'/products/'+priced.id+'/order-price?direction='+direction;
 const getPrice=async (path,auth)=>{
  const result=await call(path,'GET',undefined,auth);
  assert.equal(result.status,200);
  return result.json();
 };
 for(const [direction,expected] of [['DOMESTIC','150000'],['DOMESTIC_PURCHASE','100000'],['IMPORT','100000'],['EXPORT','150000']]){
  const principal=direction==='DOMESTIC'?employeeToken:tradeToken;
  for(const auth of [principal,adminToken]){
   const product=(await getPrice(catalogPath+direction,auth)).items[0];
   assert.equal(product.orderPriceVnd,expected);
   assert.deepEqual(await getPrice(pricePath(direction),auth),{orderPriceVnd:expected});
   if(auth===employeeToken){assert.equal(product.purchasePrice,undefined);assert.equal(product.margin,undefined);}
  }
  for(const path of [pricePath(direction),catalogPath+direction]){
   assert.equal((await call(path,'GET',undefined,direction==='DOMESTIC'?tradeToken:employeeToken)).status,403);
  }
 }
 for(const path of [pricePath('OTHER'),catalogPath+'OTHER'])assert.equal((await call(path,'GET',undefined,adminToken)).status,400);
 const buyer=await db.partner.create({data:{code:'CI-PRICE-BUYER',name:'Price test',customer:true,supplier:false}});
 const draft=await call('/orders','POST',{code:'CI-PRICE-OVERRIDE',direction:'DOMESTIC',partnerId:buyer.id,currency:'VND',exchangeRate:'1',
  lines:[{productId:priced.id,quantity:'2',unitPrice:'125000'}]},employeeToken);
 assert.equal(draft.status,201);
 const saved=await draft.json();
 assert.equal(saved.lines[0].unitPrice,'125000');
 assert.equal(saved.totals.merchandiseTotal,'250000');
 assert.deepEqual(await getPrice(pricePath('DOMESTIC'),employeeToken),{orderPriceVnd:'150000'});
 const watermark='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
 assert.equal((await call('/settings/sidebar-watermark')).status,401);
 assert.deepEqual(await (await call('/settings/sidebar-watermark','GET',undefined,employeeToken)).json(),{image:''});
 assert.equal((await call('/settings/sidebar-watermark','PUT',{image:watermark},employeeToken)).status,403);
 assert.equal((await call('/settings/sidebar-watermark','PUT',{image:'data:image/png;base64,AAAA'},adminToken)).status,400);
 assert.equal((await call('/settings/sidebar-watermark','PUT',{image:watermark},adminToken)).status,200);
 assert.deepEqual(await (await call('/settings/sidebar-watermark','GET',undefined,employeeToken)).json(),{image:watermark});
 assert.equal((await call('/settings/sidebar-watermark','PUT',{image:''},adminToken)).status,200);
 assert.deepEqual(await (await call('/settings/sidebar-watermark','GET',undefined,employeeToken)).json(),{image:''});
 assert.equal((await call('/account-requests','GET',undefined,employeeToken)).status,403);
 assert.equal((await call('/auth/forgot-password','POST',{email})).status,201);
 const requests=await (await call('/account-requests','GET',undefined,adminToken)).json();
 assert.ok(requests.some(r=>r.user.id===employee.id&&r.kind==='RESET'));
 const temporary='CI-temporary-password-123';
 assert.equal((await call('/users/'+employee.id+'/reset-password','POST',{password:temporary},adminToken)).status,201);
 assert.equal((await call('/products','GET',undefined,employeeToken)).status,401);
 const temporarySession=await (await call('/auth/login','POST',{email,password:temporary})).json();
 assert.equal(temporarySession.mustChangePassword,true);
 assert.equal((await call('/products','GET',undefined,temporarySession.token)).status,403);
 assert.equal((await call('/auth/password','POST',{current:temporary,password},temporarySession.token)).status,201);
 const restored=await (await call('/auth/login','POST',{email,password})).json();
 assert.equal(restored.mustChangePassword,false);
 assert.equal((await call('/products','GET',undefined,restored.token)).status,200);
 assert.equal((await call('/users/'+employee.id+'/module-restrictions','PUT',{payroll:false},adminToken)).status,200);
 const restricted=await (await call('/auth/login','POST',{email,password})).json();
 assert.equal((await call('/office/departments/nonexistent/payroll?month=2026-11','GET',undefined,restricted.token)).status,403);
 assert.equal((await call('/office/module-restrictions','GET',undefined,restricted.token)).status,200);
 const deptA=await db.officeDepartment.create({data:{code:'CI-OFF-A',name:'CI A'}});
 const deptB=await db.officeDepartment.create({data:{code:'CI-OFF-B',name:'CI B'}});
 await db.officeMembership.create({data:{departmentId:deptA.id,userId:employee.id,employeeCode:'001',employeeName:'CI Employee',approved:true,hourlyRate:32000}});
 await db.officeMembership.create({data:{departmentId:deptA.id,userId:u.id,employeeCode:'002',employeeName:'CI Peer',approved:true,hourlyRate:40000}});
 await db.officeMembership.create({data:{departmentId:deptB.id,userId:u.id,employeeCode:'003',employeeName:'CI Peer B',approved:true,hourlyRate:40000}});
 const ownMembers=await call('/office/departments/'+deptA.id+'/members','GET',undefined,restricted.token);
 assert.equal(ownMembers.status,200);
 const ownRows=await ownMembers.json();assert.equal(ownRows.length,1);assert.equal(ownRows[0].userId,employee.id);assert.equal(Object.hasOwn(ownRows[0],'hourlyRate'),false);
 assert.equal((await call('/office/departments/'+deptB.id+'/members','GET',undefined,restricted.token)).status,403);
 const adminRows=await (await call('/office/departments/'+deptA.id+'/members','GET',undefined,adminToken)).json();assert.equal(adminRows.length,2);assert.ok(adminRows.every(r=>Object.hasOwn(r,'hourlyRate')));
 const cors=await call('/products','OPTIONS',undefined,undefined,{Origin:origin,'Access-Control-Request-Method':'GET'});
 assert.equal(cors.headers.get('access-control-allow-origin'),origin);
 const other=await call('/products','OPTIONS',undefined,undefined,{Origin:'https://other.example.invalid','Access-Control-Request-Method':'GET'});
 assert.notEqual(other.headers.get('access-control-allow-origin'),'https://other.example.invalid');
 for(let i=0;i<10;i++)assert.equal((await call('/auth/login','POST',{email:'http-missing@example.invalid',password})).status,401);
 assert.equal((await call('/auth/login','POST',{email:'http-missing@example.invalid',password})).status,429);
 }finally{child.kill('SIGTERM');await db.$disconnect();}
});
