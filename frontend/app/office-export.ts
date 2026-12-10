'use client';

import type {Content,TDocumentDefinitions} from 'pdfmake/interfaces';
import {request} from './api-client';
import {save} from './export-data';
import {serifFonts} from './print-style';

export type OfficeFormat = 'pdf'|'xlsx'|'docx';
type Cell = string|number;
export type OfficeReport = {
 filename:string;
 title:string;
 details:string[];
 columns:string[];
 rows:Cell[][];
 notes?:string[];
 signatures?:[string,string];
 landscape?:boolean;
 widths?:number[];
 totalRow?:boolean;
};
type Logo={data:string;width:number;height:number;type:'jpeg'|'png'};
type Company={name:string;address?:string;taxCode?:string;logo?:string};
const brandColor='164A80';

function readImage(blob:Blob):Promise<string>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(new Error('Không thể đọc logo công ty'));
  reader.readAsDataURL(blob);
 });
}

async function companyBrand(token:string){
 const settings=await request<{value:Company}|null>('settings/company',token).catch(error=>{
  // Nest responds with an empty body when the company setting has not been created.
  if(error instanceof SyntaxError)return null;
  throw error;
 });
 const company=settings?.value;
 const configured=company?.logo;
 const valid=configured&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(configured);
 let data:string;
 if(valid){
  data=configured;
 }else{
  const fallback=await fetch('/phat-decors-logo.png');
  if(!fallback.ok)throw new Error('Không thể tải logo PHAT DECORS');
  data=await readImage(await fallback.blob());
 }
 const image=new Image();
 image.src=data;
 await image.decode();
 const scale=Math.min(110/image.naturalWidth,48/image.naturalHeight);
 const logo:Logo={data,width:Math.round(image.naturalWidth*scale),height:Math.round(image.naturalHeight*scale),type:data.startsWith('data:image/jpeg')?'jpeg':'png'};
 return {
  name:company?.name?.trim()||'CÔNG TY TNHH TMDV PHAT DECORS',
  contact:[company?.taxCode?'MST '+company.taxCode:'',company?.address].filter(Boolean).join(' · '),
  logo,
 };
}
type Brand=Awaited<ReturnType<typeof companyBrand>>;

const numbers=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const display=(v:Cell)=>typeof v==='number'?numbers.format(v):v;
export function reportMoney(value:string):Cell{
 const n=Number(value);
 if(Number.isFinite(n)&&Math.abs(n)<1e13)return n;
 // Keep large Decimal values as text to avoid losing cents in spreadsheets.
 return numbers.format(value as unknown as number);
}

async function exportPdf(report:OfficeReport,brand:Brand){
 const fontNames=serifFonts;
 const [pdf,files]=await Promise.all([import('pdfmake/build/pdfmake'),Promise.all(fontNames.map(async name=>{
  const response=await fetch('/fonts/'+name);
  if(!response.ok)throw new Error('Không tải được phông chữ PDF');
  return [name,(await readImage(await response.blob())).split(',')[1]] as const;
 }))]);
 const [normal,bold,italics,bolditalics]=fontNames;
 const usableWidth=(report.landscape?841.89:595.28)-64-16*(report.columns.length-1)-2;
 const totalWidth=report.widths?.reduce((sum,value)=>sum+value,0);
 const widths=totalWidth?report.widths!.map(width=>usableWidth*width/totalWidth):report.columns.map(()=>'*');
 const heading:Content=[
  {columns:[{image:brand.logo.data,fit:[75,38],width:85},{stack:[{text:brand.name,bold:true,fontSize:13},brand.contact],margin:[0,5,0,0]}],margin:[0,0,0,14]},
  {text:report.title,bold:true,fontSize:17,color:'#'+brandColor,alignment:'center',margin:[0,0,0,7]},
  ...report.details.map(text=>({text,margin:[0,0,0,4] as [number,number,number,number]})),
 ];
 const columns=report.columns.map(text=>({text,bold:true,color:'#ffffff',fillColor:'#'+brandColor}));
 const cells=report.rows.map((row,index)=>row.map(value=>({
  text:display(value).normalize('NFC'),bold:!!report.totalRow&&index===report.rows.length-1,
  alignment:typeof value==='number'?'right' as const:'left' as const,
 })));
 const content:Content=[
  heading,
  {table:{headerRows:1,widths:widths,body:[columns,...cells],dontBreakRows:true},layout:'lightHorizontalLines',margin:[0,8,0,8]},
  ...(report.notes??[]).map(text=>({text,italics:true,margin:[0,0,0,4] as [number,number,number,number]})),
 ];
 if(report.signatures)content.push({columns:report.signatures.map(text=>({text,alignment:'center' as const,bold:true})),margin:[0,19,0,28],unbreakable:true});
 const definition:TDocumentDefinitions={
  info:{title:report.title,author:brand.name},pageSize:'A4',pageOrientation:report.landscape?'landscape':'portrait',
  pageMargins:[32,30,32,32],defaultStyle:{font:'LiberationSerif',fontSize:9,color:'#172d43'},
  content,footer:(page,total)=>({text:page+' / '+total,alignment:'right',margin:[0,5,32,0],fontSize:8}),
 };
 const result=pdf.createPdf(definition,undefined,{LiberationSerif:{normal,bold,italics,bolditalics}},Object.fromEntries(files));
 const blob=await new Promise<Blob>(resolve=>result.getBlob(resolve));
 save(report.filename+'.pdf',blob);
}

async function exportExcel(report:OfficeReport,brand:Brand){
 const {Workbook}=await import('exceljs');
 const wb=new Workbook();
 wb.creator=brand.name;
 const ws=wb.addWorksheet('Báo cáo');
 const count=report.columns.length;
 const logoCol=1;
 for(let row=1;row<=2;row++){
  if(count>logoCol+1)ws.mergeCells(row,logoCol+1,row,count);
  ws.getRow(row).height=24;
 }
 const name=ws.getCell(1,logoCol+1);
 name.value=brand.name;name.font={bold:true,size:14,color:{argb:'FF'+brandColor}};
 name.alignment={vertical:'middle',wrapText:true};
 ws.getCell(2,logoCol+1).value=brand.contact;
 ws.getCell(2,logoCol+1).alignment={vertical:'middle',wrapText:true};
 const logoId=wb.addImage({base64:brand.logo.data,extension:brand.logo.type});
 const scale=0.72;
 ws.addImage(logoId,{tl:{col:0.015,row:0.035},ext:{width:brand.logo.width*scale,height:brand.logo.height*scale},editAs:'oneCell'});
 function banner(value:string,bold=false){
  const row=ws.addRow([value]);
  if(count>1)ws.mergeCells(row.number,1,row.number,count);
  row.getCell(1).alignment={vertical:'middle',wrapText:true};
  row.getCell(1).font={bold,size:bold?15:11,color:{argb:'FF'+brandColor}};
  row.height=bold?25:20;
 }
 banner(report.title,true);
 report.details.forEach(text=>banner(text));
 const header=ws.addRow(report.columns);
 header.height=24;
 header.eachCell(cell=>{
  cell.font={bold:true,color:{argb:'FFFFFFFF'}};
  cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+brandColor}};
  cell.alignment={wrapText:true,vertical:'middle'};
 });
 for(const [index,values] of report.rows.entries()){
  const row=ws.addRow(values);
  row.height=report.landscape?38:24;
  row.eachCell(cell=>{
   cell.alignment={wrapText:true,vertical:'middle'};
   if(typeof cell.value==='number')cell.numFmt='#,##0.##';
   if(report.totalRow&&index===report.rows.length-1)cell.font={bold:true};
   if(index%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEEF4FA'}};
  });
 }
 for(const note of report.notes??[])banner(note);
 if(report.signatures)for(const signature of report.signatures)banner(signature);
 ws.columns.forEach((column,index)=>{column.width=report.widths?Math.max(12,report.widths[index]*1.25):count===2?(index===0?34:38):19});
 ws.views=[{state:'frozen',ySplit:header.number}];
 ws.pageSetup={paperSize:9,orientation:report.landscape?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:header.number+':'+header.number};
 const buffer=await wb.xlsx.writeBuffer();
 save(report.filename+'.xlsx',new Blob([new Uint8Array(buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
}

async function exportDocx(report:OfficeReport,brand:Brand){
 const {Document,Packer,ImageRun,Paragraph,TextRun,Table,TableRow,TableCell,WidthType,PageOrientation,AlignmentType}=await import('docx');
 const logoBytes=Uint8Array.from(atob(brand.logo.data.split(',')[1]),char=>char.charCodeAt(0));
 const center=AlignmentType.CENTER;
 const text=(value:string,bold=false,size=20,align?:typeof center)=>new Paragraph({
  alignment:align,spacing:{after:80},children:[new TextRun({text:value,bold,size,font:'Times New Roman'})],
 });
 const row=(values:Cell[],header=false,total=false)=>new TableRow({
  tableHeader:header,cantSplit:true,children:values.map((value,index)=>new TableCell({
   ...(report.widths?{width:{size:report.widths[index],type:WidthType.PERCENTAGE}}:{}),
   shading:header?{fill:'DFEBF7'}:undefined,
   children:[text(display(value),header||total,17)],
  })),
 });
 const document=new Document({title:report.title,creator:brand.name,sections:[{
  properties:{page:{
   size:{width:11906,height:16838,orientation:report.landscape?PageOrientation.LANDSCAPE:PageOrientation.PORTRAIT},
   margin:{top:720,right:720,bottom:720,left:720},
  }},
  children:[
   new Paragraph({alignment:center,children:[new ImageRun({
    data:logoBytes,type:brand.logo.type==='jpeg'?'jpg':'png',transformation:{width:brand.logo.width,height:brand.logo.height},
   })]}),
   text(brand.name,true,27,center),text(brand.contact,false,20,center),text(report.title,true,30,center),
   ...report.details.map(value=>text(value)),
   new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[
    row(report.columns,true),...report.rows.map((values,index)=>row(values,false,!!report.totalRow&&index===report.rows.length-1)),
   ]}),
   ...(report.notes??[]).map(note=>text(note)),
   ...(report.signatures?[new Paragraph(''),text(report.signatures.join('                          '),true,20,center)]:[]),
  ],
 }]});
 save(report.filename+'.docx',await Packer.toBlob(document));
}

export async function officeExport(token:string,report:OfficeReport,format:OfficeFormat){
 const brand=await companyBrand(token);
 if(format==='pdf')await exportPdf(report,brand);
 else if(format==='xlsx')await exportExcel(report,brand);
 else await exportDocx(report,brand);
}
