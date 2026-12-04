const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {CashService}=require('../dist/cash.js');
const {PeriodService,monthOf}=require('../dist/period.js');
const {issueSession}=require('../dist/auth.js');
test('cash ledger integration on disposable CI database',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
 const u=await db.user.create({data:{email:'cash-ci@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
 const token=issueSession(u.id),cash=new CashService(db),period=new PeriodService(db);
 const a=await cash.create(token,{code:'CI-A',name:'CI cash',kind:'CASH',opening:'1000'});
 const b=await cash.create(token,{code:'CI-B',name:'CI bank',kind:'BANK',opening:'0'});
 const post=(reference,kind,amount,destination)=>cash.post(token,{accountId:a.id,reference,kind,amount,destination,description:'CI test'});
 await post('CI-T','TRANSFER','300',b.id);
 await post('CI-R','IN','100');
 await assert.rejects(post('CI-R','IN','100'));
 await assert.rejects(post('CI-X','OUT','9999'));
 await assert.rejects(post('CI-BAD','TRANSFER','50','nonexistent'));
 assert.equal(await db.cashEntry.count(),3);
 const accounts=await cash.accounts(token);
 assert.equal(accounts.find(x=>x.id===a.id).balance.toString(),'800');
 assert.equal(accounts.find(x=>x.id===b.id).balance.toString(),'300');
 const month=monthOf(new Date());
 const summary=await cash.summary(token,Number(month.slice(0,4)));
 const row=summary.months.find(x=>x.month===month);
 assert.equal(row.inflow.toString(),'100');assert.equal(row.outflow.toString(),'0');assert.equal(row.transferNet.toString(),'0');assert.equal(row.end.toString(),'1100');
 const entry=await db.cashEntry.findUniqueOrThrow({where:{reference:'CI-T:IN'}});
 const date=new Date(entry.date.getTime()+25200000).toISOString().slice(0,10);
 const rec=await cash.reconcile(token,b.id,{month,rows:[{reference:'BANK-1',date,amount:'300'}]});
 assert.equal(rec.results[0].status,'CANDIDATE');assert.equal(rec.difference.toString(),'0');
 await period.set(token,month,{locked:true,reason:'CI test'});
 await assert.rejects(post('CI-LOCK','IN','10'),/Kỳ kế toán đã khóa/);
 assert.equal(await db.cashEntry.count(),3);
 await period.set(token,month,{locked:false,reason:'CI test'});
 }finally{await db.$disconnect()}
});
