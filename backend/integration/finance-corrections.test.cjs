const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {issueSession}=require('../dist/auth');
const {AccountingService}=require('../dist/accounting');
const {CashService}=require('../dist/cash');
const {TradeService}=require('../dist/trade');
const {monthOf}=require('../dist/period');

test('admin corrections keep payments, expenses, balances and audit history consistent',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
  const users=await Promise.all(['ADMIN','ACCOUNTANT'].map(role=>db.user.create({data:{
   email:'finance-corrections-'+role+'@example.invalid',passwordHash:'test-only',role,
  }})));
  const [admin,accountant]=users.map(u=>issueSession(u.id));
  const accounting=new AccountingService(db),cash=new CashService(db),trade=new TradeService(db);
  const config={code:'CI-FINANCE-CORRECTIONS',name:'Quỹ kiểm thử',kind:'CASH',opening:'1000'};
  const fund=await cash.create(admin,config);
  const alternate=await cash.create(admin,{...config,code:'CI-FINANCE-ALT'});
  const balance=async id=>(await cash.accounts(admin)).find(row=>row.id===id).balance.toString();
  const date=new Date().toISOString();
  const expenseInput={reference:'CI-CORRECT-EXP',date,category:'Điện nước',description:'Tiền điện',netAmount:'200',paidAmount:'100',accountId:fund.id};
  const expense=await accounting.expense(accountant,expenseInput);
  assert.equal(await balance(fund.id),'900');
  await assert.rejects(accounting.changeExpense(accountant,expense.id,{...expenseInput,paidAmount:'150'}),{status:403});
  await assert.rejects(accounting.changeExpense(accountant,expense.id),{status:403});
  await accounting.changeExpense(admin,expense.id,{...expenseInput,accountId:alternate.id,paidAmount:'150'});
  assert.equal(await balance(fund.id),'1000');
  assert.equal(await balance(alternate.id),'850');
  assert.equal((await db.cashEntry.findFirstOrThrow({where:{source:'EXPENSE',sourceId:expense.id}})).amount.toString(),'-150');
  await assert.rejects(cash.changeAccount(admin,alternate.id),/còn giao dịch/);
  await accounting.changeExpense(admin,expense.id);
  assert.equal(await balance(alternate.id),'1000');
  assert.equal(await db.cashEntry.count({where:{source:'EXPENSE',sourceId:expense.id}}),0);
  const draftExpense=await accounting.expense(accountant,{...expenseInput,reference:'CI-CORRECT-UNPAID',paidAmount:'0'});
  await accounting.changeExpense(admin,draftExpense.id,{...expenseInput,reference:draftExpense.reference,paidAmount:'50'});
  assert.equal(await balance(fund.id),'950');
  await accounting.changeExpense(admin,draftExpense.id,{...expenseInput,reference:draftExpense.reference,paidAmount:'0'});
  assert.equal(await balance(fund.id),'1000');

  const vendor=await trade.savePartner(admin,{code:'CI-FINANCE-CORRECTIONS',name:'Nhà cung cấp',supplier:true,customer:true});
  const product=await db.product.create({data:{sku:'CI-FINANCE-CORRECTIONS',name:'Sản phẩm'}});
  const order=await trade.createDraft(admin,{code:'CI-FINANCE-CORRECTIONS',direction:'IMPORT',partnerId:vendor.id,
   currency:'VND',exchangeRate:'1',lines:[{productId:product.id,quantity:'2',unitPrice:'200'}]});
  await db.tradeOrder.update({where:{id:order.id},data:{status:'COMPLETED',recognizedAt:new Date(date)}});
  const input={reference:'CI-CORRECT-PAYMENT',date,amountVnd:'400',orderId:order.id,accountId:fund.id};
  const payment=await accounting.payment(accountant,input);
  const remaining=async()=>(await accounting.balances(admin,1,'PAYABLE')).find(row=>row.id===order.id).remaining.toString();
  assert.equal(await remaining(),'0');
  assert.equal(await balance(fund.id),'600');
  assert.equal((await accounting.paymentHistory(admin,order.id))[0].accountId,fund.id);
  await assert.rejects(accounting.changePayment(accountant,payment.id,false),{status:403});
  await assert.rejects(accounting.changePayment(admin,payment.id,false,{...input,amountVnd:'401'}),/vượt số/);
  const key='period:'+monthOf(new Date(date));
  await db.setting.upsert({where:{key},create:{key,value:true},update:{value:true}});
  await assert.rejects(accounting.changePayment(admin,payment.id,false),/Kỳ kế toán đã khóa/);
  await db.setting.delete({where:{key}});
  await accounting.changePayment(admin,payment.id,false,{...input,amountVnd:'300'});
  assert.equal(await remaining(),'100');
  assert.equal(await balance(fund.id),'700');
  await accounting.changePayment(admin,payment.id,false);
  assert.equal(await remaining(),'400');
  assert.equal(await balance(fund.id),'1000');
  assert.equal((await trade.reopen(admin,order.id,{reason:'Điều chỉnh chứng từ đã đối chiếu'})).status,'DRAFT');

  const opening=await db.openingDebt.create({data:{code:'CI-FINANCE-OPEN',partnerId:vendor.id,type:'RECEIVABLE',amount:300,date:new Date(date)}});
  const openingInput={...input,reference:'CI-FINANCE-OPEN-PAY',debtId:opening.id,accountId:fund.id,amountVnd:'300'};
  const openingPay=await accounting.openingPayment(accountant,openingInput);
  const spend=await cash.post(admin,{accountId:fund.id,kind:'OUT',reference:'CI-FINANCE-SPEND',amount:'1100',description:'Chi kiểm thử'});
  await assert.rejects(accounting.changePayment(admin,openingPay.id,true),/quỹ âm/);
  assert.equal(await balance(fund.id),'200');
  await assert.rejects(cash.changeManualEntry(admin,(await db.cashEntry.findFirstOrThrow({where:{sourceId:openingPay.id}})).id),/nghiệp vụ gốc/);
  await cash.changeManualEntry(admin,spend.id,{reference:'CI-FINANCE-SPEND-EDIT',amount:'900',description:'Đối chiếu'});
  await accounting.changePayment(admin,openingPay.id,true);
  assert.equal(await balance(fund.id),'100');
  await assert.rejects(cash.changeAccount(admin,fund.id,{...config,opening:'800'}),/quỹ âm/);
  await cash.changeAccount(admin,fund.id,{...config,name:'Quỹ sau điều chỉnh'});
  await cash.changeManualEntry(admin,spend.id);
  await cash.changeAccount(admin,fund.id);
  await cash.changeAccount(admin,alternate.id);
  assert.equal(await db.cashAccount.count({where:{id:{in:[fund.id,alternate.id]}}}),0);
  const journal=await db.audit.findFirstOrThrow({where:{entity:'Payment',entityId:payment.id,action:'DELETE_Payment'}});
  const snapshot=await db.setting.findUniqueOrThrow({where:{key:'finance-correction:'+journal.id}});
  assert.equal(snapshot.value.record.amountVnd,'300');
 }finally{await db.$disconnect()}
});
