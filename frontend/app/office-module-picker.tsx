'use client';
import {useEffect,useState} from 'react';
import AvatarInput from './avatar-input';
import CatalogDialog from './catalog-dialog';
import {request} from './api-client';
import styles from './office-module-picker.module.css';

type Module={id:string;label:string;show:boolean};
const icons:Record<string,string>={people:'◎',schedule:'▦',attendance:'◷',payroll:'₫',bank:'▤',tasks:'✓',plans:'◇',documents:'▧',maintenance:'⚙'};

export default function OfficeModulePicker({token,admin,modules,href,onSelect}:{token:string;admin:boolean;modules:Module[];href:(id:string)=>string;onSelect:(id:string)=>void}){
 const [images,setImages]=useState<Record<string,string>>({});
 const [editing,setEditing]=useState<Module|null>(null),[draft,setDraft]=useState('');
 const [busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  request<Record<string,string>>('office/module-images',token).then(images=>{if(active)setImages(images)}).catch(()=>{});
  return ()=>{active=false};
 },[token]);
 async function save(){
  if(!editing||busy||uploading)return;
  setBusy(true);setError('');
  try{
   const {image}=await request<{image:string}>('office/module-images/'+editing.id,token,{image:draft},'PUT',true);
   setImages(current=>({...current,[editing.id]:image}));setEditing(null);
  }catch(error){setError(error instanceof Error?error.message:'Không thể lưu ảnh.')}
  finally{setBusy(false);}
 }
 return <>
  <nav aria-label="Chức năng văn phòng" className={styles.grid}>
   {modules.filter(module=>module.show).map(module=><div className={styles.card} key={module.id}>
    <a className={styles.tile} href={href(module.id)} onClick={event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();onSelect(module.id)}}>
     <span className={styles.art} aria-hidden="true">{images[module.id]?<img src={images[module.id]} alt=""/>:icons[module.id]}</span>
     <span>{module.label}</span>
    </a>
    {admin&&<button type="button" aria-label={'Đổi ảnh '+module.label} onClick={()=>{setEditing(module);setDraft(images[module.id]??'');setError('');}}>Đổi ảnh</button>}
   </div>)}
  </nav>
  {editing&&<CatalogDialog title={'Ảnh của '+editing.label} busy={busy||uploading} onClose={()=>setEditing(null)}>
   {error&&<p role="alert">{error}</p>}
   <AvatarInput value={draft} onChange={setDraft} onBusy={setUploading} disabled={busy||uploading} label="Ảnh phân hệ" previewLabel="Ảnh phân hệ xem trước"/>
   <button type="button" disabled={busy||uploading} onClick={()=>void save()}>Lưu ảnh</button>
  </CatalogDialog>}
 </>;
}
