import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';

const zero = new Prisma.Decimal(0);
const moneyLimit = new Prisma.Decimal('1000000000000000000');
const financialKeys = ['orderTaxRate', 'orderTaxNote', 'otherCharges'];
type Charge = { name: string; amountVnd: string; note: string | null };
type Line = { quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; discountVnd: Prisma.Decimal };
type OrderAmounts = {
  exchangeRate: Prisma.Decimal;
  lines: Line[];
  orderTaxRate: Prisma.Decimal;
  otherCharges: Prisma.JsonValue;
};

export function hasOrderFinancialFields(input: Record<string, unknown>) {
  return financialKeys.some(key => Object.hasOwn(input, key));
}

function amount(value: unknown, scale: number, limit: Prisma.Decimal) {
  try {
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error();
    const result = new Prisma.Decimal(value);
    if (!result.isFinite() || result.lt(0) || result.gt(limit) || result.decimalPlaces() > scale) throw new Error();
    return result;
  } catch {
    throw new BadRequestException('Số tiền hoặc thuế suất không hợp lệ');
  }
}

function note(value: unknown, max: number) {
  if (value == null) return null;
  if (typeof value !== 'string' || value.trim().length > max) throw new BadRequestException('Nội dung không hợp lệ');
  return value.trim() || null;
}

export function parseOrderFinancials(input: Record<string, unknown>) {
  if (!input || Object.keys(input).some(key => !financialKeys.includes(key))) {
    throw new BadRequestException('Chỉ được gửi các trường tài chính của đơn');
  }
  const orderTaxRate = amount(input.orderTaxRate, 4, new Prisma.Decimal(100));
  const orderTaxNote = note(input.orderTaxNote, 500);
  if (!Array.isArray(input.otherCharges) || input.otherCharges.length > 100) {
    throw new BadRequestException('Danh sách khoản cộng phải có tối đa 100 mục');
  }
  const otherCharges: Charge[] = input.otherCharges.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Khoản cộng không hợp lệ');
    const row = value as Record<string, unknown>;
    if (Object.keys(row).some(key => !['name', 'amountVnd', 'note'].includes(key))) throw new BadRequestException('Trường khoản cộng không hợp lệ');
    const name = note(row.name, 200);
    if (!name) throw new BadRequestException('Cần nhập tên khoản cộng');
    const amountVnd = amount(row.amountVnd, 2, moneyLimit.minus('0.01')).toFixed(2);
    return { name, amountVnd, note: note(row.note, 500) };
  });
  return { orderTaxRate, orderTaxNote, otherCharges };
}

export function orderTotals(order: OrderAmounts) {
  const lineAmounts = order.lines.map(line => line.quantity.mul(line.unitPrice).mul(order.exchangeRate).minus(line.discountVnd));
  const netGoods = lineAmounts.reduce((sum, line) => sum.plus(line), zero);
  const merchandiseTotal = netGoods.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const otherCharges = (order.otherCharges ?? []) as Charge[];
  const otherChargesTotal = otherCharges.reduce((sum, charge) => sum.plus(charge.amountVnd), zero);
  const preTaxTotal = merchandiseTotal.plus(otherChargesTotal);
  const orderTaxAmount = preTaxTotal.mul(order.orderTaxRate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return { lineAmounts, netGoods, merchandiseTotal, otherChargesTotal, preTaxTotal, orderTaxAmount, payableTotal: preTaxTotal.plus(orderTaxAmount) };
}

export function validateOrderTotal(order: OrderAmounts) {
  const totals = orderTotals(order);
  if (totals.payableTotal.gte(moneyLimit)) throw new BadRequestException('Tổng thanh toán vượt giới hạn');
  return totals;
}
