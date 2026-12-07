import JSZip from 'jszip';
import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const X='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const dots=/^(?:\.{2,}|…+)$/u;
type Field={key:string;label:string;locator:string;required:boolean};
type Slot={field:Field;write:(value:string)=>void};
const elements=(n:any,ns:string,tag:string):any[]=>Array.from(n.getElementsByTagNameNS(ns,tag));
function parse(s:string){if(/<!DOCTYPE|<!ENTITY/i.test(s))throw new Error('XML không an toàn');return new DOMParser({onError:(level)=>{if(level!=='warning')throw new Error('XML không hợp lệ')}}).parseFromString(s,'application/xml')}
function attr(n:any,ns:string,k:string){return n?.getAttributeNS(ns,k)||''}
async function inspect(data:Buffer,format:string){
 if(data.length>1048576||data.length<4||data.readUInt32LE(0)!==0x04034b50)throw new Error('Tệp Office không hợp lệ hoặc vượt 1 MiB');
 if(format!=='docx'&&format!=='xlsx')throw new Error('Định dạng không hỗ trợ');
 // Bound declared expanded size before inflating. Reject ZIP64, encrypted entries and malformed central directory.
 let end=-1;for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(data.readUInt32LE(i)===0x06054b50&&i+22+data.readUInt16LE(i+20)===data.length){end=i;break}
 if(end<0||data.readUInt16LE(end+4)||data.readUInt16LE(end+6))throw new Error('ZIP không hợp lệ');
 const count=data.readUInt16LE(end+10),size=data.readUInt32LE(end+12);let p=data.readUInt32LE(end+16),total=0;
 if(count>500||p+size!==end)throw new Error('ZIP vượt giới hạn');
 for(let i=0;i<count;i++){if(p+46>end||data.readUInt32LE(p)!==0x02014b50||data.readUInt16LE(p+8)&1)throw new Error('ZIP không hỗ trợ');total+=data.readUInt32LE(p+24);if(total>16*1024*1024)throw new Error('Tệp giải nén vượt giới hạn');p+=46+data.readUInt16LE(p+28)+data.readUInt16LE(p+30)+data.readUInt16LE(p+32)}
 if(p!==end)throw new Error('ZIP không hợp lệ');
 const zip=await JSZip.loadAsync(data);const paths=Object.keys(zip.files);
 if(paths.some(p=>/vbaProject|activeX|embeddings|externalLinks/i.test(p)))throw new Error('Không hỗ trợ macro, đối tượng nhúng hoặc liên kết ngoài');
 if(!zip.file('[Content_Types].xml')||!zip.file(format==='docx'?'word/document.xml':'xl/workbook.xml'))throw new Error('Sai định dạng Office');
 const docs=new Map<string,any>(),slots:Slot[]=[];
 async function xml(path:string){const f=zip.file(path);if(!f)throw new Error('Thiếu thành phần '+path);const d=parse(await f.async('string'));docs.set(path,d);return d}
 function add(locator:string,write:Slot['write']){if(slots.length>=200)throw new Error('Tối đa 200 trường');const key='field_'+(slots.length+1);slots.push({field:{key,label:'Trường '+(slots.length+1),locator,required:true},write})}
 if(format==='docx'){
  for(const path of paths.filter(p=>/^word\/(document|header\d+|footer\d+)\.xml$/.test(p)).sort()){
   const d=await xml(path);elements(d,W,'p').forEach((para,pi)=>{let group:any[]=[];let groupIndex=0;
    function flush(){if(group.length&&dots.test(group.map(t=>t.textContent||'').join('').trim())){const nodes=[...group];add(path+':p'+pi+':g'+groupIndex,v=>{nodes[0].textContent=v;nodes[0].setAttribute('xml:space','preserve');for(const t of nodes.slice(1))t.textContent=''})}group=[];groupIndex++}
    for(const run of elements(para,W,'r')){const props=elements(run,W,'rPr')[0];const yellow=attr(props&&elements(props,W,'highlight')[0],W,'val')==='yellow';const ts=elements(run,W,'t');if(yellow&&ts.length&&ts.every(t=>/^[. …]+$/u.test(t.textContent||'')))group.push(...ts);else flush()}flush()
   })
  }
 }else{
  const styles=await xml('xl/styles.xml'),fills=elements(elements(styles,X,'fills')[0],X,'fill'),xfs=elements(elements(styles,X,'cellXfs')[0],X,'xf');
  const yellow=new Set<number>();xfs.forEach((xf,i)=>{const fill=fills[Number(xf.getAttribute('fillId')||0)];const pattern=fill&&elements(fill,X,'patternFill')[0];const fg=pattern&&elements(pattern,X,'fgColor')[0];if(pattern?.getAttribute('patternType')==='solid'&&/^(FF)?FFFF00$/i.test(fg?.getAttribute('rgb')||''))yellow.add(i)});
  const shared=zip.file('xl/sharedStrings.xml')?elements(await xml('xl/sharedStrings.xml'),X,'si').map(si=>elements(si,X,'t').map(t=>t.textContent||'').join('')):[];
  for(const path of paths.filter(p=>/^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort()){
   const d=await xml(path);for(const cell of elements(d,X,'c')){if(!yellow.has(Number(cell.getAttribute('s')||0))||elements(cell,X,'f').length)continue;const type=cell.getAttribute('t'),v=elements(cell,X,'v')[0]?.textContent||'';const value=type==='s'?shared[Number(v)]:type==='inlineStr'?elements(cell,X,'t').map(t=>t.textContent||'').join(''):v;if(!dots.test((value||'').trim()))continue;add(path+':'+cell.getAttribute('r'),text=>{for(const child of [...elements(cell,X,'v'),...elements(cell,X,'is')])child.parentNode.removeChild(child);cell.setAttribute('t','inlineStr');const inline=d.createElementNS(X,'is'),t=d.createElementNS(X,'t');t.setAttribute('xml:space','preserve');t.textContent=text;inline.appendChild(t);cell.appendChild(inline)})}
  }
 }
 return {zip,docs,slots}
}
export async function detectTemplate(data:Buffer,format:string):Promise<Field[]>{return (await inspect(data,format)).slots.map(s=>s.field)}
export async function fillTemplate(data:Buffer,format:string,values:Record<string,string>){const {zip,docs,slots}=await inspect(data,format);if(!slots.length)throw new Error('Không có trường hỗ trợ');for(const s of slots){const v=values[s.field.key];if(typeof v!=='string'||v.length>5000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))throw new Error('Giá trị không hợp lệ: '+s.field.key);s.write(v)}for(const [path,d] of docs)zip.file(path,new XMLSerializer().serializeToString(d));return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})}
