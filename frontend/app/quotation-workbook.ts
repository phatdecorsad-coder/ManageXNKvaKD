'use client';

import type {Cell,Worksheet} from 'exceljs';
import {save} from './export-data';
import {applyPrintStyle,printFont,printWhenReady} from './print-style';
import type {OrderFinancials} from './order-financials';

export type QuoteLine = {id:string;description:string;manufacturer:string};
type QuoteDefaults = {
 title:string;intro:string;section:string;serviceLife:string;notes:string;about:string;
 terms:string;signature:string;customerSignature:string;companyName:string;taxCode:string;companyAddress:string;companyContact:string;
};
export type QuoteFields = QuoteDefaults & {
 customer:string;address:string;contact:string;code:string;date:string;staff:string;phone:string;validity:string;
 configuration:string;panelCount:string;watts:string;sunHours:string;efficiency:string;lines:QuoteLine[];
};
export type QuoteData = OrderFinancials & {
 code:string;currency:string;exchangeRate:string;createdAt:string;discountTotal:string;grossTotal:string;grossLines:string[];
 partner:{name:string;address?:string;phone?:string;email?:string};
 company:{name?:string;taxCode?:string;address?:string;phone?:string;email?:string;logo?:string};
 lines:{id:string;quantity:string;unitPrice:string;discountVnd:string;product:{name:string;sku:string;origin?:string;unit?:string;imageUrl?:string}}[];
 defaults:QuoteDefaults;fields:QuoteFields|null;
};
export function initialQuote(data:QuoteData):QuoteFields{
 const {company,partner,defaults}=data;
 const defaultsForOrder={
  ...defaults,
  companyName:company.name||defaults.companyName,
  taxCode:company.taxCode||defaults.taxCode,
  companyAddress:company.address||defaults.companyAddress,
  companyContact:[company.phone,company.email].filter(Boolean).join(' | ')||defaults.companyContact,
  customer:partner.name,address:partner.address??'',contact:[partner.phone,partner.email].filter(Boolean).join(' · '),
  code:data.code,date:new Date(Date.parse(data.createdAt)+25200000).toISOString().slice(0,10),
  staff:'',phone:'',validity:'10 ngày',configuration:'',panelCount:'',watts:'630',sunHours:'4.5',efficiency:'90',
 };
 const saved=new Map(data.fields?.lines.map(line=>[line.id,line])??[]);
 return {...defaultsForOrder,...data.fields,lines:data.lines.map(line=>saved.get(line.id)??{id:line.id,description:'',manufacturer:''})};
}
const decimals=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:4});
const value=(s:string)=>s&&Number.isFinite(Number(s))?(Math.abs(Number(s))<1e13?Number(s):s):null;
const asDate=(s:string)=>s.split('-').reverse().join('/');
const validImage=(image:string|undefined)=>image&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(image);

function makeRoom(sheet:Worksheet,extra:number){
 if(!extra)return;
 const merges=sheet.model.merges.filter(range=>Number(range.match(/\d+/)?.[0])>=34);
 const rowHeights=Array.from({length:19},(_,i)=>sheet.getRow(34+i).height);
 for(const range of merges)sheet.unMergeCells(range);
 sheet.spliceRows(34,0,...Array.from({length:extra},()=>[]));
 const shift=(address:string)=>address.replace(/\d+/g,r=>String(Number(r)+extra));
 for(const range of merges)sheet.mergeCells(shift(range));
 rowHeights.forEach((height,i)=>{sheet.getRow(34+extra+i).height=height});
 const style=Array.from({length:9},(_,i)=>sheet.getRow(18).getCell(i+1).style);
 for(let r=34;r<34+extra;r++)style.forEach((cell,i)=>{sheet.getRow(r).getCell(i+1).style={...cell}});
}

async function workbookFor(data:QuoteData,f:QuoteFields){
 const [{Workbook},template]=await Promise.all([import('exceljs'),fetch('/pdc-quotation-template.xlsx')]);
 if(!template.ok)throw new Error('Không tải được mẫu báo giá Excel.');
 const wb=new Workbook();
 await wb.xlsx.load(await template.arrayBuffer());
 const sheet=wb.worksheets[0],extra=Math.max(0,data.lines.length-16);
 makeRoom(sheet,extra);
 wb.creator=f.companyName;
 const set=(address:string,v:string|number|null)=>{sheet.getCell(address).value=v};
 const tail=(c:string,r:number)=>c+(r+extra);
 const setTail=(c:string,r:number,v:string|number|null)=>set(tail(c,r),v);
 set('C1',f.companyName);set('D2',f.taxCode?'Mã số thuế: '+f.taxCode:'');
 set('D3',f.companyAddress);set('D4',f.companyContact);
 set('A7',f.title);sheet.getCell('A7').alignment={horizontal:'center',vertical:'middle',wrapText:true};sheet.mergeCells('A8:I8');set('A8',f.configuration);
 set('C10',f.customer);set('C11',f.address);set('C12',f.contact);
 set('H10',f.code);set('H11',asDate(f.date));set('H12',f.staff);set('H13',f.phone);set('H14',f.validity);
 set('A15',f.intro+(data.currency!=='VND'?'\nĐơn giá: '+data.currency+' · Tỷ giá: '+data.exchangeRate+' VND · Thành tiền: VND.':''));
 set('A17',f.section);
 const images=new Map<string,string>();
 const companyLogo=validImage(data.company.logo)?data.company.logo!:'/pdc-quotation-logo.png';
 const logo=await fetch(companyLogo);
 if(!logo.ok)throw new Error('Không tải được logo báo giá.');
 const imageId=wb.addImage({buffer:await logo.arrayBuffer() as unknown as import('exceljs').Buffer,
  extension:companyLogo.startsWith('data:image/jpeg')?'jpeg':'png'});
 sheet.addImage(imageId,{tl:{col:.12,row:.12},ext:{width:96,height:96},editAs:'oneCell'});
 images.set('A1',companyLogo);
 const descriptions=new Map(f.lines.map(line=>[line.id,line]));
 data.lines.forEach((line,i)=>{
  const row=i+18,p=line.product,override=descriptions.get(line.id);
  const description=override?.description||p.name;
  [i+1,p.sku,description,override?.manufacturer||p.origin||'',null,p.unit??'',value(line.quantity),value(line.unitPrice),
   value(data.grossLines[i])].forEach((v,j)=>{sheet.getRow(row).getCell(j+1).value=v});
  sheet.getCell('C'+row).alignment={...sheet.getCell('C'+row).alignment,wrapText:true};
  sheet.getCell('G'+row).numFmt='#,##0.####';
  sheet.getCell('H'+row).numFmt='#,##0.####';
  sheet.getCell('I'+row).numFmt='#,##0.00';
  const image=p.imageUrl;
  if(validImage(image)){
   const id=wb.addImage({base64:image!,extension:image!.startsWith('data:image/jpeg')?'jpeg':'png'});
   sheet.addImage(id,{tl:{col:4.05,row:row-0.94},ext:{width:42,height:42},editAs:'oneCell'});
   images.set('E'+row,image!);
  }
  const discount=Number(line.discountVnd);
  if(discount>0)sheet.getCell('H'+row).note='Giảm giá dòng: '+decimals.format(line.discountVnd as unknown as number)+' VND';
  const textLines=description.split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/38)),0);
  sheet.getRow(row).height=Math.min(350,Math.max(image?39:29,textLines*12+6));
 });
 // Keep default row locations for up to sixteen items, with compact unused slots.
 for(let row=18+data.lines.length;row<=33;row++)sheet.getRow(row).hidden=true;
 const watts=Number(f.watts),hours=Number(f.sunHours),efficiency=Number(f.efficiency)/100;
 const capacity=Number(f.panelCount)*watts/1000,daily=capacity*hours*efficiency;
 for(const [row,v] of [[36,watts],[37,hours],[38,efficiency],[39,capacity],[40,daily],[41,daily*30],[42,daily*365]])
  setTail('D',row,v>0?Number(v.toFixed(4)):null);
 setTail('I',35,value(data.grossTotal));setTail('I',36,value(data.discountTotal));
 setTail('I',37,value(data.totals.preTaxTotal));setTail('I',38,Number(data.orderTaxRate)/100);
 setTail('I',39,value(data.totals.orderTaxAmount));setTail('I',40,value(data.totals.payableTotal));
 for(const row of [35,36,37,39,40])sheet.getCell(tail('I',row)).numFmt='#,##0.00" đ"';
 sheet.getCell(tail('I',38)).numFmt='0.####%';
 if(data.orderTaxNote)sheet.getCell(tail('I',39)).note=data.orderTaxNote;
 const charges=data.otherCharges.map(c=>c.name+': '+decimals.format(c.amountVnd as unknown as number)+' đ'+(c.note?' ('+c.note+')':''));
 if(charges.length)setTail('F',37,'Tổng trước VAT (gồm khoản cộng)');
 const financeNotes=[charges.length?'Khoản cộng: '+charges.join(' · '):'',data.orderTaxNote?'Ghi chú thuế: '+data.orderTaxNote:''].filter(Boolean);
 if(financeNotes.length){
  const notes=financeNotes.join('\n');
  sheet.mergeCells(tail('A',49)+':'+tail('I',49));
  setTail('A',49,notes);
  sheet.getCell(tail('A',49)).alignment={wrapText:true,vertical:'middle'};
  sheet.getRow(49+extra).height=Math.min(350,Math.max(24,Math.ceil(notes.length/95)*13+13));
 }
 setTail('F',41,f.serviceLife);setTail('A',44,f.notes);setTail('A',46,f.about);setTail('A',48,f.terms);
 setTail('A',51,f.signature);setTail('F',51,f.customerSignature);
 for(const [r,text] of [[44,f.notes],[46,f.about],[48,f.terms]] as const){
  const lines=text.split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/100)),0);
  const row=sheet.getRow(r+extra);
  row.height=Math.min(350,Math.max(row.height??0,lines*13+7));
 }
 sheet.pageSetup={...sheet.pageSetup,paperSize:9,orientation:'portrait',printArea:'A1:I'+(52+extra),
  fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,showGridLines:false};
 return {wb,sheet,images,last:52+extra};
}

export async function exportQuotationExcel(data:QuoteData,fields:QuoteFields){
 const {wb}=await workbookFor(data,fields);
 const bytes=await wb.xlsx.writeBuffer();
 save('Bao-gia-'+fields.code.replace(/[\\/:*?"<>|]/g,'-')+'.xlsx',new Blob([new Uint8Array(bytes)],{
  type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 }));
}

function color(value:{argb?:string;theme?:number}|undefined){
 if(value?.argb&&/^[a-f\d]{8}$/i.test(value.argb))return '#'+value.argb.slice(2);
 if(value?.theme===0)return '#fff';
 if(value?.theme===1)return '#111';
 return undefined;
}

function printCell(doc:Document,cell:Cell,row:number,column:number,images:Map<string,string>){
 const td=doc.createElement('td');
 const {font,alignment,fill,border}=cell;
 td.style.fontSize=(font?.size||10)+'pt';
 if(font?.bold)td.style.fontWeight='bold';
 if(font?.italic)td.style.fontStyle='italic';
 const ink=color(font?.color);if(ink)td.style.color=ink;
 if(fill?.type==='pattern'){const background=color(fill.fgColor);if(background)td.style.backgroundColor=background}
 for(const side of ['top','right','bottom','left'] as const){
  const edge=border?.[side];
  if(edge?.style)td.style.setProperty('border-'+side,(edge.style==='medium'?'1.25':'0.6')+'px solid '+(color(edge.color)??'#232323'));
 }
 if(alignment?.horizontal==='center'||alignment?.horizontal==='right')td.style.textAlign=alignment.horizontal;
 else if(typeof cell.value==='number')td.style.textAlign='right';
 if(alignment?.vertical==='top'||alignment?.vertical==='bottom')td.style.verticalAlign=alignment.vertical;
 const img=images.get(cell.address);
 if(img){const image=doc.createElement('img');image.src=new URL(img,window.location.href).href;image.alt='';image.className=row===1?'logo':'product';td.append(image)}
 if(cell.value!==null&&cell.value!==undefined){
  let output=cell.text;
  if(typeof cell.value==='number')output=cell.numFmt?.includes('%')
   ?decimals.format(cell.value*100)+'%':decimals.format(cell.value)+(cell.numFmt?.includes('đ')?' đ':'');
  td.append(doc.createTextNode(output));
 }
 if(row===1&&column===1)td.classList.add('logo-slot');
 return td;
}

export async function printQuotation(data:QuoteData,fields:QuoteFields){
 const popup=window.open('','_blank');
 if(!popup)throw new Error('Hãy cho phép mở cửa sổ để in báo giá.');
 try{
  const {sheet,images}=await workbookFor(data,fields);
  if(popup.closed)return;
  const doc=popup.document;doc.title='Báo giá '+fields.code;
  applyPrintStyle(doc,`
   @page {size:A4 portrait;margin:10mm}
   body {max-width:190mm;margin:auto;color:#111;font:10pt ${printFont};line-height:1.28}
   p {margin:0 0 6pt;white-space:pre-line;overflow-wrap:break-word}
   header {display:grid;grid-template-columns:30mm 1fr;align-items:center;gap:6mm}
   header img {max-width:100%;max-height:22mm;object-fit:contain}
   header strong {font-size:12pt}
   header p {margin:2pt 0}
   h1 {font-size:17pt;color:#a92318;text-align:center;margin:8pt 0 6pt;break-after:avoid}
   h2 {font-size:11pt;margin:7pt 0 4pt;break-after:avoid}
   .customer {display:grid;grid-template-columns:1.3fr 1fr;gap:6mm;margin-bottom:6pt;break-inside:avoid}
   dl {display:grid;grid-template-columns:max-content minmax(0,1fr);gap:2pt 6pt;margin:0}
   dt {font-weight:bold;color:#982217}
   dd {margin:0;overflow-wrap:anywhere}
   .items {border-collapse:collapse;width:100%;table-layout:fixed}
   .items thead {display:table-header-group}
   .items th,.items td {border:1px solid #403b37;padding:3pt;vertical-align:middle;white-space:pre-line;overflow-wrap:anywhere;box-sizing:border-box}
   .items td {font-size:8pt!important}
   .items th {background:#982217;color:#fff;font-size:8pt;overflow-wrap:normal}
   .items tr {break-inside:avoid}
   .items td:nth-child(n+7) {white-space:nowrap;overflow-wrap:normal;text-align:right;font-variant-numeric:tabular-nums}
   .product {display:block;width:100%;height:11mm;object-fit:contain;margin:auto}
   .summary {display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin:8pt 0;break-inside:avoid}
   .money {width:100%;border-collapse:collapse}
   .money th,.money td {padding:3pt 4pt;border-bottom:1px solid #ded4cf}
   .money th {text-align:left}
   .money td {text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
   .money tr:last-child {background:#982217;color:#fff;font-weight:bold}
   .signatures {display:grid;grid-template-columns:1fr 1fr;text-align:center;gap:8mm;margin-top:10pt;break-inside:avoid}
   @media print {*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  `);
  function element<K extends keyof HTMLElementTagNameMap>(tag:K,parent:HTMLElement,text=''){
   const node=doc.createElement(tag);
   if(text)node.textContent=text;
   parent.append(node);return node;
  }
  function details(parent:HTMLElement,values:[string,string][]){
   const list=element('dl',parent);
   for(const [label,value] of values)if(value){element('dt',list,label);element('dd',list,value);}
  }
  const header=element('header',doc.body),logo=element('img',header);
  logo.src=new URL(images.get('A1')??'/pdc-quotation-logo.png',window.location.href).href;
  logo.alt='';
  const company=element('div',header);
  element('strong',company,fields.companyName);
  if(fields.taxCode)element('p',company,'Mã số thuế: '+fields.taxCode);
  if(fields.companyAddress)element('p',company,fields.companyAddress);
  if(fields.companyContact)element('p',company,fields.companyContact);
  element('h1',doc.body,fields.title);
  if(fields.configuration)element('p',doc.body,fields.configuration);
  const info=element('section',doc.body);info.className='customer';
  details(info,[['Khách hàng',fields.customer],['Địa chỉ lắp đặt',fields.address],['Liên hệ',fields.contact]]);
  details(info,[['Mã báo giá',fields.code],['Ngày lập',asDate(fields.date)],['Người báo giá',fields.staff],['SĐT',fields.phone],['Hiệu lực',fields.validity]]);
  element('p',doc.body,fields.intro);
  if(data.currency!=='VND')element('p',doc.body,'Đơn giá: '+data.currency+' · Tỷ giá: '+data.exchangeRate+' VND · Thành tiền: VND');
  if(fields.section)element('h2',doc.body,fields.section);
  const itemTable=element('table',doc.body);itemTable.className='items';
  const cols=element('colgroup',itemTable);
  for(const width of [5,10,27,10,8,6,6,14,14])element('col',cols).style.width=width+'%';
  const head=itemTable.createTHead().insertRow();
  for(const label of ['STT','Mã SP','Hạng mục / Quy cách','Hãng SX','Hình ảnh','ĐVT','SL','Đơn giá','Thành tiền'])element('th',head,label);
  const rows=itemTable.createTBody();
  for(let r=18;r<18+data.lines.length;r++){
   const tr=rows.insertRow();
   for(let c=1;c<=9;c++)tr.append(printCell(doc,sheet.getRow(r).getCell(c),r,c,images));
  }
  const summary=element('section',doc.body);summary.className='summary';
  const specifications=element('div',summary);
  const capacity=Number(fields.panelCount)*Number(fields.watts)/1000;
  const daily=capacity*Number(fields.sunHours)*Number(fields.efficiency)/100;
  details(specifications,[['Công suất mỗi tấm',fields.watts?fields.watts+' Wp':''],
   ['Giờ nắng đỉnh',fields.sunHours?fields.sunHours+' giờ/ngày':''],['Hiệu suất',fields.efficiency?fields.efficiency+'%':''],
   ['Công suất dàn pin',capacity>0?decimals.format(capacity)+' kWp':''],
   ['Sản lượng ước tính',daily>0?decimals.format(daily)+' kWh/ngày':'']]);
  const totals=element('table',summary);totals.className='money';
  for(const [label,amount] of [
   ['Cộng tiền hàng',data.grossTotal],['Chiết khấu',data.discountTotal],['Khoản cộng',data.totals.otherChargesTotal],
   ['Tổng trước VAT',data.totals.preTaxTotal],['Tiền VAT ('+data.orderTaxRate+'%)',data.totals.orderTaxAmount],['Tổng thanh toán',data.totals.payableTotal],
  ]){
   const tr=totals.insertRow();
   element('th',tr,label);element('td',tr,decimals.format(Number(amount))+' đ');
  }
  if(fields.serviceLife)element('p',doc.body,fields.serviceLife);
  if(data.otherCharges.length)element('p',doc.body,'Khoản cộng: '+data.otherCharges.map(charge=>charge.name+' '+decimals.format(Number(charge.amountVnd))+' đ'+(charge.note?' ('+charge.note+')':'')).join(' · '));
  if(data.orderTaxNote)element('p',doc.body,'Ghi chú thuế: '+data.orderTaxNote);
  for(const [label,value] of [['Ghi chú',fields.notes],['Thông tin doanh nghiệp',fields.about],['Điều khoản và thanh toán',fields.terms]]){
   if(value){element('h2',doc.body,label);element('p',doc.body,value);}
  }
  const signatures=element('section',doc.body);signatures.className='signatures';
  element('p',signatures,fields.signature);element('p',signatures,fields.customerSignature);
  await printWhenReady(popup);
 }catch(e){popup.close();throw e}
}
