'use client';
import {useState,type ReactNode} from 'react';
import CatalogDialog from './catalog-dialog';

export default function FormLauncher({label,busy,children,wide=false,disabled=false}:{
 label:string;busy:boolean;children:ReactNode;wide?:boolean;disabled?:boolean;
}){
 const [open,setOpen]=useState(false);
 return <>
  <button type="button" className="module-primary" disabled={busy||disabled} onClick={()=>setOpen(true)}>{label}</button>
  {open&&<CatalogDialog title={label} busy={busy} wide={wide} onClose={()=>setOpen(false)}>{children}</CatalogDialog>}
 </>;
}
