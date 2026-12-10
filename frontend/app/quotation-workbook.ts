'use client';

import type {Cell,Worksheet} from 'exceljs';
import {save} from './export-data';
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
 td.style.fontFamily=font?.name||'Times New Roman';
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
  const {sheet,images,last}=await workbookFor(data,fields);
  if(popup.closed)return;
  const doc=popup.document;doc.title='Báo giá '+fields.code;
  doc.documentElement.lang='vi';
  const style=doc.createElement('style');
  style.textContent=`
   @page{size:A4 portrait;margin:9mm}
   body{margin:auto;color:#111;max-width:192mm;font-family:"Times New Roman",serif}
   table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0}
   thead{display:table-header-group}
   @media print{body{width:192mm;max-width:none;margin:0}.quote-title{break-after:avoid}}
   td{padding:3px;vertical-align:middle;white-space:pre-line;overflow-wrap:anywhere;box-sizing:border-box}
   tr{break-inside:avoid}img{display:block;object-fit:contain;margin:auto}.logo{width:90px;height:90px}.product{width:42px;height:42px}
   .logo-slot{padding:0;text-align:center}@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  `;
  doc.head.append(style);

  const weights=Array.from({length:9},(_,i)=>sheet.getColumn(i+1).width??10), total=weights.reduce((a,b)=>a+b,0);
  function table(){
   const result=doc.createElement('table'),cols=doc.createElement('colgroup');
   for(const weight of weights){const col=doc.createElement('col');col.style.width=(weight*100/total)+'%';cols.append(col)}
   result.append(cols);doc.body.append(result);return result;
  }
  const heading=table().createTBody(),itemTable=table(),itemHead=itemTable.createTHead(),items=itemTable.createTBody(),tailTable=table().createTBody();
  const tailStart=last-18;
  const merges=new Map<string,{colSpan:number;rowSpan:number}>();
  const covered=new Set<string>();
  for(const span of [...sheet.model.merges,'A1:B5']){
   const [a,b]=span.split(':').map(address=>sheet.getCell(address));
   const r1=Number(a.row),r2=Number(b.row),c1=Number(a.col),c2=Number(b.col);
   merges.set(r1+':'+c1,{colSpan:c2-c1+1,rowSpan:r2-r1+1});
   for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)if(r!==r1||c!==c1)covered.add(r+':'+c);
  }
  for(let r=1;r<=last;r++){
   const row=sheet.getRow(r);if(row.hidden)continue;
   const section=r<16?heading:r===16?itemHead:r<tailStart?items:tailTable;
   const tr=section.insertRow();tr.style.height=(row.height??14)+'pt';
   if(r===7)tr.className='quote-title';
   for(let c=1;c<=9;c++){
    const key=r+':'+c;if(covered.has(key))continue;
    const td=printCell(doc,row.getCell(c),r,c,images);
    const merge=merges.get(key);if(merge){td.colSpan=merge.colSpan;td.rowSpan=merge.rowSpan}
    tr.append(td);
   }
  }
  await Promise.all(Array.from(doc.images).map(image=>image.decode().catch(()=>{})));
  if(!popup.closed){popup.focus();popup.print()}
 }catch(e){popup.close();throw e}
}
