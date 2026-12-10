'use client';
import CatalogDialog from './catalog-dialog';
import styles from './company-links.module.css';

import {useEffect,useState,type FormEvent} from 'react';
import AvatarInput from './avatar-input';
import {request} from './api-client';

type Link={id:string;title:string;url:string;avatar?:string;viewerIds?:string[]};
type User={id:string;email:string;active:boolean};
const blank={title:'',url:'',avatar:'',viewerIds:[] as string[],id:''};

export default function CompanyLinks({token,admin}:{token:string;admin:boolean}){
 const [links,setLinks]=useState<Link[]>([]),[users,setUsers]=useState<User[]>([]);
 const [draft,setDraft]=useState<typeof blank|null>(null),[search,setSearch]=useState('');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [uploading,setUploading]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  setLoading(true);
  Promise.all([request<Link[]>('office/company-links',token),
   admin?request<User[]>('users',token):Promise.resolve([])]).then(([links,users])=>{
   if(active){setLinks(links);setUsers(users)}
  }).catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[admin,token,revision]);

 async function change(method:'POST'|'PUT'|'DELETE',id:string,body?:typeof blank){
  setBusy(true);setError('');
  try{
   await request('office/company-links'+(id?'/'+encodeURIComponent(id):''),token,body,method,true);
   setDraft(null);setRevision(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:'Không thể lưu thay đổi.')}
  finally{setBusy(false)}
 }
 function save(event:FormEvent){
  event.preventDefault();
  if(draft&&!busy&&!uploading)void change(draft.id?'PUT':'POST',draft.id,draft);
 }
 return <section className="panel">
  {error&&<p role="alert">{error}</p>}
  {admin&&<button type="button" disabled={busy||loading||uploading} onClick={()=>{setDraft(blank);setSearch('');setError('')}}>Thêm liên kết</button>}
  {draft&&<CatalogDialog title={draft.id?'Sửa liên kết':'Thêm liên kết'} busy={busy||uploading} onClose={()=>setDraft(null)}><form onSubmit={save}>{error&&<p role="alert">{error}</p>}
   <label>Tiêu đề<input required maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
   <label>Đường dẫn web<input required type="url" maxLength={2048} value={draft.url} onChange={e=>setDraft({...draft,url:e.target.value})}/></label>
   <AvatarInput value={draft.avatar} onChange={avatar=>setDraft(v=>v?{...v,avatar}:v)} onBusy={setUploading} disabled={busy||uploading}/>
   <fieldset style={{gridColumn:'1 / -1'}}>
    <legend>Tài khoản được xem</legend>
    <p>Đã chọn {draft.viewerIds.length} tài khoản. Quản trị viên luôn xem được.</p>
    <label>Tìm tài khoản<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div style={{maxHeight:220,overflow:'auto'}}>
     {users.filter(u=>u.email.toLowerCase().includes(search.trim().toLowerCase())).map(u=>
      <label key={u.id}><input type="checkbox" checked={draft.viewerIds.includes(u.id)} onChange={e=>
       setDraft({...draft,viewerIds:e.target.checked?[...draft.viewerIds,u.id]:draft.viewerIds.filter(id=>id!==u.id)})}/>
       {' '}{u.email}{u.active?'':' (Đã khóa)'}</label>)}
    </div>
   </fieldset>
   <button disabled={busy||uploading}>Lưu liên kết</button>
   <button type="button" disabled={busy||uploading} onClick={()=>setDraft(null)}>Hủy</button>
  </form></CatalogDialog>}
  {loading?<p>Đang tải liên kết…</p>:links.length===0&&!error?<p>Chưa có liên kết được cấp quyền xem.</p>:<ul className={styles.grid}>
   {links.map(link=><li key={link.id} className={styles.card}>
    <a className={styles.link} href={link.url} target="_blank" rel="noopener noreferrer">
     <span className={styles.avatar} aria-hidden="true">
      {link.avatar?<img src={link.avatar} alt="" width={52} height={52}/>:<span>{link.title.trim().charAt(0).toUpperCase()}</span>}
     </span>
     <span className={styles.title}>{link.title}</span>
     <span className={styles.arrow} aria-hidden="true">↗</span>
    </a>
    {admin&&<div className={styles.actions}>
     <button type="button" aria-label={'Sửa liên kết '+link.title} disabled={busy||uploading} onClick={()=>{setDraft({...link,avatar:link.avatar??'',viewerIds:link.viewerIds??[]});setSearch('');setError('')}}>Sửa</button>
     <button type="button" aria-label={'Xóa liên kết '+link.title} disabled={busy||uploading} onClick={()=>{if(window.confirm('Xóa liên kết '+link.title+'?'))void change('DELETE',link.id)}}>Xóa</button>
    </div>}
   </li>)}
  </ul>}
 </section>;
}
