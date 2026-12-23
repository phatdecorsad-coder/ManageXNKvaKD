'use client';

import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import AvatarInput from './avatar-input';
import CatalogDialog from './catalog-dialog';
import {request} from './api-client';
import styles from './office-carousel.module.css';

type Slide={id:string;image:string;caption:string};
const particles=['🎁','♥','✦','🎁','♥','✺','✦','♥'];

export default function OfficeCarousel({token,admin,title,dashboard=false}:{token:string;admin:boolean;title:ReactNode;dashboard?:boolean}){
 const [slides,setSlides]=useState<Slide[]>([]);
 const [index,setIndex]=useState(0);
 const [paused,setPaused]=useState(false);
 const [hovered,setHovered]=useState(false);
 const [focused,setFocused]=useState(false);
 const [reduced,setReduced]=useState(true);
 const [editing,setEditing]=useState(false);
 const [image,setImage]=useState('');
 const [caption,setCaption]=useState('');
 const [uploading,setUploading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const slide=slides[index];

 useEffect(()=>{
  let active=true;
  request<Slide[]>('office/carousel',token).then(rows=>{
   if(active){setSlides(rows);setLoaded(true)}
  }).catch(e=>{if(active)setError(e.message)});
  return ()=>{active=false};
 },[token]);

 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(preference.matches);
  update();
  preference.addEventListener('change',update);
  return ()=>preference.removeEventListener('change',update);
 },[]);

 useEffect(()=>{
  if(slides.length<2||paused||hovered||focused||editing||reduced)return;
  const timer=window.setTimeout(()=>setIndex(value=>(value+1)%slides.length),3000);
  return ()=>window.clearTimeout(timer);
 },[slides.length,index,paused,hovered,focused,editing,reduced]);

 async function changeSlides(remove?:Slide){
  if(busy||uploading)return;
  setBusy(true);setError('');setNotice('');
  try{
   const next=remove
    ?await request<Slide[]>('office/carousel/'+encodeURIComponent(remove.id),token,undefined,'DELETE',true)
    :await request<Slide[]>('office/carousel',token,{image,caption},'POST',true);
   setSlides(next);
   setIndex(remove?Math.min(index,Math.max(0,next.length-1)):next.length-1);
   if(!remove){setImage('');setCaption('')}
   setNotice(remove?'Đã xóa ảnh.':'Đã thêm ảnh.');
  }catch(e){setError(e instanceof Error?e.message:'Không thể lưu ảnh trình chiếu.')}
  finally{setBusy(false)}
 }
 function addSlide(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(image)void changeSlides();
 }

 return <>
  <section aria-label={dashboard?'Ảnh Dashboard':'Ảnh văn phòng'} aria-roledescription="vùng trình chiếu" className={styles.carousel}
   onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
   onFocus={()=>setFocused(true)} onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);
   }}>
   <div className={styles.content}>
    <div><small><span className="company-wordmark company-wordmark-on-dark">PHAT DECORS</span></small>
     <h2>{title}</h2>
     {slide?.caption?<p>{slide.caption}</p>:!slide&&<p>{dashboard?'Chưa có ảnh trình chiếu.':'Quản lý nhân sự, lịch làm việc và công việc tại một nơi.'}</p>}
    </div>
    {admin&&<button type="button" className={styles.control} disabled={!loaded} onClick={()=>setEditing(true)}>Quản lý ảnh</button>}
   </div>
   {slide&&<div key={slide.id} className={dashboard?styles.frame+' '+styles.dashboardFrame:styles.frame}>
    <img className={styles.image} src={slide.image} alt={slide.caption||(dashboard?'Ảnh Dashboard ':'Ảnh văn phòng ')+(index+1)}/>
    {!paused&&!reduced&&<div className={styles.effect} aria-hidden="true">
     {particles.map((particle,position)=><span key={position} style={{left:(8+position*12)+'%',animationDelay:(position%4)*115+'ms'}}>{particle}</span>)}
     <span className={styles.burst} />
    </div>}
   </div>}
   {slides.length>1&&<div className={styles.navigation} aria-label="Điều khiển ảnh">
    <button type="button" className={styles.control} aria-label="Ảnh trước" onClick={()=>setIndex(value=>(value+slides.length-1)%slides.length)}>‹</button>
    <div className={styles.dots}>
     {slides.map((item,position)=><button type="button" key={item.id} aria-label={'Ảnh '+(position+1)}
      aria-current={position===index?'true':undefined} onClick={()=>setIndex(position)}/>)}
    </div>
    <button type="button" className={styles.control} aria-label="Ảnh tiếp theo" onClick={()=>setIndex(value=>(value+1)%slides.length)}>›</button>
    {!reduced&&<button type="button" className={styles.control} onClick={()=>setPaused(value=>!value)}>{paused?'Phát':'Tạm dừng'}</button>}
   </div>}
  </section>
  {admin&&!editing&&error&&<p role="alert">{error}</p>}
  {admin&&editing&&<CatalogDialog title={dashboard?'Quản lý ảnh Dashboard':'Quản lý ảnh văn phòng'} busy={busy||uploading} onClose={()=>{setEditing(false);setError('');setNotice('')}} wide>
   {error&&<p role="alert">{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   {slides.length>0&&<ul className={styles.slideList}>{slides.map((item,position)=><li key={item.id}>
    <img src={item.image} alt={item.caption||'Ảnh '+(position+1)}/>
    <span>{item.caption||'Ảnh '+(position+1)}</span>
    <button type="button" disabled={busy||uploading} aria-label={'Xóa ảnh '+(position+1)}
     onClick={()=>{if(window.confirm('Xóa ảnh này khỏi trình chiếu trên Dashboard và Văn phòng?'))void changeSlides(item)}}>Xóa</button>
   </li>)}</ul>}
   <p>{slides.length}/8 ảnh</p>
   {slides.length<8&&<form onSubmit={addSlide}>
    <AvatarInput label="Ảnh trình chiếu" previewLabel="Ảnh trình chiếu xem trước" value={image} onChange={setImage}
     onBusy={setUploading} disabled={busy||uploading} maxDimension={1280}/>
    <label>Chú thích ảnh<input maxLength={100} value={caption} disabled={busy} onChange={event=>setCaption(event.target.value)}/></label>
    <button disabled={!image||busy||uploading}>Thêm ảnh</button>
   </form>}
  </CatalogDialog>}
 </>;
}
