'use client';
import {hasRole, type RoleSelection} from './roles';
import CatalogDialog from './catalog-dialog';
import PartnerImport from './partner-import';
import ExportButtons from './export-buttons';
import {useEffect,useState,type FormEvent} from 'react';
import {request} from './api-client';

type Partner={id:string;code:string;name:string;country:string|null;email:string|null;phone:string|null;address:string|null;supplier:boolean;customer:boolean};
const fields=[['code','Mã đối tác'],['name','Tên đối tác'],['country','Quốc gia'],['email','Email'],['phone','Điện thoại'],['address','Địa chỉ']] as const;
const regions=[['all','Tất cả'],['local','Trong nước'],['international','Quốc tế'],['unknown','Chưa rõ quốc gia']] as const;
const countryGroup=(country:string|null)=>{
 const value=country?.trim().toLowerCase();
 return !value?'unknown':['việt nam','viet nam','vietnam','vn','vnm'].includes(value)?'local':'international';
};
const pageSize=10;

export default function Partners({token,role,kind}:{token:string;role:RoleSelection;kind:'supplier'|'customer'}){
 const [rows,setRows]=useState<Partner[]>([]),[search,setSearch]=useState(''),[draft,setDraft]=useState<Partial<Partner>|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true);
 const [view,setView]=useState<Partner|null>(null),[page,setPage]=useState(1),[region,setRegion]=useState('all');
 const canWrite=hasRole(role,'ADMIN','SALES','TRADE'),supplier=kind==='supplier';
 const subject=supplier?'nhà cung cấp':'khách hàng';

 useEffect(()=>{
  let active=true;
  setLoading(true);setError('');
  request<Partner[]>('partners/'+kind,token).then(v=>{if(active)setRows(v)})
   .catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[kind,token,revision]);

 async function save(e:FormEvent){
  e.preventDefault();if(!draft||busy)return;
  setBusy(true);setError('');
  try{
   await request('partners'+(draft.id?'/'+draft.id:''),token,draft,draft.id?'PUT':'POST');
   setDraft(null);setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:'Không thể lưu')}
  finally{setBusy(false)}
 }
 const counts={all:rows.length,local:0,international:0,unknown:0};
 for(const partner of rows)counts[countryGroup(partner.country)]++;
 const term=search.trim().toLocaleLowerCase('vi-VN');
 const filtered=rows.filter(p=>(region==='all'||countryGroup(p.country)===region)&&
  (!term||[p.code,p.name,p.phone,p.email,p.country].some(v=>v?.toLocaleLowerCase('vi-VN').includes(term))));
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),current=Math.min(page,pages);
 const visible=filtered.slice((current-1)*pageSize,current*pageSize);

 return <div className="panel catalog-panel catalog-layout">
  <div className="module-toolbar">
   {canWrite&&<button type="button" className="module-primary" onClick={()=>{setError('');setDraft({code:'',name:'',supplier,customer:!supplier})}}>+ Thêm {subject}</button>}
   {canWrite&&<PartnerImport key={kind} token={token} kind={kind} onDone={()=>setRevision(v=>v+1)}/>}
   <ExportButtons name={'PHAT-DECORS-'+kind} scope="Danh sách đã tải và lọc (tối đa 100)" rows={[fields.map(f=>f[1]),...filtered.map(p=>fields.map(([k])=>p[k]))]}/>
  </div>
  {supplier&&<div className="module-overview" aria-label="Tổng quan nhà cung cấp">
   {([['Nhà cung cấp đã tải','all'],['Trong nước','local'],['Quốc tế','international'],['Chưa rõ quốc gia','unknown']] as const).map(([label,key])=>
    <div className="module-stat" key={key}><span>{label}</span><strong>{loading?'—':counts[key]}</strong></div>)}
  </div>}
  <div className="module-toolbar">
   <input className="module-search" type="search" aria-label={'Tìm '+subject} placeholder="Tìm mã, tên, điện thoại, email…" value={search}
    onChange={e=>{setSearch(e.target.value);setPage(1)}}/>
   <div className="module-tabs" role="group" aria-label="Lọc theo quốc gia">
    {regions.map(([key,label])=><button type="button" key={key} aria-pressed={region===key}
     onClick={()=>{setRegion(key);setPage(1)}}>{label} · {counts[key]}</button>)}
   </div>
  </div>
  {error&&!draft&&<p role="alert">{error}</p>}
  {draft&&<CatalogDialog title={(draft.id?'Sửa ':'Thêm ')+subject} busy={busy} onClose={()=>{setDraft(null);setError('')}}>
   <form onSubmit={save}>
    {error&&<p role="alert">{error}</p>}
    {fields.map(([key,label])=><label key={key}>{label}<input required={key==='code'||key==='name'} type={key==='email'?'email':'text'}
     value={draft[key]??''} onChange={e=>setDraft(v=>({...v,[key]:e.target.value}))}/></label>)}
    <label><input type="checkbox" checked={!!draft.supplier} onChange={e=>setDraft(v=>({...v,supplier:e.target.checked}))}/> Nhà cung cấp</label>
    <label><input type="checkbox" checked={!!draft.customer} onChange={e=>setDraft(v=>({...v,customer:e.target.checked}))}/> Khách hàng</label>
    <button disabled={busy||(!draft.supplier&&!draft.customer)}>Lưu</button>
    <button type="button" disabled={busy} onClick={()=>{setDraft(null);setError('')}}>Hủy</button>
   </form>
  </CatalogDialog>}
  {view&&<CatalogDialog title={view.name} busy={false} onClose={()=>setView(null)}>
   <dl className="partner-record">{fields.map(([key,label])=><div key={key} style={{display:'contents'}}>
    <dt>{label}</dt><dd>{view[key]||'—'}</dd>
   </div>)}</dl>
  </CatalogDialog>}
  <div className="table-scroll catalog-scroll" tabIndex={0} aria-label="Danh sách đối tác">
   <table className="catalog-table partner-table workspace-table">
    <colgroup>{[10,20,10,16,11,21,12].map((width,i)=><col key={i} style={{width:width+'%'}}/>)}</colgroup>
    <thead><tr>{fields.map(([key,label])=><th key={key}>{label}</th>)}<th>Thao tác</th></tr></thead>
    <tbody>{visible.map(p=><tr key={p.id}>{fields.map(([key,label])=><td key={key} data-label={label}
     className={'catalog-'+key}>{p[key]??'—'}</td>)}
     <td data-label="Thao tác" className="catalog-actions">
      <button type="button" aria-label={'Xem '+p.code} onClick={()=>setView(p)}>Xem</button>
      {canWrite&&<button type="button" aria-label={'Sửa '+p.code} onClick={()=>{setError('');setDraft({...p})}}>Sửa</button>}
     </td>
    </tr>)}</tbody>
   </table>
   {!visible.length&&<p className="workspace-empty">{loading?'Đang tải danh sách…':error?'Không tải được danh sách.':'Không tìm thấy '+subject+'.'}</p>}
  </div>
  <div className="module-pagination">
   <span>{filtered.length?((current-1)*pageSize+1)+'–'+((current-1)*pageSize+visible.length)+' / '+filtered.length:'0'} {subject} trong danh sách đã tải (tối đa 100)</span>
   <div><button type="button" disabled={current===1} onClick={()=>setPage(current-1)}>Trước</button>
    <span>Trang {current} / {pages}</span><button type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>Sau</button></div>
  </div>
 </div>;
}
