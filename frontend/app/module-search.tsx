'use client';
import {useId,useState,type KeyboardEvent} from 'react';

const normalize=(value:string)=>value.toLocaleLowerCase('vi-VN').normalize('NFD')
 .replace(/\p{Diacritic}/gu,'').replace(/đ/g,'d').trim();
const keywords:Record<string,string>={
 Dashboard:'bảng điều khiển tổng quan',
 'Hàng hóa':'sản phẩm danh mục sku',
 'Quản lý văn phòng':'nhân sự chấm công tiền lương lịch làm việc',
 'Nhập xuất kho':'phiếu nhập phiếu xuất kiểm kê',
 'Thuế NK':'thuế nhập khẩu vat hải quan',
 'Giấy tờ công ty':'tài liệu liên kết',
 'Quỹ tiền và ngân hàng':'sổ quỹ thu chi dòng tiền',
 'Phải trả':'công nợ nhà cung cấp',
 'Phải thu':'công nợ khách hàng',
};

export default function ModuleSearch({groups,onNavigate}:{
 groups:string[][];onNavigate:(page:string)=>void;
}){
 const listId=useId();
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const term=normalize(query);
 const results=term?groups.flatMap(([group,...pages])=>pages.map(page=>({page,group})))
  .filter(({page,group})=>term.split(/\s+/).every(word=>normalize(page+' '+group+' '+(keywords[page]??'')).includes(word)))
  .sort((a,b)=>Number(normalize(b.page).startsWith(term))-Number(normalize(a.page).startsWith(term))).slice(0,8):[];
 const expanded=open&&Boolean(term);
 function choose(page:string){
  setQuery('');setOpen(false);setActive(0);onNavigate(page);
 }
 function keyDown(event:KeyboardEvent<HTMLInputElement>){
  if(event.nativeEvent.isComposing)return;
  if(event.key==='Escape'){setOpen(false);return}
  if(!results.length)return;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   setOpen(true);
   setActive(index=>expanded?(index+(event.key==='ArrowDown'?1:-1)+results.length)%results.length:0);
  }
 }
 return <form role="search" className="navbar-search" onSubmit={e=>{e.preventDefault();if(results[active])choose(results[active].page)}}>
  <div className="navbar-search-field">
   <input type="text" role="combobox" aria-label="Tìm phân hệ" aria-autocomplete="list"
    aria-expanded={expanded} aria-controls={listId}
    aria-activedescendant={expanded&&results[active]?listId+'-'+active:undefined}
    placeholder="Tìm phân hệ…" autoComplete="off" value={query}
    onChange={e=>{setQuery(e.target.value);setOpen(true);setActive(0)}}
    onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)} onKeyDown={keyDown}/>
   <button type="submit" aria-label="Mở phân hệ tìm được" disabled={!results.length}
    onMouseDown={e=>e.preventDefault()}>
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/></svg>
   </button>
  </div>
  <div className="navbar-search-popup" hidden={!expanded}>
   <ul id={listId} role="listbox" aria-label="Phân hệ phù hợp">
    {results.map(({page,group},index)=><li key={page} id={listId+'-'+index} role="option" aria-selected={active===index}
     onMouseDown={e=>e.preventDefault()} onClick={()=>choose(page)} onMouseEnter={()=>setActive(index)}>
     <span>{page}</span><small>{group}</small>
    </li>)}
   </ul>
   {!results.length&&<p role="status">Không tìm thấy phân hệ phù hợp.</p>}
  </div>
 </form>;
}
