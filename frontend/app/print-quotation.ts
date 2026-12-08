'use client';

import type { Printable } from './print-order';
import { formatOrderMoney, orderSummary } from './order-financials';

const styles = `
@page { size: A4 portrait; margin: 11mm; }
* { box-sizing: border-box; }
body { color: #17232e; font: 11pt "Times New Roman", serif; margin: 0 auto; max-width: 190mm; background: #fff; }
header { display: flex; align-items: center; gap: 12px; text-align: center; }
header img { width: 105px; height: 105px; object-fit: contain; }
header div { flex: 1; }
header strong { font-size: 15pt; }
p { margin: 5px 0; white-space: pre-line; }
h1 { color: #a72c22; font-size: 18pt; margin: 12px 0; text-align: center; }
h2 { font-size: 10pt; color: white; background: #263e54; margin: 0; padding: 5px 7px; break-after: avoid; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #9aa6af; padding: 4px; overflow-wrap: anywhere; vertical-align: middle; }
th { color: #fff; background: #a72c22; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
td img { width: 53px; height: 53px; object-fit: contain; }
.items { table-layout: fixed; font-size: 9pt; }
.items td:nth-child(3) { white-space: pre-line; }
.group td { color: #fff; background: #263e54; font-weight: bold; }
.center { text-align: center; }
.number { text-align: right; font-variant-numeric: tabular-nums; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin: 9px 0; align-items: start; }
.pair section, .section { border: 1px solid #9aa6af; }
.section { margin: 8px 0; }
.section p, dl { margin: 0; padding: 5px 7px; }
dl div { display: grid; grid-template-columns: 41% 59%; padding: 2px 0; }
dt { font-weight: bold; }
dd { margin: 0; overflow-wrap: anywhere; }
.summary { font-size: 10pt; }
.summary td:first-child { width: 66%; }
.summary small { display: block; }
.total { color: white; background: #a72c22; font-weight: bold; }
.signature { text-align: center; min-height: 94px; border: 0 !important; }
.signature p { margin-top: 54px; }
.toolbar { font: 10pt Arial, sans-serif; color: #17232e; background: #edf2f7; padding: 10px; margin: 0 0 10px; }
.toolbar form { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
.toolbar label { display: grid; gap: 3px; }
.toolbar input { max-width: 210px; }
.toolbar button { padding: 5px 10px; }
@media screen { body { padding: 12px; } }
@media print {
 .toolbar { display: none; }
 * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
 body { font-size: 9.5pt; }
 header img { width: 84px; height: 84px; }
 h1 { font-size: 17pt; margin: 8px 0; }
 .pair, .section { break-inside: avoid; margin: 6px 0; }
 .estimates dl div { grid-template-columns: 63% 37%; }
 .signature { min-height: 73px; }
 .signature p { margin-top: 37px; }
}
`;

export function printQuotation(order: Printable) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Vui lòng cho phép cửa sổ báo giá');
  const doc = popup.document;
  doc.documentElement.lang = 'vi';
  doc.title = 'Báo giá ' + order.code;

  function add<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, value?: string, className?: string) {
    const element = doc.createElement(tag);
    if (value !== undefined) element.textContent = value;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function fields(parent: HTMLElement, title: string, entries: [string, string][]) {
    const section = add('section', parent);
    add('h2', section, title);
    const list = add('dl', section);
    return entries.map(([label, value]) => {
      const row = add('div', list);
      add('dt', row, label);
      return add('dd', row, value);
    });
  }

  function paragraphSection(title: string, value: string) {
    const section = add('section', doc.body, undefined, 'section');
    add('h2', section, title);
    add('p', section, value);
  }

  add('style', doc.head, styles);
  const toolbar = add('div', doc.body, undefined, 'toolbar');
  const form = add('form', toolbar);
  function input(label: string, value = '', numeric?: { min: string; max: string; step: string }) {
    const wrapper = add('label', form, label);
    const control = add('input', wrapper);
    control.value = value;
    if (numeric) {
      control.type = 'number';
      control.min = numeric.min;
      control.max = numeric.max;
      control.step = numeric.step;
    } else {
      control.maxLength = 160;
    }
    return control;
  }
  const staff = input('Người báo giá');
  const phone = input('SĐT người báo giá');
  const configuration = input('Cấu hình hệ thống');
  const panelCount = input('Số tấm pin', '', {min: '1', max: '1000000', step: '1'});
  const watts = input('Công suất mỗi tấm (Wp)', '', {min: '1', max: '10000', step: 'any'});
  const sunshine = input('Giờ nắng đỉnh', '4.5', {min: '0.01', max: '24', step: 'any'});
  const efficiency = input('Hiệu suất (%)', '90', {min: '0.01', max: '100', step: 'any'});
  add('button', form, 'In / Lưu PDF').type = 'submit';

  const header = add('header', doc.body);
  const logo = add('img', header);
  logo.src = new URL('/pdc-quotation-logo.png', window.location.origin).href;
  logo.alt = 'PHAT DECORS';
  const company = add('div', header);
  add('strong', company, 'CÔNG TY TNHH TMDV PHAT DECORS');
  add('p', company, 'Mã số thuế 3603947050');
  add('p', company, 'Số 568, Tổ 2, KP2, Phường Trảng Dài, TP. Đồng Nai');
  add('p', company, '0388 792 789 · phatdecors@gmail.com');
  add('h1', doc.body, 'BÁO GIÁ HỆ THỐNG ĐIỆN NĂNG LƯỢNG MẶT TRỜI');
  const configurationText = add('p', doc.body, '', 'center');

  const details = add('div', doc.body, undefined, 'pair');
  fields(details, 'THÔNG TIN KHÁCH HÀNG', [
    ['Khách hàng', order.partner.name],
    ['Địa chỉ lắp đặt', order.partner.address || '—'],
    ['Liên hệ', [order.partner.phone, order.partner.email].filter(Boolean).join(' · ') || '—'],
  ]);
  const [, , staffText, phoneText] = fields(details, 'THÔNG TIN BÁO GIÁ', [
    ['Mã báo giá', order.code],
    ['Ngày lập', new Date().toLocaleDateString('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh'})],
    ['Người báo giá', '—'],
    ['SĐT', '—'],
    ['Hiệu lực', '10 ngày'],
  ]);

  add('p', doc.body, 'PHAT Decors xin trân trọng cảm ơn Quý khách hàng đã quan tâm đến sản phẩm và dịch vụ của chúng tôi. Kính gửi Quý khách báo giá chi tiết dưới đây.');
  add('p', doc.body, order.currency === 'VND'
    ? 'Đơn vị tính bằng VNĐ.'
    : 'Đơn giá bằng ' + order.currency + ' · Tỷ giá ' + order.exchangeRate + ' VNĐ · Thành tiền và tổng thanh toán bằng VNĐ.');

  const table = add('table', doc.body, undefined, 'items');
  const cols = add('colgroup', table);
  for (const width of [5, 10, 25, 11, 11, 6, 5, 13, 14]) add('col', cols).style.width = width + '%';
  const head = table.createTHead().insertRow();
  for (const label of ['STT','Mã SP','Hạng mục / Model / Quy cách','Hãng SX / Xuất xứ','Hình ảnh','ĐVT','SL','Đơn giá','Thành tiền']) {
    add('th', head, label).scope = 'col';
  }
  const body = table.createTBody();
  const group = body.insertRow();
  group.className = 'group';
  add('td', group, '01   HỆ THỐNG ĐIỆN MẶT TRỜI').colSpan = 9;
  const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 4});
  order.lines.forEach((line, index) => {
    const row = body.insertRow();
    const product = line.product;
    add('td', row, String(index + 1), 'center');
    add('td', row, product?.sku ?? line.productId);
    add('td', row, product?.name ?? 'Chưa có tên');
    add('td', row, product?.origin ?? '', 'center');
    const image = add('td', row, undefined, 'center');
    if (product?.imageUrl && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(product.imageUrl)) {
      const img = add('img', image);
      img.src = product.imageUrl;
      img.alt = product.name;
    }
    add('td', row, product?.unit ?? '', 'center');
    add('td', row, line.quantity, 'number');
    const price = add('td', row, number.format(line.unitPrice as unknown as number), 'number');
    if (Number(line.discountVnd) > 0) add('small', price, 'Giảm ' + formatOrderMoney(line.discountVnd)).style.display = 'block';
    add('td', row, formatOrderMoney(order.totals.lineAmounts[index]), 'number');
  });

  const figures = add('div', doc.body, undefined, 'pair');
  const estimates = fields(figures, 'ƯỚC TÍNH SẢN LƯỢNG ĐIỆN MẶT TRỜI', [
    ['Công suất mỗi tấm pin', '—'],
    ['Giờ nắng đỉnh giả định', '—'],
    ['Hệ số hiệu suất giả định', '—'],
    ['Công suất dàn pin', '—'],
    ['Sản lượng mỗi ngày', '—'],
    ['Sản lượng mỗi tháng (30 ngày)', '—'],
    ['Sản lượng mỗi năm (365 ngày)', '—'],
  ]);
  estimates[0].closest('section')?.classList.add('estimates');
  const totals = add('table', figures, undefined, 'summary');
  const summary = orderSummary(order);
  summary.forEach(([label, value, note], index) => {
    const row = totals.insertRow();
    if (index === summary.length - 1) row.className = 'total';
    const labelCell = add('td', row, label);
    if (note) add('small', labelCell, note);
    add('td', row, formatOrderMoney(value), 'number');
  });

  paragraphSection('GHI CHÚ', 'Hàng hóa mới 100%, chưa qua sử dụng, có đầy đủ CO, CW, CQ. Bảo hành theo quy định của nhà sản xuất. PHAT DECORS cam kết khắc phục hư hỏng trong vòng 24 giờ kể từ khi nhận thông báo của khách hàng.');
  paragraphSection('THÔNG TIN DOANH NGHIỆP', 'Công ty TNHH TMDV PHAT DECORS cung cấp giải pháp nhà thông minh, điện năng lượng mặt trời và máy bơm tưới bằng năng lượng mặt trời tại Việt Nam.');
  paragraphSection('ĐIỀU KHOẢN VÀ THANH TOÁN', '• Thanh toán 30% sau khi xác nhận.\n• Thanh toán 50% khi tập kết đủ hàng hóa, thiết bị tại công trình.\n• Thanh toán 20% còn lại sau khi nghiệm thu, bàn giao công trình.\n• Chủ tài khoản: Công ty TNHH TMDV PHAT DECORS\n• Số tài khoản: 1049050275 · Vietcombank – CN Tam Hiệp – Đồng Nai.');
  const signatures = add('div', doc.body, undefined, 'pair');
  for (const [title, name] of [['ĐẠI DIỆN PHAT DECORS', 'GIÁM ĐỐC · LÊ THỊ BÔNG'], ['KHÁCH HÀNG XÁC NHẬN', '(Ký, ghi rõ họ tên)']]) {
    const section = add('section', signatures, undefined, 'signature');
    add('strong', section, title);
    add('p', section, name);
  }

  function updatePreview() {
    staffText.textContent = staff.value.trim() || '—';
    phoneText.textContent = phone.value.trim() || '—';
    configurationText.textContent = configuration.value.trim();
    const count = panelCount.valueAsNumber;
    const wp = watts.valueAsNumber;
    const hours = sunshine.valueAsNumber;
    const percent = efficiency.valueAsNumber;
    const power = count * wp / 1000;
    const daily = power * hours * percent / 100;
    const estimate = (value: number, unit: string) => Number.isFinite(value) && value > 0 ? number.format(value) + ' ' + unit : '—';
    const values = [
      estimate(wp, 'Wp'), estimate(hours, 'giờ/ngày'), estimate(percent, '%'), estimate(power, 'kWp'),
      estimate(daily, 'kWh'), estimate(daily * 30, 'kWh'), estimate(daily * 365, 'kWh'),
    ];
    estimates.forEach((cell, index) => { cell.textContent = values[index]; });
  }

  form.addEventListener('input', updatePreview);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    updatePreview();
    await Promise.all(Array.from(doc.images).map(image => image.decode().catch(() => {})));
    if (!popup.closed) popup.print();
  });
  updatePreview();
  popup.focus();
}
