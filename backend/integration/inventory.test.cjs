const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {InventoryService}=require('../dist/inventory.js');
const {TradeService}=require('../dist/trade.js');
const {LogisticsService}=require('../dist/logistics.js');
const {issueSession}=require('../dist/auth.js');
test('import to sale inventory lifecycle',async()=>{
 assert.equal(process.env.ERP_TEST_DB,'1');
 assert.equal(process.env.DATABASE_URL,'postgresql://ci:ci@localhost:5432/ci');
 const db=new PrismaClient();
 try{
 const u=await db.user.create({data:{email:'inventory-ci@example.invalid',passwordHash:'test-only',role:'ADMIN'}});
 const token=issueSession(u.id),inv=new InventoryService(db),trade=new TradeService(db),log=new LogisticsService(db);
 const p=await db.product.create({data:{sku:'CI-STOCK',name:'Test product'}});
 const partner=await trade.savePartner(token,{code:'CI-PARTNER',name:'Test partner',supplier:true,customer:true});
 const a=await inv.createWarehouse(token,{code:'CI-W1',name:'Test warehouse 1'});
 const b=await inv.createWarehouse(token,{code:'CI-W2',name:'Test warehouse 2'});
 const draft=(code,direction,quantity,unitPrice)=>trade.createDraft(token,{code,direction,partnerId:partner.id,currency:'VND',exchangeRate:'1',lines:[{productId:p.id,quantity,unitPrice}]});
 const order=await draft('CI-IMPORT','IMPORT','10','100000');
 const line=order.lines[0].id;
 const move=(reference,direction,quantity,lineId,warehouseId=a.id)=>inv.post(token,{reference,direction,quantity,lineId,warehouseId,productId:p.id});
 await assert.rejects(move('CI-NOTAX','IN','4',line));
 await log.saveTax(token,line,{customsValue:'1000000',dutyRate:'0.1',otherTax:'0',vatRate:'0.1',nonDeductibleVat:'0'});
 await log.addExpense(token,{orderId:order.id,date:new Date().toISOString(),description:'Freight',amountVnd:'200000'});
 const cost=await log.costing(token,order.id);
 assert.equal(cost[0].landed.unitCost.toString(),'130000');
 const first=await move('CI-IN1','IN','4',line);
 assert.equal(first.unitCost.toString(),'130000');
 await assert.rejects(trade.complete(token,order.id,{recognizedAt:new Date().toISOString()}),error=>{
  assert.equal(error.getStatus(),400);
  assert.equal(error.getResponse().stockIncomplete,true);
  assert.match(error.getResponse().message,/CI-STOCK: đã nhập 4 \/ 10/);
  return true;
 });
 await assert.rejects(move('CI-OVER','IN','7',line));
 await assert.rejects(log.addExpense(token,{orderId:order.id,date:new Date().toISOString(),description:'Late freight',amountVnd:'100'}));
 await move('CI-IN2','IN','6',line);
 await trade.complete(token,order.id,{recognizedAt:new Date().toISOString()});
 await inv.transfer(token,{reference:'CI-STOCK-T',productId:p.id,fromWarehouseId:a.id,toWarehouseId:b.id,quantity:'3'});
 await assert.rejects(inv.transfer(token,{reference:'CI-STOCK-T',productId:p.id,fromWarehouseId:a.id,toWarehouseId:b.id,quantity:'3'}));
 const sale=await draft('CI-SALE','DOMESTIC','5','200000');
 await assert.rejects(move('CI-OVERSTOCK','OUT','5',sale.lines[0].id,b.id));
 const out=await move('CI-OUT','OUT','5',sale.lines[0].id);
 assert.equal(out.unitCost.toString(),'130000');
 await assert.rejects(trade.complete(token,sale.id,{recognizedAt:new Date(out.date.getTime()-86400000).toISOString()}),error=>{
  assert.equal(error.getResponse().stockIncomplete,false);
  assert.match(error.getResponse().message,/theo phiếu kho mới nhất/);
  return true;
 });
 await trade.complete(token,sale.id,{recognizedAt:new Date().toISOString()});
 const x=(await inv.balances(token,a.id)).find(r=>r.product.id===p.id),y=(await inv.balances(token,b.id)).find(r=>r.product.id===p.id);
 assert.equal(x.quantity.toString(),'2');assert.equal(y.quantity.toString(),'3');
 assert.equal(x.value.plus(y.value).toString(),'650000');
 }finally{await db.$disconnect()}
});
