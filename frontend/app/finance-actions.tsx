'use client';

export const financeDate = (value:string) => new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',
}).format(new Date(value));

export function correctedDate(next:string,original?:string){
 return original&&financeDate(original)===next?original:next+'T00:00:00+07:00';
}

export default function FinanceActions({label,disabled,onEdit,onDelete}:{
 label:string;disabled:boolean;onEdit:()=>void;onDelete:()=>void;
}){
 return <>
  <button type="button" disabled={disabled} aria-label={'Sửa '+label} onClick={onEdit}>Sửa</button>{' '}
  <button type="button" disabled={disabled} aria-label={'Xóa '+label} onClick={onDelete}>Xóa</button>
 </>;
}
