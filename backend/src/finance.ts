import { Prisma } from '@prisma/client';
type Amount = Prisma.Decimal.Value;
const d = (v: Amount) => new Prisma.Decimal(v);
function nonnegative(v: Amount) {
  const n = d(v);
  if (!n.isFinite() || n.lt(0)) throw new Error('Invalid nonnegative amount');
  return n;
}
export function merchandise(quantity: Amount, price: Amount, rate: Amount) {
  const r = nonnegative(rate);
  if (r.isZero()) throw new Error('Exchange rate must be positive');
  return nonnegative(quantity).mul(nonnegative(price)).mul(r);
}
export function allocate(total: Amount, weights: Amount[]) {
  const amount = nonnegative(total).toDecimalPlaces(2);
  const w = weights.map(nonnegative);
  const sum = w.reduce((a,b)=>a.plus(b),d(0));
  if (sum.isZero()) {
    if (!amount.isZero()) throw new Error('Allocation requires positive merchandise value');
    return w.map(()=>d(0));
  }
  let cumulative = d(0), previous = d(0);
  return w.map(weight=>{
    cumulative = cumulative.plus(weight);
    const next = amount.mul(cumulative).div(sum).toDecimalPlaces(2);
    const share = next.minus(previous);
    previous = next;
    return share;
  });
}
export function importTax(customs: Amount, dutyRate: Amount, other: Amount, vatRate: Amount, nonDeductibleVat: Amount) {
  const base = nonnegative(customs), duty = base.mul(nonnegative(dutyRate));
  const otherTax = nonnegative(other);
  const vat = base.plus(duty).plus(otherTax).mul(nonnegative(vatRate));
  const blocked = nonnegative(nonDeductibleVat);
  if (blocked.gt(vat)) throw new Error('Non-deductible VAT exceeds VAT');
  return { duty, vat, costTax: duty.plus(otherTax).plus(blocked) };
}
export function landedCost(goods: Amount, logistics: Amount, tax: Amount, quantity: Amount) {
  const q = nonnegative(quantity);
  if (q.isZero()) throw new Error('Quantity must be positive');
  const total = nonnegative(goods).plus(nonnegative(logistics)).plus(nonnegative(tax));
  return { total, unitCost: total.div(q) };
}
export function profit(revenue: Amount, cost: Amount, exportLogistics: Amount, expenses: Amount, incomeTax?: Amount) {
  const gross = nonnegative(revenue).minus(nonnegative(cost));
  const beforeTax = gross.minus(nonnegative(exportLogistics)).minus(nonnegative(expenses));
  return { gross, beforeTax, afterTax: incomeTax === undefined ? null : beforeTax.minus(nonnegative(incomeTax)) };
}
