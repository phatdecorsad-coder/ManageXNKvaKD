'use client';
import {labels} from './trade-direction';
import ExportButtons from './export-buttons';
import CatalogDialog from './catalog-dialog';
import {useEffect,useState,type FormEvent} from 'react';
import {request} from './api-client';
type RecordRow={id:string;[key:string]:string|null|undefined|{name:string;mime:string;updatedAt:string};attachment?:{name:string;mime:string;updatedAt:string}|null};
type Order={id:string;code:string;status:string};
const shipmentFields=[['forwarder','Forwarder'],['container','Container'],['billOfLading','B/L hoặc AWB'],['departure','ETD'],['eta','ETA'],['arrivedAt','Ngày đến thực tế']];
const docFields=[['type','Loại chứng từ'],['storageKey','Mã hồ sơ hoặc đường dẫn'],['dueAt','Hạn hoàn tất']];
const dates=['departure','eta','arrivedAt','dueAt'];
const local=(s:unknown)=>typeof s==='string'&&s?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s)):'';
export default function Shipping({token,roles,mode}:{token:string;roles:readonly string[];mode:string}){
 const kind=mode==='Vận chuyển'?'shipments':'documents',fields=kind==='shipments'?shipmentFields:docFields;
 const [direction,setDirection]=useState('IMPORT'),[orders,setOrders]=useState<Order[]>([]),[page,setPage]=useState(1),[id,setId]=useState(''),[rows,setRows]=useState<RecordRow[]>([]),[draft,setDraft]=useState<Record<string,string>|null>(null),[editing,setEditing]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const [attachment,setAttachment]=useState<RecordRow|null>(null),[file,setFile]=useState<File|null>(null);
 const write=['ADMIN','TRADE'].some(r=>roles.includes(r));
 const order=orders.find(o=>o.id===id);
 const canDelete=write&&(order?.status==='DRAFT'||order?.status==='TRANSIT');
 async function remove(row:RecordRow){
  const label=kind==='shipments'?'hồ sơ vận chuyển':'chứng từ '+String(row.type??'');
  if(busy||!window.confirm('Xóa vĩnh viễn '+label+(row.attachment?' và tệp đính kèm':'')+'?'))return;
  setBusy(true);setError('');
  try{
   await request('shipping/'+id+'/'+kind+'/'+row.id,token,undefined,'DELETE');
   setRevision(v=>v+1);
  }catch(e){
   setError(e instanceof Error?e.message:'Không thể xóa hồ sơ');
  }finally{setBusy(false)}
 }
 useEffect(()=>{let live=true;request<Order[]>('orders?includeArchived=1&direction='+direction+'&page='+page,token).then(v=>{if(live)setOrders(v)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token,direction,page]);
 useEffect(()=>{setRows([]);setDraft(null);if(!id)return;let live=true;request<{shipments:RecordRow[];documents:RecordRow[]}>('shipping/'+id,token).then(v=>{if(live)setRows(v[kind])}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token,id,kind,revision]);
 async function save(e:FormEvent){e.preventDefault();if(!draft)return;setBusy(true);setError('');try{const data=Object.fromEntries(fields.map(([k])=>[k,dates.includes(k)&&draft[k]?draft[k]+'T00:00:00+07:00':draft[k]??'']));await request('shipping/'+id+'/'+kind+(editing?'/'+editing:''),token,data,editing?'PUT':'POST');setDraft(null);setRevision(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Lỗi lưu')}finally{setBusy(false)}}
 async function upload(row:string,file:File){setBusy(true);setError('');try{if(file.size>2097152)throw new Error('Tệp tối đa 2 MB');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));await request('shipping/'+id+'/documents/'+row+'/attachment',token,{name:file.name,mime:file.type,base64:btoa(binary)},'PUT');setAttachment(null);setFile(null);setRevision(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Lỗi tải tệp')}finally{setBusy(false)}}
 async function download(row:string){setBusy(true);setError('');try{const a=await request<{name:string;mime:string;base64:string}>('shipping/'+id+'/documents/'+row+'/attachment',token);const bytes=Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:a.mime}));const link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){setError(e instanceof Error?e.message:'Lỗi tải xuống')}finally{setBusy(false)}}
 const today=local(new Date().toISOString());
 function status(r:RecordRow){if(kind==='documents')return r.dueAt&&local(r.dueAt)<today?'Đã qua hạn kiểm tra':'Có tham chiếu hồ sơ';if(r.arrivedAt)return r.eta&&local(r.arrivedAt)>local(r.eta)?'Đã đến trễ':'Đã đến';return r.eta&&local(r.eta)<today?'Chậm ETA':r.departure?'Có lịch khởi hành':'Chưa có lịch';}
 return <div className="panel">{attachment&&<CatalogDialog title="Đính kèm chứng từ" busy={busy} onClose={()=>{setAttachment(null);setFile(null);setError('')}}>
 <form onSubmit={e=>{e.preventDefault();if(file)void upload(attachment.id,file)}}>
  {error&&<p role="alert">{error}</p>}
  {attachment.attachment&&<p>Tệp hiện tại: {attachment.attachment.name}. Tệp mới sẽ thay thế tệp này khi lưu.</p>}
  <label>Tệp PDF, PNG, JPEG hoặc XLSX · tối đa 2 MB<input disabled={busy} required type="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx" onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
  <button disabled={busy||!file}>Lưu tệp đính kèm</button>
 </form>
 </CatalogDialog>}<ExportButtons name={mode+'-'+(orders.find(o=>o.id===id)?.code??'')} scope="Hồ sơ đơn hàng đã chọn, không gồm nội dung tệp" rows={[fields.map(f=>f[1]),...rows.map(r=>fields.map(([k])=>String(r[k]??'')))]}/>{error&&!draft&&!attachment&&<p role="alert">{error}</p>}<label>Loại đơn<select value={direction} onChange={e=>{setDirection(e.target.value);setId('');setOrders([]);setRows([]);setPage(1)}}>{Object.entries(labels).filter(([key])=>kind==='shipments'||key==='IMPORT'||key==='EXPORT').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Đơn hàng<select value={id} onChange={e=>setId(e.target.value)}><option value="">Chọn đơn hàng</option>{orders.map(o=><option key={o.id} value={o.id}>{o.code}</option>)}</select></label><button disabled={busy||page===1} onClick={()=>{setId('');setPage(v=>v-1)}}>Trước</button> <button disabled={busy||orders.length<50} onClick={()=>{setId('');setPage(v=>v+1)}}>Sau</button>{id&&<>{write&&<button disabled={busy} onClick={()=>{setEditing('');setDraft({});setError('')}}>+ Thêm {mode.toLowerCase()}</button>}{draft&&<CatalogDialog title={(editing?'Sửa ':'Thêm ')+mode.toLowerCase()} busy={busy} onClose={()=>{setDraft(null);setError('')}}><form onSubmit={save}>{error&&<p role="alert">{error}</p>}{fields.map(([k,label])=><label key={k}>{label}{k==='type'?<select required value={draft[k]??''} onChange={e=>setDraft(v=>({...v,[k]:e.target.value}))}><option value="">Chọn loại</option>{['Invoice','Packing List','B/L','AWB','C/O','Tờ khai hải quan','Giấy phép','Kiểm tra chuyên ngành','Khác'].map(t=><option key={t}>{t}</option>)}</select>:<input required={k==='storageKey'} type={dates.includes(k)?'date':'text'} value={draft[k]??''} onChange={e=>setDraft(v=>({...v,[k]:e.target.value}))}/>}</label>)}<button disabled={busy}>Lưu</button> <button type="button" disabled={busy} onClick={()=>setDraft(null)}>Hủy</button></form></CatalogDialog>}<div className="table-scroll"><table><thead><tr>{fields.map(([k,l])=><th key={k}>{l}</th>)}<th>Cảnh báo</th><th>Thao tác</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}>{fields.map(([k])=><td key={k}>{dates.includes(k)?local(r[k]):String(r[k]??'—')}</td>)}<td>{status(r)}</td><td>{write&&<button disabled={busy} onClick={()=>{setEditing(r.id);setDraft(Object.fromEntries(fields.map(([k])=>[k,dates.includes(k)?local(r[k]):String(r[k]??'')])))}}>Sửa</button>}{canDelete&&<button type="button" disabled={busy} onClick={()=>void remove(r)}>{kind==='shipments'?'Xóa vận chuyển':'Xóa chứng từ'}</button>}{kind==='documents'&&<>{r.attachment&&<button disabled={busy} onClick={()=>download(r.id)}>Tải {r.attachment.name}</button>}{write&&<button type="button" disabled={busy} onClick={()=>{setError('');setAttachment(r);setFile(null)}}>{r.attachment?'Thay tệp':'Đính kèm tệp'}</button>}</>}</td></tr>)}</tbody></table></div>{kind==='documents'&&<p>Tạo hồ sơ trước khi đính kèm. PDF, PNG, JPEG, XLSX tối đa 2 MB; mỗi hồ sơ có một tệp. Đính kèm không đồng nghĩa chứng từ đã hoàn tất.</p>}</>}</div>
}
