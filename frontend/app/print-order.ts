'use client';
import {applyPrintStyle,printFont,printWhenReady} from './print-style';
import { formatOrderMoney, orderSummary, type OrderFinancials } from './order-financials';
type Printable=OrderFinancials & {code:string;currency:string;exchangeRate:string;status:string;partner:{name:string;address?:string;phone?:string};incoterm?:string|null;dueAt?:string|null;lines:{quantity:string;unitPrice:string;discountVnd:string;productId:string;product?:{sku:string;name:string;unit?:string;imageUrl?:string}}[]};
export function printOrder(o:Printable,kind:string){
 const w=window.open('','_blank');if(!w)throw new Error('Vui lòng cho phép cửa sổ in');const d=w.document;d.title=kind+' '+o.code;
 applyPrintStyle(d,`@page{size:A4 landscape;margin:12mm}body{margin:0;font:11pt/1.35 ${printFont};color:#123454}h1{font-size:24px;margin:8px 0}h2{text-align:center}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}td,th{border:1px solid #b9c8d6;padding:5px;vertical-align:middle;overflow-wrap:anywhere}th{background:#164A80;color:white;print-color-adjust:exact}img{width:55px;height:55px;max-width:100%;object-fit:contain}tr{break-inside:avoid}.total{text-align:right;font-size:16px;font-weight:bold}.sign{display:flex;justify-content:space-around;margin-top:35px;break-inside:avoid}.sign div{text-align:center;min-height:90px}`);
 function text(tag:string,value:string,parent:HTMLElement=d.body){const e=d.createElement(tag);e.textContent=value;parent.append(e);return e;}
 text('h1','PHAT DECORS');text('p','CÔNG TY TNHH TMDV PHAT DECORS · SMART LIVING · SMART ENERGY');text('h2',kind);text('p','Mã tham chiếu: '+o.code+' | Trạng thái: '+o.status);text('p','Đối tác: '+o.partner.name+(o.partner.address?' | '+o.partner.address:'')+(o.partner.phone?' | '+o.partner.phone:''));text('p','Tiền tệ: '+o.currency+' | Tỷ giá VNĐ: '+o.exchangeRate+(o.incoterm?' | Incoterms: '+o.incoterm:''));if(o.dueAt)text('p','Hạn thanh toán: '+new Date(o.dueAt).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}));
 const table=d.createElement('table');d.body.append(table);const columns=d.createElement('colgroup');for(const width of [5,8,11,25,6,7,12,12,14]){const col=d.createElement('col');col.style.width=width+'%';columns.append(col)}table.append(columns);const header=table.createTHead().insertRow();['STT','Ảnh','SKU','Tên hàng','ĐVT','SL','Đơn giá ('+o.currency+')','Giảm giá (VNĐ)','Thành tiền (VNĐ)'].forEach(v=>text('th',v,header));const body=table.createTBody();const fmt=(n:number)=>n.toLocaleString('vi-VN',{maximumFractionDigits:4});
 o.lines.forEach((l,i)=>{const row=body.insertRow();text('td',String(i+1),row);const cell=row.insertCell();if(l.product?.imageUrl&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(l.product.imageUrl)){const img=d.createElement('img');img.src=l.product.imageUrl;img.alt=l.product.name;cell.append(img);}for(const v of [l.product?.sku??l.productId,l.product?.name??'Chưa có tên',l.product?.unit??'',l.quantity,fmt(Number(l.unitPrice)),fmt(Number(l.discountVnd)),formatOrderMoney(o.totals.lineAmounts[i])])text('td',v,row);});
 for(const [label,value,note] of orderSummary(o)){
  const row=text('p',label+': '+formatOrderMoney(value)+(note?' · '+note:''));
  if(label==='Tổng thanh toán')row.className='total';
 }
 const sign=d.createElement('div');sign.className='sign';d.body.append(sign);for(const v of ['Người lập','Đại diện đối tác','Người duyệt']){const box=d.createElement('div');sign.append(box);text('strong',v,box);text('p','(Ký, ghi rõ họ tên)',box);}
 void printWhenReady(w);
}
