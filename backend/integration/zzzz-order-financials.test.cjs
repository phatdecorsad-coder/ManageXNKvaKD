const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const { issueSession } = require('../dist/auth');
const { TradeService } = require('../dist/trade');
const { AccountingService } = require('../dist/accounting');
const { ReportsService } = require('../dist/reports');
const { LogisticsService } = require('../dist/logistics');

test('order financials respect permissions, debt, customs and profit', async () => {
  assert.equal(process.env.ERP_TEST_DB, '1');
  assert.equal(process.env.DATABASE_URL, 'postgresql://ci:ci@localhost:5432/ci');
  const db = new PrismaClient();
  try {
    const trade = new TradeService(db);
    const accounting = new AccountingService(db);
    const reports = new ReportsService(db);
    const logistics = new LogisticsService(db);
    const roles = ['ADMIN', 'ACCOUNTANT', 'SALES', 'TRADE', 'DIRECTOR', 'WAREHOUSE'];
    const users = await Promise.all(roles.map(role => db.user.create({
      data: { email: 'financials-' + role + '@example.invalid', passwordHash: 'test-only', role },
    })));
    const [admin, accountant, ...forbidden] = users.map(user => issueSession(user.id));
    const partner = await trade.savePartner(admin, {code: 'ADJUSTMENTS', name: 'Test partner', supplier: true, customer: true});
    const product = await db.product.create({data: {sku: 'ADJUSTMENTS', name: 'Test product'}});
    const draft = direction => ({
      code: 'ADJUSTMENTS-' + direction, direction, partnerId: partner.id,
      currency: 'USD', exchangeRate: '2.5',
      lines: [{productId: product.id, quantity: '1', unitPrice: '40.004', discountVnd: '0.99'}],
    });
    const settings = {
      orderTaxRate: '7.5', orderTaxNote: 'Thuế trên hóa đơn',
      otherCharges: [{name: 'Đóng gói', amountVnd: '0.98', note: 'Thùng'}, {name: 'Dịch vụ', amountVnd: '0.01'}],
    };
    const imported = await trade.createDraft(admin, draft('IMPORT'));
    const exportOrder = await trade.createDraft(admin, draft('EXPORT'));
    const domestic = {...draft('DOMESTIC'), currency: 'VND', exchangeRate: '1', lines: [
      {productId: product.id, quantity: '1', unitPrice: '100.01', discountVnd: '0.99'},
    ]};
    const sale = await trade.createDraft(admin, domestic);
    const originalQuote=await trade.quotation(admin,sale.id);
    assert.equal(originalQuote.fields,null);
    assert.equal(originalQuote.grossTotal.toString(),'100.01');
    assert.equal(originalQuote.discountTotal.toString(),'0.99');
    assert.equal(Object.hasOwn(originalQuote.lines[0].product,'purchasePrice'),false);
    assert.equal((await trade.quotation(forbidden[0],sale.id)).code,sale.code);
    await assert.rejects(trade.quotation(forbidden[0],sale.id,{}),{status:403});
    await assert.rejects(trade.quotation(forbidden[0],exportOrder.id),{status:403});
    const fields=Object.fromEntries(['companyName','taxCode','companyAddress','companyContact','title','customer','address',
      'contact','code','date','staff','phone','validity','configuration','section','intro','serviceLife','notes','about',
      'terms','signature','customerSignature','panelCount','watts','sunHours','efficiency'].map(key=>[key,'']));
    Object.assign(fields,{companyName:'PHAT DECORS',title:'Báo giá điện mặt trời',code:'BG-CI',date:'2026-12-09',
      panelCount:'20',watts:'630',sunHours:'4.5',efficiency:'90',lines:[{id:originalQuote.lines[0].id,description:'Model thử',manufacturer:'Hãng thử'}]});
    await trade.quotation(admin,sale.id,fields);
    const editedQuote=await trade.quotation(forbidden[0],sale.id);
    assert.equal(editedQuote.fields.code,'BG-CI');
    assert.equal(editedQuote.fields.lines[0].description,'Model thử');
    assert.equal(editedQuote.totals.payableTotal.toString(),'99.02');
    assert.equal(editedQuote.code,sale.code);
    assert.equal(imported.totals.payableTotal.toFixed(2), '99.02');
    assert.deepEqual(imported.otherCharges, []);

    for (const token of forbidden) {
      await assert.rejects(trade.updateFinancials(token, sale.id, settings), {status: 403});
    }
    await assert.rejects(trade.createDraft(accountant, {...domestic, code: 'NOT-ALLOWED'}), {status: 403});
    await assert.rejects(trade.updateDraft(accountant, sale.id, domestic), {status: 403});
    await assert.rejects(trade.updateFinancials(accountant, sale.id, {...settings, lines: domestic.lines}), {status: 400});
    await assert.rejects(trade.updateFinancials(admin, sale.id, {...settings, orderTaxRate: '100.0001'}), {status: 400});
    await assert.rejects(trade.updateFinancials(admin, sale.id, {...settings, otherCharges: [{name: 'x', amountVnd: '-0.01'}]}), {status: 400});
    await assert.rejects(trade.updateFinancials(admin, sale.id, {...settings, payableTotal: '1'}), {status: 400});

    const importLine = imported.lines[0].id;
    await logistics.saveTax(admin, importLine, {customsValue: '100', dutyRate: '0.1', otherTax: '0', vatRate: '0.1', nonDeductibleVat: '1'});
    const costBefore = await logistics.costing(admin, imported.id);
    for (const order of [imported, exportOrder, sale]) {
      const saved = await trade.updateFinancials(order.id === sale.id ? admin : accountant, order.id, settings);
      assert.equal(saved.lines[0].id, order.lines[0].id);
      assert.equal(saved.totals.merchandiseTotal.toFixed(2), '99.02');
      assert.equal(saved.totals.otherChargesTotal.toFixed(2), '0.99');
      assert.equal(saved.totals.preTaxTotal.toFixed(2), '100.01');
      assert.equal(saved.totals.orderTaxAmount.toFixed(2), '7.50');
      assert.equal(saved.totals.payableTotal.toFixed(2), '107.51');
      const listed = (await trade.listOrders(accountant, order.direction)).find(row => row.id === order.id);
      assert.equal(listed.orderTaxNote, settings.orderTaxNote);
      assert.equal(listed.otherCharges[0].note, 'Thùng');
    }
    assert.equal(await db.stockMovement.count({where: {lineId: importLine}}), 0);
    const costAfter = await logistics.costing(admin, imported.id);
    assert.deepEqual(costAfter, costBefore);

    const recognizedAt = new Date('2024-03-15T03:00:00Z');
    const warehouse = await db.warehouse.create({data: {code: 'ADJUSTMENTS', name: 'Test warehouse'}});
    for (const order of [sale, exportOrder, imported]) {
      await db.stockMovement.create({data: {
        reference: order.code, warehouseId: warehouse.id, productId: product.id, lineId: order.lines[0].id,
        date: recognizedAt, quantitySigned: order.direction === 'IMPORT' ? 1 : -1, unitCost: 20,
      }});
      await trade.complete(admin, order.id, {recognizedAt: recognizedAt.toISOString()});
    }
    const report = await reports.monthly(accountant, '2024-03');
    assert.equal(report.revenue.toFixed(2), '200.02');
    assert.equal(report.outputTax.toFixed(2), '15.00');
    assert.equal(report.otherChargesRevenue.toFixed(2), '1.98');
    assert.equal(report.beforeTax.toFixed(2), '160.02');
    const cash = await db.cashAccount.create({data: {code: 'ADJUSTMENTS', name: 'Test cash', kind: 'CASH', openedAt: recognizedAt, opening: 1000}});
    const payment = {orderId: imported.id, reference: 'ADJUSTMENTS-01', date: recognizedAt.toISOString(), accountId: cash.id};
    await assert.rejects(accounting.payment(accountant, {...payment, amountVnd: '107.52'}), /exceeds order balance/);
    await accounting.payment(accountant, {...payment, amountVnd: '100'});
    const balance = (await accounting.balances(accountant, 1, 'PAYABLE')).find(row => row.id === imported.id);
    assert.equal(balance.amount.toFixed(2), '107.51');
    assert.equal(balance.remaining.toFixed(2), '7.51');
    const dashboard = await reports.dashboard(accountant, '2024-03');
    assert.equal(dashboard.current.topPayable.find(row => row.code === partner.code).payable.toFixed(2), '7.51');
    await assert.rejects(trade.updateFinancials(accountant, imported.id, {orderTaxRate: 0, otherCharges: []}), /thấp hơn số đã thanh toán/);

    await db.setting.create({data: {key: 'period:2024-03', value: true}});
    await assert.rejects(trade.updateFinancials(accountant, sale.id, settings), {status: 409});
  } finally {
    await db.$disconnect();
  }
});
