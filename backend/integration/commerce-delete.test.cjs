const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {issueSession}=require('../dist/auth');
const {TradeService}=require('../dist/trade');
const {LogisticsService}=require('../dist/logistics');
const {ShippingService}=require('../dist/shipping');

test('module deletions enforce finance and trade permissions, ownership and accounting locks',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
  const trade=new TradeService(db),logistics=new LogisticsService(db),shipping=new ShippingService(db);
  const roles=['ADMIN','TRADE','ACCOUNTANT','SALES','DIRECTOR'];
  const users=await Promise.all(roles.map(role=>db.user.create({
   data:{email:'commerce-delete-'+role+'@example.invalid',passwordHash:'test-only',role},
  })));
  const [admin,trader,accountant,sales,director]=users.map(user=>issueSession(user.id));
  const product=await db.product.create({data:{sku:'COMMERCE-DELETE',name:'Test item'}});
  const partner=await db.partner.create({data:{code:'COMMERCE-DELETE',name:'Test partner',supplier:true,customer:true}});
  const draft=(suffix,direction)=>trade.createDraft(admin,{
   direction,code:'COMMERCE-DELETE-'+suffix,partnerId:partner.id,currency:'VND',exchangeRate:1,
   lines:[{productId:product.id,quantity:1,unitPrice:1000}],
  });
  const imported=await draft('IMPORT','IMPORT'),exported=await draft('EXPORT','EXPORT');
  const lineId=imported.lines[0].id;
  const feeInput={date:'2024-02-03T09:00:00+07:00',description:'Test freight',amountVnd:'100'};
  for(const direction of ['DOMESTIC','DOMESTIC_PURCHASE']){
   const order=await draft(direction,direction);
   const freight=await logistics.addExpense(accountant,{orderId:order.id,...feeInput});
   assert.equal((await logistics.list(accountant,order.id))[0].id,freight.id);
   const shipment=await shipping.save(trader,order.id,'shipments',{forwarder:'Xe nội địa'});
   assert.equal((await shipping.list(trader,order.id)).shipments[0].id,shipment.id);
   await assert.rejects(logistics.saveTax(accountant,order.lines[0].id,{customsValue:1000,dutyRate:0,otherTax:0,vatRate:0,nonDeductibleVat:0}),{status:404});
   await shipping.remove(trader,order.id,'shipments',shipment.id);
   await logistics.deleteExpense(admin,freight.id);
  }
  const cost=async()=>(await logistics.costing(admin,imported.id))[0];
  assert.equal((await cost()).suggestedCustomsValue.toString(),'1000');
  const fee=await logistics.addExpense(accountant,{orderId:imported.id,...feeInput});
  assert.equal((await cost()).tax,null);
  assert.equal((await cost()).landed.unitCost.toString(),'1100');
  const tax=await logistics.saveTax(accountant,lineId,{customsValue:1000,dutyRate:0.1,otherTax:0,vatRate:0.1,nonDeductibleVat:0});
  assert.equal((await logistics.costing(admin,imported.id))[0].landed.total.toString(),'1200');
  assert.equal((await cost()).tax.vat.toString(),'110');
  await assert.rejects(logistics.saveTax(accountant,lineId,{customsValue:0,dutyRate:0,otherTax:0,vatRate:0.8,nonDeductibleVat:1}),/không được vượt/);
  await logistics.updateExpense(admin,fee.id,{...feeInput,description:'Freight corrected',amountVnd:'175.50'});
  assert.equal((await cost()).landed.unitCost.toString(),'1275.5');
  assert.equal((await logistics.list(accountant,imported.id))[0].description,'Freight corrected');
  assert.equal((await db.orderLine.findUnique({where:{id:lineId}})).unitPrice.toString(),'1000');
  assert.equal(await db.audit.count({where:{action:'UPDATE_LOGISTICS',entityId:fee.id}}),1);
  for(const role of [trader,sales,director]){
   await assert.rejects(logistics.updateExpense(role,fee.id,feeInput),{status:403});
   await assert.rejects(logistics.deleteExpense(role,fee.id),{status:403});
   await assert.rejects(logistics.deleteTax(role,lineId),{status:403});
  }
  await db.setting.create({data:{key:'period:2024-02',value:true}});
  await assert.rejects(logistics.deleteExpense(admin,fee.id),{status:409});
  await assert.rejects(logistics.updateExpense(accountant,fee.id,{...feeInput,date:'2024-03-03'}),{status:409});
  await db.setting.update({where:{key:'period:2024-02'},data:{value:false}});
  await db.setting.create({data:{key:'period:2024-03',value:true}});
  await assert.rejects(logistics.updateExpense(accountant,fee.id,{...feeInput,date:'2024-03-03'}),{status:409});
  await db.setting.delete({where:{key:'period:2024-03'}});
  await logistics.deleteExpense(accountant,fee.id);
  assert.equal((await logistics.costing(admin,imported.id))[0].landed.total.toString(),'1100');
  await logistics.deleteTax(admin,lineId);
  assert.equal((await cost()).tax,null);
  assert.equal((await cost()).landed.total.toString(),'1000');
  await assert.rejects(logistics.deleteTax(admin,lineId),{status:404});

  const shipment=await shipping.save(trader,exported.id,'shipments',{forwarder:'Test carrier'});
  const attachment=await shipping.save(trader,exported.id,'documents',{type:'Invoice',storageKey:'test'});
  await shipping.upload(trader,exported.id,attachment.id,{
   name:'test.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.4').toString('base64'),
  });
  for(const role of [accountant,sales,director]){
   await assert.rejects(shipping.remove(role,exported.id,'shipments',shipment.id),{status:403});
   await assert.rejects(shipping.remove(role,exported.id,'documents',attachment.id),{status:403});
  }
  await assert.rejects(shipping.remove(trader,imported.id,'documents',attachment.id),{status:404});
  await shipping.remove(trader,exported.id,'documents',attachment.id);
  assert.equal(await db.documentAttachment.count({where:{documentId:attachment.id}}),0);
  await db.tradeOrder.update({where:{id:exported.id},data:{status:'COMPLETED'}});
  await assert.rejects(shipping.remove(trader,exported.id,'shipments',shipment.id),{status:409});
  await db.tradeOrder.update({where:{id:exported.id},data:{status:'TRANSIT'}});
  await shipping.remove(admin,exported.id,'shipments',shipment.id);
  assert.equal(await db.shipment.count({where:{id:shipment.id}}),0);

  const nextTax=await logistics.saveTax(accountant,lineId,{customsValue:1000,dutyRate:0,otherTax:0,vatRate:0,nonDeductibleVat:0});
  const nextFee=await logistics.addExpense(accountant,{orderId:imported.id,date:'2024-02-03T09:00:00+07:00',description:'Locked freight',amountVnd:'100'});
  const warehouse=await db.warehouse.create({data:{code:'COMMERCE-DELETE',name:'Test warehouse'}});
  await db.stockMovement.create({data:{reference:'COMMERCE-DELETE',lineId,warehouseId:warehouse.id,productId:product.id,date:new Date(),quantitySigned:1,unitCost:1100}});
  await assert.rejects(logistics.deleteExpense(accountant,nextFee.id),{status:409});
  await assert.rejects(logistics.updateExpense(accountant,nextFee.id,feeInput),{status:409});
  await assert.rejects(logistics.saveTax(accountant,lineId,{customsValue:1000,dutyRate:0.1,otherTax:0,vatRate:0.1,nonDeductibleVat:0}),/Giá vốn đã khóa/);
  await assert.rejects(logistics.deleteTax(accountant,lineId),{status:409});
  await logistics.deleteTax(admin,lineId);
  await logistics.deleteExpense(admin,nextFee.id);
  assert.equal(await db.importTax.count({where:{id:nextTax.id}}),0);
  assert.equal(await db.logistics.count({where:{id:nextFee.id}}),0);
  assert.equal((await db.stockMovement.findFirstOrThrow({where:{lineId}})).unitCost.toString(),'1100');
  assert.equal(await db.audit.count({where:{entityId:{in:[tax.id,fee.id,shipment.id,attachment.id]},action:{in:['DELETE','DELETE_LOGISTICS','DELETE_TAX']}}}),4);
 }finally{await db.$disconnect();}
});
