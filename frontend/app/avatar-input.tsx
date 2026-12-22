'use client';

import {useState} from 'react';

export default function AvatarInput({value,onChange,onBusy,disabled,label='Ảnh đại diện',removeLabel='Bỏ ảnh',previewLabel='Ảnh đại diện xem trước',maxDimension=640}:{value:string;onChange:(value:string)=>void;onBusy:(busy:boolean)=>void;disabled:boolean;label?:string;removeLabel?:string;previewLabel?:string;maxDimension?:number}){
 const [error,setError]=useState('');
 async function upload(file:File){
  setError('');onBusy(true);
  try{
   if(!['image/jpeg','image/png'].includes(file.type)||file.size>10*1024*1024)throw new Error('Chọn ảnh JPEG hoặc PNG tối đa 10 MB.');
   const image=await createImageBitmap(file);
   try{
    const scale=Math.min(1,maxDimension/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Không thể xử lý ảnh.');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.84);
    if(maxDimension>640&&data.length>349500)data=canvas.toDataURL('image/jpeg',.66);
    if(data.length>349500)throw new Error('Ảnh sau khi nén vẫn quá lớn.');
    onChange(data);
   }finally{image.close()}
  }catch(e){setError(e instanceof Error?e.message:'Không thể đọc ảnh.')}
  finally{onBusy(false)}
 }
 return <div>
  <label>{label}<input type="file" accept="image/jpeg,image/png" disabled={disabled} onChange={e=>{
   const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);
  }}/></label>
  {error&&<p role="alert">{error}</p>}
  {value&&<><img src={value} alt={previewLabel} width={80} height={80} style={{objectFit:'cover',borderRadius:8}}/>
   <button type="button" disabled={disabled} onClick={()=>onChange('')}>{removeLabel}</button></>}
 </div>;
}
