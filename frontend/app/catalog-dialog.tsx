'use client';
import {useEffect,useRef,type ReactNode} from 'react';
export default function CatalogDialog({title,busy,onClose,children}:{title:string;busy:boolean;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;d?.showModal();return()=>{d?.close()}},[]);
 return <dialog ref={ref} className="catalog-dialog" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}><div className="catalog-dialog-heading"><h2>{title}</h2><button type="button" disabled={busy} aria-label="Đóng" onClick={onClose}>×</button></div>{children}</dialog>
}
