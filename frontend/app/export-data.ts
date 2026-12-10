'use client';
import {applyPrintStyle,printFont,printWhenReady} from './print-style';
type Cell=string|number|null|undefined;
export function save(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function safe(v:Cell){const s=String(v??'');return typeof v==='string'&&/^[\s\u0000-\u001f]*[=+\-@]/.test(s)&&! /^-?\d+(\.\d+)?$/.test(s)?"'"+s:s;}
export function csv(name:string,rows:Cell[][]){save(name+'.csv',new Blob(['\ufeff'+rows.map(r=>r.map(v=>'"'+safe(v).replace(/"/g,'""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));}
export async function excel(name:string,rows:Cell[][]){const {Workbook}=await import('exceljs');const wb=new Workbook();const ws=wb.addWorksheet('Báo cáo');for(const r of rows)ws.addRow(r.map(v=>v??null));ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF164A80'}};ws.columns.forEach((c,i)=>{c.width=i===0?36:22});ws.views=[{state:'frozen',ySplit:1}];const b=await wb.xlsx.writeBuffer();save(name+'.xlsx',new Blob([new Uint8Array(b)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));}
export function printReport(name:string,rows:Cell[][]){
 const popup=window.open('','_blank');
 if(!popup)throw new Error('Vui lòng cho phép mở cửa sổ in');
 const doc=popup.document;
 doc.title=name;
 applyPrintStyle(doc,`@page{size:A4 landscape;margin:12mm}
  body{margin:0;font:10pt/1.35 ${printFont};color:#123454}
  table{border-collapse:collapse;width:100%;table-layout:fixed}
  td,th{border:1px solid #bbb;padding:4px;overflow-wrap:anywhere;text-align:left}
  th{background:#edf4fb;print-color-adjust:exact}
  thead{display:table-header-group}tr{break-inside:avoid}`);
 const heading=doc.createElement('h2');
 heading.textContent='PHAT DECORS — '+name;
 const table=doc.createElement('table'),head=table.createTHead(),body=table.createTBody();
 rows.forEach((row,index)=>{
  const tr=(index===0?head:body).insertRow();
  for(const value of row){
   const cell=doc.createElement(index===0?'th':'td');
   cell.textContent=String(value??'');tr.append(cell);
  }
 });
 doc.body.append(heading,table);
 void printWhenReady(popup);
}
