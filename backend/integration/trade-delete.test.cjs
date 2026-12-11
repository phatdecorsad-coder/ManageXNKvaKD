const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {issueSession}=require('../dist/auth');
const {TradeService}=require('../dist/trade');

test('draft deletion follows the order direction and protects linked records',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
  const trade=new TradeService(db);
  const roles=['ADMIN','TRADE','ACCOUNTANT','SALES','WAREHOUSE','DIRECTOR'];
  const users=await Promise.all(roles.map(role=>db.user.create({
   data:{email:'delete-draft-'+role+'@example.invalid',passwordHash:'test-only',role},
  })));
  const [admin,trader,...forbidden]=users.map(user=>issueSession(user.id));
  const partner=await db.partner.create({data:{code:'DELETE-DRAFT',name:'Test partner',customer:true,supplier:true}});
  const product=await db.product.create({data:{sku:'DELETE-DRAFT',name:'Test product'}});
  const draft=(code,direction)=>trade.createDraft(admin,{
   code:'DELETE-'+code,direction,partnerId:partner.id,currency:'VND',exchangeRate:'1',
   lines:[{productId:product.id,quantity:'1',unitPrice:'100'}],
  });
  const importDraft=await draft('IMPORT','IMPORT');
  const exportDraft=await draft('EXPORT','EXPORT');
  const domestic=await draft('DOMESTIC','DOMESTIC');
  for(const token of forbidden)await assert.rejects(trade.deleteDraft(token,importDraft.id),{status:403});
  await assert.rejects(trade.deleteDraft(trader,domestic.id),{status:403});
  assert.deepEqual(await trade.deleteDraft(forbidden[1],domestic.id),{id:domestic.id});

  const used=await draft('PAYMENT','IMPORT');
  await db.payment.create({data:{reference:'DELETE-PAYMENT',orderId:used.id,date:new Date(),amountVnd:10}});
  assert.deepEqual(await trade.deletionPreview(admin,used.id),{dependencies:['1 khoản thanh toán'],archive:true});
  await assert.rejects(trade.deletionPreview(trader,used.id),{status:403});
  assert.deepEqual(await trade.deleteDraft(admin,used.id),{id:used.id,archived:true,dependencies:['1 khoản thanh toán']});
  assert(!(await trade.listOrders(admin,'IMPORT')).some(order=>order.id===used.id));
  assert((await trade.listOrders(admin,'IMPORT',1,'only')).some(order=>order.id===used.id&&order.archived));
  assert((await trade.listOrders(admin,'IMPORT',1,'include')).some(order=>order.id===used.id&&order.archived));
  assert.equal(await db.payment.count({where:{orderId:used.id}}),1);
  const received=await draft('STOCK','IMPORT');
  const warehouse=await db.warehouse.create({data:{code:'DELETE-DRAFT',name:'Test warehouse'}});
  await db.stockMovement.create({data:{
   reference:'DELETE-STOCK',lineId:received.lines[0].id,warehouseId:warehouse.id,productId:product.id,
   date:new Date(),quantitySigned:1,unitCost:100,
  }});
  await assert.rejects(trade.deleteDraft(trader,received.id),{status:409});
  assert.equal(await db.stockMovement.count({where:{lineId:received.lines[0].id}}),1);

  const transit=await draft('TRANSIT','EXPORT');
  await db.tradeOrder.update({where:{id:transit.id},data:{status:'TRANSIT'}});
  await assert.rejects(trade.deleteDraft(trader,transit.id),{status:409});

  assert.deepEqual(await trade.deleteDraft(admin,importDraft.id),{id:importDraft.id});
  const results=await Promise.allSettled([trade.deleteDraft(trader,exportDraft.id),trade.deleteDraft(trader,exportDraft.id)]);
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(await db.tradeOrder.count({where:{id:{in:[importDraft.id,exportDraft.id]}}}),0);
  assert.equal(await db.orderLine.count({where:{orderId:{in:[importDraft.id,exportDraft.id]}}}),0);
  assert.equal(await db.audit.count({where:{action:'DELETE_DRAFT',entityId:exportDraft.id,userId:users[1].id}}),1);
  assert.equal(await db.audit.count({where:{action:'DELETE_DRAFT',entityId:importDraft.id,userId:users[0].id}}),1);
 }finally{await db.$disconnect();}
});
