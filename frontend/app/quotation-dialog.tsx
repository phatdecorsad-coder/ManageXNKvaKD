'use client';

import {useEffect,useState,type FormEvent} from 'react';
import CatalogDialog from './catalog-dialog';
import QuotationTemplateAssistant from './quotation-template-assistant';
import {request} from './api-client';
import {exportQuotationExcel,initialQuote,printQuotation,type QuoteData,type QuoteFields} from './quotation-workbook';

const groups = [
 ['Thông tin báo giá',[
  ['title','Tiêu đề',180],['code','Mã báo giá',100],['date','Ngày lập',10],['staff','Người báo giá',160],
  ['phone','SĐT người báo giá',60],['validity','Hiệu lực',120],['configuration','Cấu hình hệ thống',200],['section','Tiêu đề nhóm hàng',160],
 ]],
 ['Thông tin khách hàng', [['customer','Khách hàng',500],['address','Địa chỉ lắp đặt',500],['contact','Liên hệ',300]]],
 ['Thông tin doanh nghiệp',[
  ['companyName','Tên công ty',500],['taxCode','Mã số thuế',80],['companyAddress','Địa chỉ công ty',500],['companyContact','Điện thoại và email',500],
 ]],
 ['Nội dung và xác nhận',[
  ['intro','Lời giới thiệu',2000],['serviceLife','Tuổi thọ hệ thống',200],['notes','Ghi chú',3000],['about','Thông tin doanh nghiệp',4000],
  ['terms','Điều khoản và thanh toán',4000],['signature','Đại diện PHAT DECORS',250],['customerSignature','Khách hàng xác nhận',250],
 ]],
] as const;

export default function QuotationDialog({id,token,admin,onClose}:{id:string;token:string;admin:boolean;onClose:()=>void}){
 const [data,setData]=useState<QuoteData|null>(null),[draft,setDraft]=useState<QuoteFields|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  let current=true;
  request<QuoteData>('orders/'+encodeURIComponent(id)+'/quotation',token,undefined,'GET',true)
   .then(value=>{if(current){setData(value);setDraft(initialQuote(value))}}).catch(e=>{if(current)setError(e.message)});
  return()=>{current=false};
 },[id,token]);
 function change<K extends keyof QuoteFields>(key:K,value:QuoteFields[K]){
  setDraft(previous=>previous?{...previous,[key]:value}:previous);setNotice('');
 }
 async function save(e:FormEvent){
  e.preventDefault();
  if(!draft||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   await request('orders/'+encodeURIComponent(id)+'/quotation',token,draft,'PUT',true);
   setNotice('Đã lưu dữ liệu báo giá.');
  }catch(e){setError(e instanceof Error?e.message:'Không lưu được báo giá.')}
  finally{setBusy(false)}
 }
 async function output(kind:'excel'|'print'){
  if(!data||!draft||busy)return;
  setBusy(true);setError('');
  try{await (kind==='excel'?exportQuotationExcel:printQuotation)(data,draft)}
  catch(e){setError(e instanceof Error?e.message:'Không tạo được báo giá.')}
  finally{setBusy(false)}
 }
 return <CatalogDialog title="Báo giá điện năng lượng mặt trời" busy={busy} onClose={onClose}>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!draft||!data?(!error&&<p>Đang tải báo giá…</p>):<>
   <p><b>{draft.code}</b> · {draft.customer} · {data.lines.length} dòng hàng</p>
   <button disabled={busy} type="button" onClick={()=>void output('excel')}>Tải báo giá Excel</button>{' '}
   <button disabled={busy} type="button" onClick={()=>void output('print')}>In / Lưu PDF</button>
   {admin&&<QuotationTemplateAssistant key={id} id={id} token={token} code={data.code}/>}
   {admin&&<form onSubmit={save} style={{display:'block'}}>
    <p>Đơn giá, số lượng, giảm giá và thuế lấy từ đơn hàng. Chỉnh trong đơn để các tổng tiền tự đồng bộ.</p>
    {groups.map(([heading,fields],i)=><details key={heading} open={i===0?true:undefined}>
     <summary>{heading}</summary>
     {fields.map(([key,label,max])=><label key={key}>{label}
      {max>=1000||key==='signature'||key==='customerSignature'
       ?<textarea maxLength={max} value={draft[key]} disabled={busy} onChange={e=>change(key,e.target.value)}/>
       :<input type={key==='date'?'date':'text'} required={['date','code','title','companyName'].includes(key)} maxLength={max}
        value={draft[key]} disabled={busy} onChange={e=>change(key,e.target.value)}/>}
     </label>)}
    </details>)}
    <details><summary>Ước tính sản lượng điện mặt trời</summary>
     {([['panelCount','Số tấm pin',1000000,1],['watts','Công suất mỗi tấm (Wp)',10000,.0001],
      ['sunHours','Giờ nắng đỉnh (giờ/ngày)',24,.0001],['efficiency','Hiệu suất (%)',100,.0001]] as const).map(([key,label,max,step])=>
      <label key={key}>{label}<input type="number" min={step} max={max} step={step} value={draft[key]}
       disabled={busy} onChange={e=>change(key,e.target.value)}/></label>)}
    </details>
    <details><summary>Mô tả và hãng sản xuất theo từng dòng</summary>
     {draft.lines.map((line,index)=><fieldset key={line.id}>
      <legend>{data.lines[index].product.sku} · {data.lines[index].product.name}</legend>
      <label>Hạng mục / Model / Quy cách<textarea maxLength={2000} value={line.description} placeholder={data.lines[index].product.name}
       disabled={busy} onChange={e=>change('lines',draft.lines.map(row=>row.id===line.id?{...row,description:e.target.value}:row))}/></label>
      <label>Hãng sản xuất<input maxLength={160} value={line.manufacturer} placeholder={data.lines[index].product.origin}
       disabled={busy} onChange={e=>change('lines',draft.lines.map(row=>row.id===line.id?{...row,manufacturer:e.target.value}:row))}/></label>
     </fieldset>)}
    </details>
    <button disabled={busy}>Lưu dữ liệu báo giá</button>
   </form>}
  </>}
 </CatalogDialog>;
}
