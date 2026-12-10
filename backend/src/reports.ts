import {isPurchase} from './trade-direction';
import { orderTotals } from './order-totals';
import {periodGuard,monthOf} from './period';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { readSession } from './auth';
import {hasRole, allowed } from './access';
const zero = new Prisma.Decimal(0);
export class ReportsService {
 constructor(private db: PrismaClient) {}
 private async auth(token:string,action:'read'|'write'='read') {
 const id=readSession(token);
 if(!id) throw new UnauthorizedException();
 const u=await this.db.user.findUnique({where:{id}});
 if(!u?.active) throw new UnauthorizedException();
 if(!allowed(u,'finance',action)) throw new ForbiddenException();
 return u;
 }
 async monthly(token:string,month:string) {
 const actor=await this.auth(token);
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Use YYYY-MM');
 const [y,m]=month.split('-').map(Number);
 if(y<2000||y>2100) throw new BadRequestException('Invalid year');
 const gte=new Date(Date.UTC(y,m-1,1)-7*3600000),lt=new Date(Date.UTC(y,m,1)-7*3600000);
 return this.db.$transaction(async tx=>{
 const orders=await tx.tradeOrder.findMany({where:{status:'COMPLETED',direction:{in:['EXPORT','DOMESTIC']},recognizedAt:{gte,lt}},include:{lines:{include:{movements:true}},logistics:true}});
 const expenses=await tx.operatingExpense.aggregate({where:{date:{gte,lt}},_sum:{netAmount:true,nonDeductibleVat:true}});
 const tax=await tx.incomeTax.findUnique({where:{month}});
 const policy=await tx.setting.findUnique({where:{key:'payroll-expense-start-month'}});
 const start=typeof policy?.value==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(policy.value)?policy.value:null;
 const payrollPeriods=await tx.officePayrollPeriod.findMany({where:{month,status:'FINALIZED'},include:{department:{select:{code:true,name:true}},payslips:{select:{net:true,commission:true}}}});
 const payrollDepartments=payrollPeriods.map(p=>({code:p.department.code,name:p.department.name,employeePay:p.payslips.reduce((s,x)=>s.plus(x.net),zero),commission:p.payslips.reduce((s,x)=>s.plus(x.commission),zero)}));
 const payrollNet=payrollDepartments.reduce((s,p)=>s.plus(p.employeePay),zero);
 const payrollCommission=payrollDepartments.reduce((s,p)=>s.plus(p.commission),zero);
 const salaryCash=await tx.officeSalaryPayment.groupBy({by:['kind'],where:{date:{gte,lt}},_sum:{amount:true}});
 const salaryPaid=salaryCash.find(row=>row.kind==='PAYMENT')?._sum.amount??zero;
 const salaryAdvanced=salaryCash.find(row=>row.kind==='ADVANCE')?._sum.amount??zero;
 const payrollIncluded=start!==null&&month>=start;
 const payrollExpense=payrollIncluded?payrollNet.plus(payrollCommission):zero;
 let domestic=zero,exports=zero,cost=zero,logistics=zero,outputTax=zero,otherChargesRevenue=zero;
 const incomplete:string[]=[];
 for(const o of orders){
 const totals=orderTotals(o);
 const adjusted=totals.otherChargesTotal.gt(0)||o.orderTaxRate.gt(0);
 const revenue=adjusted?totals.preTaxTotal:totals.netGoods;
 if(o.direction==='DOMESTIC') domestic=domestic.plus(revenue); else exports=exports.plus(revenue);
 outputTax=outputTax.plus(totals.orderTaxAmount);
 otherChargesRevenue=otherChargesRevenue.plus(totals.otherChargesTotal);
 for(const l of o.lines){
 const movements=l.movements.filter(m=>m.quantitySigned.lt(0));
 const shipped=movements.reduce((s,m)=>s.plus(m.quantitySigned.abs()),zero);
 if(!shipped.eq(l.quantity)) incomplete.push(l.id);
 cost=cost.plus(movements.reduce((s,m)=>s.plus(m.quantitySigned.abs().mul(m.unitCost)),zero));
 }
 if(o.direction==='EXPORT') logistics=logistics.plus(o.logistics.reduce((s,l)=>s.plus(l.amountVnd),zero));
 }
 const revenue=domestic.plus(exports), manualOperating=(expenses._sum.netAmount??zero).plus(expenses._sum.nonDeductibleVat??zero),operating=manualOperating.plus(payrollExpense);
 const beforeTax=incomplete.length?null:revenue.minus(cost).minus(logistics).minus(operating);
 return {month,domestic,exports,revenue,outputTax,otherChargesRevenue,cost,gross:incomplete.length?null:revenue.minus(cost),logistics,operating,manualOperating,payrollExpense,salaryPaid,salaryAdvanced,...(hasRole(actor,'ADMIN')?{payrollNet,payrollCommission}:{}),payrollIncluded,payrollDepartments:payrollDepartments.map(p=>({code:p.code,name:p.name,total:p.employeePay.plus(p.commission),...(hasRole(actor,'ADMIN')?{employeePay:p.employeePay,commission:p.commission}:{})})),incomeTax:tax?.amount??null,beforeTax,afterTax:beforeTax!==null&&tax?beforeTax.minus(tax.amount):null,margin:beforeTax!==null&&revenue.gt(0)?beforeTax.div(revenue):null,incomplete};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async payrollReconciliation(token:string,month:string){const u=await this.auth(token);if(!hasRole(u,'ADMIN'))throw new ForbiddenException();if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw new BadRequestException('Invalid month');const [y,m]=month.split('-').map(Number),gte=new Date(Date.UTC(y,m-1,1)-25200000),lt=new Date(Date.UTC(y,m,1)-25200000);return this.db.$transaction(async tx=>{const payments=await tx.officeSalaryPayment.findMany({where:{date:{gte,lt}},select:{id:true,reference:true,amount:true,date:true,reversalOf:true},take:10001});const entries=await tx.cashEntry.findMany({where:{source:'SALARY',OR:[{date:{gte,lt}},{sourceId:{in:payments.map(p=>p.id)}}]},select:{id:true,sourceId:true,reference:true,amount:true,date:true,accountId:true},take:10001});if(payments.length>10000||entries.length>10000)throw new BadRequestException('Vượt giới hạn đối chiếu');const map=new Map(entries.map(e=>[e.sourceId,e]));const rows=payments.map(p=>{const e=map.get(p.id);return {reference:p.reference,date:p.date,payment:p.amount,cash:e?.amount??null,cashReference:e?.reference??null,status:!e?'UNLINKED':!p.amount.plus(e.amount).isZero()?'AMOUNT_MISMATCH':monthOf(e.date)!==month?'DATE_MISMATCH':'MATCHED'};});const ids=new Set(payments.map(p=>p.id));const unmatched=entries.filter(e=>!e.sourceId||!ids.has(e.sourceId));const outside=await tx.officeSalaryPayment.findMany({where:{id:{in:unmatched.flatMap(e=>e.sourceId?[e.sourceId]:[])}},select:{id:true}});const existing=new Set(outside.map(p=>p.id));return {month,rows,unmatched:unmatched.map(e=>({...e,status:e.sourceId&&existing.has(e.sourceId)?'DATE_MISMATCH':'ORPHAN'}))};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});}
 async payrollPolicy(token:string){const u=await this.auth(token);if(!hasRole(u,'ADMIN'))throw new ForbiddenException();const s=await this.db.setting.findUnique({where:{key:'payroll-expense-start-month'}});return {startMonth:typeof s?.value==='string'?s.value:null};}
 async savePayrollPolicy(token:string,b:Record<string,unknown>){const u=await this.auth(token,'write');if(!hasRole(u,'ADMIN'))throw new ForbiddenException();const start=b.startMonth;if(typeof start!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(start)||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||b.confirmReviewed!==true)throw new BadRequestException('Cần xác nhận đối chiếu chi phí và nhập lý do');const reason=b.reason;return this.db.$transaction(async tx=>{await periodGuard(tx,start);const old=await tx.setting.findUnique({where:{key:'payroll-expense-start-month'}});const previous=typeof old?.value==='string'?old.value:null;const locks=await tx.setting.findMany({where:{key:{startsWith:'period:'},value:{equals:true}}});if(locks.some(l=>{const m=l.key.slice(7);return (previous!==null&&m>=previous)!==(m>=start)}))throw new BadRequestException('Thay đổi ảnh hưởng kỳ kế toán đã khóa');await tx.setting.upsert({where:{key:'payroll-expense-start-month'},create:{key:'payroll-expense-start-month',value:start},update:{value:start}});const audit=await tx.audit.create({data:{userId:u.id,action:'SAVE_PAYROLL_EXPENSE_POLICY',entity:'Setting',entityId:'payroll-expense-start-month'}});await tx.setting.create({data:{key:'payroll-policy-audit:'+audit.id,value:{previous,start,reason}}});return {startMonth:start};},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
 async saveTax(token:string,month:string,input:Record<string,unknown>){
 const u=await this.auth(token,'write');
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||Number(month.slice(0,4))<2000||Number(month.slice(0,4))>2100)throw new BadRequestException('Invalid month');
 let amount:Prisma.Decimal;
 try{if(typeof input.amount!=='string'&&typeof input.amount!=='number')throw new Error();amount=new Prisma.Decimal(input.amount);if(!amount.isFinite()||amount.lt(0)||amount.decimalPlaces()>2||amount.gte('1000000000000000000'))throw new Error();}catch{throw new BadRequestException('Invalid tax amount');}
 return this.db.$transaction(async tx=>{await periodGuard(tx,month);const result=await tx.incomeTax.upsert({where:{month},create:{month,amount},update:{amount}});await tx.audit.create({data:{userId:u.id,action:'SAVE_INCOME_TAX',entity:'IncomeTax',entityId:month}});return result;});
 }
 async annual(token:string,year:string){await this.auth(token);if(!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>2100)throw new BadRequestException('Invalid year');const rows=[];for(let m=1;m<=12;m++)rows.push(await this.monthly(token,year+'-'+String(m).padStart(2,'0')));return rows;}
 async dashboard(token:string,month:string){
 const period=await this.monthly(token,month);
 const {purchases,...current}=await this.db.$transaction(async tx=>{
 const orders=await tx.tradeOrder.findMany({where:{status:'COMPLETED'},include:{lines:true,payments:true,partner:true}});
 let payable=zero,receivable=zero,overduePayable=zero,overdueReceivable=zero;
 const day=(d:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(d);
 const today=day(new Date());
 for(const o of orders){const amount=orderTotals(o).payableTotal;const remaining=amount.minus(o.payments.reduce((s,p)=>s.plus(p.amountVnd),zero));const late=o.dueAt&&day(o.dueAt)<today;if(isPurchase(o.direction)){payable=payable.plus(remaining);if(late&&remaining.gt(0))overduePayable=overduePayable.plus(remaining);}else{receivable=receivable.plus(remaining);if(late&&remaining.gt(0))overdueReceivable=overdueReceivable.plus(remaining);}}
 const purchases={importTotal:zero,domesticTotal:zero,importCount:0,domesticCount:0};
 for(const order of orders){
  if(!isPurchase(order.direction)||!order.recognizedAt||monthOf(order.recognizedAt)!==month)continue;
  const amount=orderTotals(order).payableTotal;
  if(order.direction==='IMPORT'){
   purchases.importTotal=purchases.importTotal.plus(amount);
   purchases.importCount++;
  }else{
   purchases.domesticTotal=purchases.domesticTotal.plus(amount);
   purchases.domesticCount++;
  }
 }
 const opening=await tx.openingDebt.findMany({include:{partner:true,payments:true}});
 const buckets=['NO_DUE','NOT_DUE','1_30','31_60','61_90','OVER_90'] as const;
 const aging=buckets.map(bucket=>({bucket,payable:zero,receivable:zero}));
 const partners=new Map<string,{name:string;code:string;payable:Prisma.Decimal;receivable:Prisma.Decimal}>();
 let openingPayable=zero,openingReceivable=zero,received=zero,disbursed=zero,dueSoonPayable=zero,dueSoonReceivable=zero;
 const track=(type:'PAYABLE'|'RECEIVABLE',amount:Prisma.Decimal,paid:Prisma.Decimal,due:Date|null,partner:{id:string;name:string;code:string})=>{const remaining=amount.minus(paid);if(type==='PAYABLE')disbursed=disbursed.plus(paid);else received=received.plus(paid);if(remaining.lte(0))return;const days=due?Math.round((Date.parse(today)-Date.parse(day(due)))/86400000):null;const index=days===null?0:days<=0?1:days<=30?2:days<=60?3:days<=90?4:5;const key=type==='PAYABLE'?'payable':'receivable';aging[index][key]=aging[index][key].plus(remaining);if(days!==null&&days<=0&&days>=-7){if(type==='PAYABLE')dueSoonPayable=dueSoonPayable.plus(remaining);else dueSoonReceivable=dueSoonReceivable.plus(remaining);}const p=partners.get(partner.id)??{name:partner.name,code:partner.code,payable:zero,receivable:zero};p[key]=p[key].plus(remaining);partners.set(partner.id,p);};
 for(const o of orders){const amount=orderTotals(o).payableTotal;track(isPurchase(o.direction)?'PAYABLE':'RECEIVABLE',amount,o.payments.reduce((s,p)=>s.plus(p.amountVnd),zero),o.dueAt,o.partner);}
 for(const o of opening){const paid=o.payments.reduce((s,p)=>s.plus(p.amountVnd),zero),remaining=o.amount.minus(paid),late=o.dueAt&&day(o.dueAt)<today;track(o.type,o.amount,paid,o.dueAt,o.partner);if(o.type==='PAYABLE'){openingPayable=openingPayable.plus(remaining);payable=payable.plus(remaining);if(late&&remaining.gt(0))overduePayable=overduePayable.plus(remaining);}else{openingReceivable=openingReceivable.plus(remaining);receivable=receivable.plus(remaining);if(late&&remaining.gt(0))overdueReceivable=overdueReceivable.plus(remaining);}}
 const topPayable=[...partners.values()].filter(p=>p.payable.gt(0)).sort((a,b)=>b.payable.comparedTo(a.payable)).slice(0,10);
 const topReceivable=[...partners.values()].filter(p=>p.receivable.gt(0)).sort((a,b)=>b.receivable.comparedTo(a.receivable)).slice(0,10);
 const ledger=await tx.stockMovement.findMany({select:{quantitySigned:true,unitCost:true}});
 const inventoryValue=ledger.reduce((s,m)=>s.plus(m.quantitySigned.mul(m.unitCost)),zero);
 const shipments=await tx.shipment.findMany({where:{arrivedAt:null,order:{status:{in:['DRAFT','TRANSIT']}}},select:{id:true,departure:true,eta:true,order:{select:{code:true}}}});
 const pendingShipments=shipments.filter(s=>s.departure&&day(s.departure)<=today);
 const lateShipments=shipments.filter(s=>s.eta&&day(s.eta)<today);
 const products=await tx.product.findMany({where:{minimumStock:{not:null}},select:{id:true,sku:true,name:true,minimumStock:true}});
 const balances=await tx.stockMovement.groupBy({by:['productId'],_sum:{quantitySigned:true}});
 const map=new Map(balances.map(b=>[b.productId,b._sum?.quantitySigned??zero]));
 const lowStock=products.map(p=>({...p,quantity:map.get(p.id)??zero})).filter(p=>p.minimumStock!==null&&p.quantity.lt(p.minimumStock));
 return {purchases,payable,receivable,overduePayable,overdueReceivable,openingPayable,openingReceivable,received,disbursed,dueSoonPayable,dueSoonReceivable,aging,topPayable,topReceivable,inventoryValue,pendingShipments:pendingShipments.length,lateShipments:lateShipments.slice(0,20),lateShipmentCount:lateShipments.length,lowStock:lowStock.slice(0,20),lowStockCount:lowStock.length,asOf:new Date().toISOString()};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 return {period:{...period,purchases},current};
 }
 async lowStock(token:string) {
 await this.auth(token);
 const [products,balances]=await this.db.$transaction(async tx=>{
 const products=await tx.product.findMany({where:{minimumStock:{not:null}},select:{id:true,sku:true,name:true,minimumStock:true}});
 const balances=await tx.stockMovement.groupBy({by:['productId'],_sum:{quantitySigned:true}});
 return [products,balances] as const;
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 const map=new Map(balances.map(b=>[b.productId,b._sum?.quantitySigned??zero]));
 return products.map(p=>({...p,quantity:map.get(p.id)??zero})).filter(p=>p.minimumStock!==null&&p.quantity.lt(p.minimumStock));
 }
}
