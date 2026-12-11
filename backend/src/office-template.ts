import JSZip from 'jszip';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const X='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const dots=/^(?:\.{2,}|…+)$/u;
type Field={key:string;label:string;locator:string;required:boolean;hint?:string;marker?:string};
type Slot={field:Field;write:(value:string|number)=>void};
const elements=(n:any,ns:string,tag:string):any[]=>Array.from(n.getElementsByTagNameNS(ns,tag));
function parse(s:string){if(/<!DOCTYPE|<!ENTITY/i.test(s))throw new Error('XML không an toàn');return new DOMParser({onError:(level)=>{if(level!=='warning')throw new Error('XML không hợp lệ')}}).parseFromString(s,'application/xml')}
function attr(n:any,ns:string,k:string){return n?.getAttributeNS(ns,k)||''}
export const quotationTemplateLimit=50*1024*1024;
const markerPattern=/^\{\{([\p{L}\p{N}_ .-]{1,64})\}\}$/u;
async function inspect(data:Buffer,format:string,quote=false){
 const limit=quote?quotationTemplateLimit:1048576;
 if(data.length>limit||data.length<4||data.readUInt32LE(0)!==0x04034b50)throw new Error('Tệp Office không hợp lệ hoặc vượt '+(quote?'50':'1')+' MiB');
 if(format!=='docx'&&format!=='xlsx')throw new Error('Định dạng không hỗ trợ');
 // Bound declared expanded size before inflating. Reject ZIP64, encrypted entries and malformed central directory.
 let end=-1;for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(data.readUInt32LE(i)===0x06054b50&&i+22+data.readUInt16LE(i+20)===data.length){end=i;break}
 if(end<0||data.readUInt16LE(end+4)||data.readUInt16LE(end+6))throw new Error('ZIP không hợp lệ');
 const count=data.readUInt16LE(end+10),size=data.readUInt32LE(end+12);let p=data.readUInt32LE(end+16),total=0,xmlTotal=0;
 if(count>(quote?2000:500)||p+size!==end)throw new Error('ZIP vượt giới hạn');
 for(let i=0;i<count;i++){
  if(p+46>end||data.readUInt32LE(p)!==0x02014b50||data.readUInt16LE(p+8)&1)throw new Error('ZIP không hỗ trợ');
  const expanded=data.readUInt32LE(p+24),nameLength=data.readUInt16LE(p+28),nameStart=p+46;
  if(nameStart+nameLength>end)throw new Error('ZIP không hợp lệ');
  total+=expanded;
  if(total>(quote?128:16)*1024*1024)throw new Error('Tệp giải nén vượt giới hạn');
  if(quote&&/\.xml$/i.test(data.toString('utf8',nameStart,nameStart+nameLength))){
   xmlTotal+=expanded;
   if(xmlTotal>16*1024*1024)throw new Error('Nội dung XML của mẫu vượt giới hạn');
  }
  p=nameStart+nameLength+data.readUInt16LE(p+30)+data.readUInt16LE(p+32);
 }
 if(p!==end)throw new Error('ZIP không hợp lệ');
 const zip=await JSZip.loadAsync(data);const paths=Object.keys(zip.files);
 if(paths.some(p=>/vbaProject|activeX|embeddings|externalLinks/i.test(p)))throw new Error('Không hỗ trợ macro, đối tượng nhúng hoặc liên kết ngoài');
 if(!zip.file('[Content_Types].xml')||!zip.file(format==='docx'?'word/document.xml':'xl/workbook.xml'))throw new Error('Sai định dạng Office');
 const docs=new Map<string,any>(),slots:Slot[]=[];
 async function xml(path:string){const f=zip.file(path);if(!f)throw new Error('Thiếu thành phần '+path);const d=parse(await f.async('string'));docs.set(path,d);return d}
 function add(locator:string,write:Slot['write'],hint?:string,marker?:string){if(slots.length>=200)throw new Error('Tối đa 200 trường');const key='field_'+(slots.length+1);slots.push({field:{key,label:'Trường '+(slots.length+1),locator,required:true,...(quote?{hint,marker}:{})},write})}
 if(format==='docx'){
  for(const path of paths.filter(p=>/^word\/(document|header\d+|footer\d+)\.xml$/.test(p)).sort()){
   const d=await xml(path),paragraphs=elements(d,W,'p');
   paragraphs.forEach((para,pi)=>{
    const texts=elements(para,W,'t');
    const paragraphMarker=quote?markerPattern.exec(texts.map(t=>t.textContent||'').join('').trim()):null;
    const context=pi?elements(paragraphs[pi-1],W,'t').map(t=>t.textContent||'').join('').trim().slice(-120):'';
    if(paragraphMarker){
     add(path+':p'+pi,v=>{texts[0].textContent=String(v);texts[0].setAttribute('xml:space','preserve');for(const t of texts.slice(1))t.textContent=''},context,paragraphMarker[1]);
     return;
    }
let group:any[]=[];let groupIndex=0;
    function flush(){if(group.length&&dots.test(group.map(t=>t.textContent||'').join('').trim())){const nodes=[...group];add(path+':p'+pi+':g'+groupIndex,v=>{nodes[0].textContent=String(v);nodes[0].setAttribute('xml:space','preserve');for(const t of nodes.slice(1))t.textContent=''},quote?(texts.slice(0,texts.indexOf(nodes[0])).map(t=>t.textContent||'').join('').trim().slice(-120)||context):undefined)}group=[];groupIndex++}
    for(const run of elements(para,W,'r')){const props=elements(run,W,'rPr')[0];const yellow=attr(props&&elements(props,W,'highlight')[0],W,'val')==='yellow';const ts=elements(run,W,'t');
     const marker=quote?markerPattern.exec(ts.map(t=>t.textContent||'').join('').trim()):null;
     if(marker){
      flush();
      add(path+':p'+pi+':r'+groupIndex++,v=>{ts[0].textContent=String(v);ts[0].setAttribute('xml:space','preserve');for(const t of ts.slice(1))t.textContent=''},
       texts.slice(0,texts.indexOf(ts[0])).map(t=>t.textContent||'').join('').trim().slice(-120)||context,marker[1]);
      continue;
     }
     if(yellow&&ts.length&&ts.every(t=>/^[. …]+$/u.test(t.textContent||'')))group.push(...ts);else flush()}flush()
   })
  }
 }else{
  const styles=await xml('xl/styles.xml'),fills=elements(elements(styles,X,'fills')[0],X,'fill'),xfs=elements(elements(styles,X,'cellXfs')[0],X,'xf');
  const yellow=new Set<number>();xfs.forEach((xf,i)=>{const fill=fills[Number(xf.getAttribute('fillId')||0)];const pattern=fill&&elements(fill,X,'patternFill')[0];const fg=pattern&&elements(pattern,X,'fgColor')[0];if(pattern?.getAttribute('patternType')==='solid'&&/^(FF)?FFFF00$/i.test(fg?.getAttribute('rgb')||''))yellow.add(i)});
  const shared=zip.file('xl/sharedStrings.xml')?elements(await xml('xl/sharedStrings.xml'),X,'si').map(si=>elements(si,X,'t').map(t=>t.textContent||'').join('')):[];
  for(const path of paths.filter(p=>/^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort()){
   const d=await xml(path),cells=elements(d,X,'c');
   const cellValue=(cell:any)=>{
    const type=cell.getAttribute('t'),v=elements(cell,X,'v')[0]?.textContent||'';
    return type==='s'?shared[Number(v)]:type==='inlineStr'?elements(cell,X,'t').map(t=>t.textContent||'').join(''):v;
   };
   for(const cell of cells){
    if(elements(cell,X,'f').length)continue;
    const value=(cellValue(cell)||'').trim();
    const marker=quote?markerPattern.exec(value):null;
    if(!marker&&(!yellow.has(Number(cell.getAttribute('s')||0))||!dots.test(value)))continue;
    const previous=cell.previousSibling;
    const hint=quote&&previous?.localName==='c'?(cellValue(previous)||'').trim().slice(-120):undefined;
    add(path+':'+cell.getAttribute('r'),text=>{
     for(const child of [...elements(cell,X,'v'),...elements(cell,X,'is')])child.parentNode.removeChild(child);
     if(typeof text==='number'){
      cell.setAttribute('t','n');const numeric=d.createElementNS(X,'v');numeric.textContent=String(text);cell.appendChild(numeric);
     }else{
      cell.setAttribute('t','inlineStr');
      const inline=d.createElementNS(X,'is'),t=d.createElementNS(X,'t');
      t.setAttribute('xml:space','preserve');t.textContent=text;inline.appendChild(t);cell.appendChild(inline);
     }
    },hint,marker?.[1]);
   }
  }
 }
 return {zip,docs,slots}
}
export async function detectTemplate(data:Buffer,format:string,quote=false):Promise<Field[]>{return (await inspect(data,format,quote)).slots.map(s=>s.field)}
export async function fillTemplate(data:Buffer,format:string,values:Record<string,string|number>,quote=false){const {zip,docs,slots}=await inspect(data,format,quote);if(!slots.length)throw new Error('Không có trường hỗ trợ');for(const s of slots){const v=values[s.field.key];if(!(quote&&typeof v==='number'&&Number.isFinite(v))&&(typeof v!=='string'||v.length>5000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v)))throw new Error('Giá trị không hợp lệ: '+s.field.key);s.write(v)}for(const [path,d] of docs)zip.file(path,new XMLSerializer().serializeToString(d));return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})}
