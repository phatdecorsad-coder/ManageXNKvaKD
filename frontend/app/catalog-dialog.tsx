'use client';
import {useEffect,useRef,type ReactNode} from 'react';

export default function CatalogDialog({title,busy,onClose,children,wide=false}:{
 title:string;busy:boolean;onClose:()=>void;children:ReactNode;wide?:boolean;
}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const dialog=ref.current;
  if(dialog&&!dialog.open)dialog.showModal();
  return()=>dialog?.close();
 },[]);
 return <dialog ref={ref} className={'catalog-dialog'+(wide?' wide-dialog':'')} aria-label={title}
  onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <div className="catalog-dialog-heading">
   <h2>{title}</h2>
   <button type="button" disabled={busy} aria-label="Đóng" onClick={onClose}>×</button>
  </div>
  <div className="catalog-dialog-body">{children}</div>
 </dialog>;
}
