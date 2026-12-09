'use client';

import {useEffect,useState,type FormEvent} from 'react';
import AvatarInput from './avatar-input';
import {request} from './api-client';

export default function SidebarWatermarkSettings({token,onSaved}:{token:string;onSaved?:()=>void}){
 const [image,setImage]=useState(''),[loading,setLoading]=useState(true);
 const [uploading,setUploading]=useState(false),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  let active=true;
  request<{image:string}>('settings/sidebar-watermark',token).then(value=>{
   if(active)setImage(value.image);
  }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[token]);
 async function save(e:FormEvent){
  e.preventDefault();
  if(saving||uploading||loading)return;
  setSaving(true);setError('');setNotice('');
  try{
   await request('settings/sidebar-watermark',token,{image},'PUT',true);
   onSaved?.();setNotice('Đã lưu ảnh nền thanh điều hướng.');
  }catch(e){setError(e instanceof Error?e.message:'Không thể lưu ảnh nền.')}
  finally{setSaving(false)}
 }
 return <section aria-labelledby="sidebar-watermark-title">
  <h3 id="sidebar-watermark-title">Ảnh nền thanh điều hướng</h3>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  <form onSubmit={save}>
   <AvatarInput value={image} onChange={setImage} onBusy={setUploading} disabled={loading||saving||uploading}
    label="Tải ảnh nền PNG/JPEG" removeLabel="Dùng ảnh mặc định" previewLabel="Ảnh nền xem trước"/>
   {!image&&<p>Đang chọn ảnh điện mặt trời mặc định.</p>}
   <button disabled={loading||saving||uploading}>{saving?'Đang lưu…':'Lưu ảnh nền'}</button>
  </form>
 </section>;
}
