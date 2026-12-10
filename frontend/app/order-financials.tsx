'use client';

import { useState, type FormEvent } from 'react';
import { request } from './api-client';
import CatalogDialog from './catalog-dialog';

export type OrderFinancials = {
  orderTaxRate: string;
  orderTaxNote: string | null;
  otherCharges: { name: string; amountVnd: string; note: string | null }[];
  totals: {
    lineAmounts: string[];
    merchandiseTotal: string;
    otherChargesTotal: string;
    preTaxTotal: string;
    orderTaxAmount: string;
    payableTotal: string;
  };
};

export function orderSummary(order: OrderFinancials) {
  return [
    ['Tiền hàng sau giảm giá', order.totals.merchandiseTotal, ''],
    ...order.otherCharges.map(charge => [charge.name, charge.amountVnd, charge.note ?? '']),
    ['Tổng khoản cộng', order.totals.otherChargesTotal, ''],
    ['Tổng trước thuế', order.totals.preTaxTotal, ''],
    ['Thuế đơn hàng (' + order.orderTaxRate + '%)', order.totals.orderTaxAmount, order.orderTaxNote ?? ''],
    ['Tổng thanh toán', order.totals.payableTotal, ''],
  ];
}

const formatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
export function formatOrderMoney(value: string) {
  // Intl accepts decimal strings and formats them without converting through a JS Number.
  return formatter.format(value as unknown as number) + ' đ';
}

export default function OrderFinancialEditor({ order, token, isImport, onClose, onSaved }: {
  order: OrderFinancials & { id: string; code: string };
  token: string;
  isImport: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [rate, setRate] = useState(order.orderTaxRate);
  const [taxNote, setTaxNote] = useState(order.orderTaxNote ?? '');
  const [charges, setCharges] = useState(order.otherCharges);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request('orders/' + order.id + '/financials', token, {
        orderTaxRate: rate, orderTaxNote: taxNote, otherCharges: charges,
      }, 'PUT');
      onSaved();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không thể lưu tài chính đơn hàng');
    } finally {
      setBusy(false);
    }
  }

  function changeCharge(index: number, key: 'name' | 'amountVnd' | 'note', value: string) {
    setCharges(rows => rows.map((row, i) => i === index ? { ...row, [key]: value } : row));
  }

  return <CatalogDialog title={'Thuế và khoản cộng của đơn '+order.code} busy={busy} onClose={onClose}><form onSubmit={save}>
    {error && <p role="alert">{error}</p>}
    {isImport && <p>Chỉ nhập thuế và khoản cộng phải trả cho nhà cung cấp. Thuế nhập khẩu và VAT nhập khẩu được ghi ở phần thuế hải quan.</p>}
    <fieldset disabled={busy}>
      <label>Thuế suất (%)<input required type="number" min="0" max="100" step="0.0001" value={rate} onChange={e => setRate(e.target.value)} /></label>
      <label>Ghi chú thuế<input maxLength={500} value={taxNote} onChange={e => setTaxNote(e.target.value)} /></label>
      {charges.map((charge, index) => <fieldset key={index}>
        <legend>Khoản cộng {index + 1}</legend>
        <label>Tên khoản cộng<input required maxLength={200} value={charge.name} onChange={e => changeCharge(index, 'name', e.target.value)} /></label>
        <label>Số tiền (VNĐ)<input required type="number" min="0" step="0.01" value={charge.amountVnd} onChange={e => changeCharge(index, 'amountVnd', e.target.value)} /></label>
        <label>Ghi chú khoản cộng<input maxLength={500} value={charge.note ?? ''} onChange={e => changeCharge(index, 'note', e.target.value)} /></label>
        <button type="button" onClick={() => setCharges(rows => rows.filter((_, i) => i !== index))}>Bỏ khoản cộng</button>
      </fieldset>)}
      <button type="button" disabled={charges.length >= 100} onClick={() => setCharges(rows => [...rows, {name: '', amountVnd: '0', note: ''}])}>+ Thêm khoản cộng</button>
      <button>Lưu tài chính</button>
      <button type="button" onClick={onClose}>Hủy</button>
    </fieldset>
  </form></CatalogDialog>;
}
