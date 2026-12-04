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
 const cors=await call('/products','OPTIONS',undefined,undefined,{Origin:origin,'Access-Control-Request-Method':'GET'});
 assert.equal(cors.headers.get('access-control-allow-origin'),origin);
 const other=await call('/products','OPTIONS',undefined,undefined,{Origin:'https://other.example.invalid','Access-Control-Request-Method':'GET'});
 assert.notEqual(other.headers.get('access-control-allow-origin'),'https://other.example.invalid');
 for(let i=0;i<10;i++)assert.equal((await call('/auth/login','POST',{email:'http-missing@example.invalid',password})).status,401);
 assert.equal((await call('/auth/login','POST',{email:'http-missing@example.invalid',password})).status,429);
 }finally{child.kill('SIGTERM');await db.$disconnect();}
});
