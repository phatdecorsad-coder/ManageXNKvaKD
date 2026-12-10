'use client';
import {hasRole, type RoleSelection} from './roles';
import ExportButtons from './export-buttons';
import CatalogDialog from './catalog-dialog';
import {useEffect,useState,type FormEvent} from 'react';
import {request} from './api-client';
import FinanceActions,{correctedDate,financeDate} from './finance-actions';
const categories=['Mặt bằng','Điện nước','Nhân sự','Marketing','Internet','Phần mềm','Vận chuyển nội địa','Văn phòng','Bảo hành','Khấu hao','Tài chính','Khác'];
type Expense={id:string;reference:string;date:string;category:string;description:string;netAmount:string;nonDeductibleVat:string;paidAmount:string;accountId:string|null};
type Ledger={items:Expense[];count:number;groups:{category:string;expense:string;paid:string}[]};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const blank=()=>({reference:'',date:today(),category:categories[0],description:'',netAmount:'',nonDeductibleVat:'0',paidAmount:'0'});
export default function Expenses({token,role}:{token:string;role:RoleSelection}){
 const [month,M]=useState(()=>today().slice(0,7)),[category,C]=useState(''),[page,P]=useState(1),[data,D]=useState<Ledger|null>(null),[revision,R]=useState(0),[error,E]=useState(''),[busy,B]=useState(false),[draft,F]=useState(blank),[open,O]=useState(false);
 const write=hasRole(role,'ADMIN','ACCOUNTANT');
 const [cashAccounts,CA]=useState<{id:string;name:string;code:string}[]>([]),[accountId,AI]=useState('');
 useEffect(()=>{if(!write)return;let live=true;request<{id:string;name:string;code:string}[]>('cash/accounts',token).then(v=>{if(live)CA(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[token,write]);
 useEffect(()=>{D(null);if(!/^\d{4}-\d{2}$/.test(month))return;let live=true;const [y,m]=month.split('-').map(Number);const next=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);const query=new URLSearchParams({from:month+'-01T00:00:00+07:00',to:next+'T00:00:00+07:00',page:String(page),category});request<Ledger>('expenses?'+query.toString(),token).then(v=>{if(live)D(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[token,month,category,page,revision]);
 const [editing,setEditing]=useState<Expense|null>(null);
 function reset(){
  setEditing(null);F(blank());AI('');O(false);
 }
 function edit(row:Expense){
  setEditing(row);E('');O(true);AI(row.accountId??'');
  const {reference,date,category,description,netAmount,nonDeductibleVat,paidAmount}=row;
  F({reference,date:financeDate(date),category,description,netAmount,nonDeductibleVat,paidAmount});
 }
 async function save(e:FormEvent){
  e.preventDefault();if(busy)return;
  B(true);E('');
  try{
   await request(editing?'expenses/'+editing.id:'expenses',token,{...draft,accountId,date:correctedDate(draft.date,editing?.date)},editing?'PUT':'POST',true);
   M(draft.date.slice(0,7));C('');P(1);reset();R(v=>v+1);
  }catch(e){E(e instanceof Error?e.message:'Không thể lưu')}
  finally{B(false)}
 }
 async function remove(row:Expense){
  if(busy||!confirm('Xóa chi phí '+row.reference+' và cập nhật sổ quỹ liên kết?'))return;
  B(true);E('');
  try{
   await request('expenses/'+row.id,token,undefined,'DELETE',true);
   if(editing?.id===row.id)reset();
   if(data?.items.length===1&&page>1)P(page-1);
   R(v=>v+1);
  }catch(e){E(e instanceof Error?e.message:'Không thể xóa')}
  finally{B(false)}
 }
 const fmt=(v:number|string)=>Number(v).toLocaleString('vi-VN',{maximumFractionDigits:2})+' đ';
 const sum=data?.groups.reduce((s,g)=>s+Number(g.expense),0),paid=data?.groups.reduce((s,g)=>s+Number(g.paid),0);
 return <div className="panel"><ExportButtons name={'Chi-phi-'+month+'-trang-'+page} scope="Kỳ và nhóm đã chọn, trang hiện tại" rows={[[ 'Mã','Ngày','Nhóm','Nội dung','Chưa VAT','VAT không khấu trừ','Đã thanh toán'],...(data?.items??[]).map(r=>[r.reference,r.date,r.category,r.description,r.netAmount,r.nonDeductibleVat,r.paidAmount])]}/>{error&&!open&&<p role="alert">{error}</p>}<label>Kỳ ghi nhận<input type="month" value={month} onChange={e=>{M(e.target.value);P(1)}}/></label><label>Nhóm chi phí<select value={category} onChange={e=>{C(e.target.value);P(1)}}><option value="">Tất cả</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><div className="metrics"><div className="panel"><p>Chi phí tính vào lãi lỗ</p><strong>{sum==null?'—':fmt(sum)}</strong></div><div className="panel"><p>Đã thanh toán (theo khoản ghi nhận trong kỳ)</p><strong>{paid==null?'—':fmt(paid)}</strong></div></div>{write&&<button disabled={busy} onClick={()=>{reset();E('');O(true)}}>+ Ghi nhận chi phí</button>}{open&&<CatalogDialog title={editing?'Sửa chi phí '+editing.reference:'Ghi nhận chi phí'} busy={busy} onClose={reset}><form onSubmit={save} aria-label={editing?'Sửa chi phí':'Ghi nhận chi phí'}>{error&&<p role="alert">{error}</p>}<label>Mã chi phí<input required value={draft.reference} onChange={e=>F(v=>({...v,reference:e.target.value}))}/></label><label>Ngày ghi nhận<input required type="date" value={draft.date} onChange={e=>F(v=>({...v,date:e.target.value}))}/></label><label>Nhóm<select value={draft.category} onChange={e=>F(v=>({...v,category:e.target.value}))}>{[...new Set([...categories,draft.category])].map(c=><option key={c}>{c}</option>)}</select></label><label>Nội dung / tham chiếu chứng từ<input required value={draft.description} onChange={e=>F(v=>({...v,description:e.target.value}))}/></label>{([['netAmount','Chi phí chưa VAT'],['nonDeductibleVat','VAT không khấu trừ'],['paidAmount','Đã thanh toán']] as const).map(([k,l])=><label key={k}>{l}<input required type="number" min="0" step="0.01" value={draft[k]} onChange={e=>F(v=>({...v,[k]:e.target.value}))}/></label>)}{Number(draft.paidAmount)>0&&<label>Tài khoản tiền<select required value={accountId} onChange={e=>AI(e.target.value)}><option value="">Chọn quỹ / ngân hàng</option>{cashAccounts.map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></label>}<p>Chi phí tính vào lãi lỗ: {fmt(Number(draft.netAmount)+Number(draft.nonDeductibleVat))}</p><p>Không nhập lại chi phí đã tính vào giá vốn hoặc logistics xuất khẩu.</p><button disabled={busy||(Number(draft.paidAmount)>0&&!accountId)}>Lưu chi phí</button> <button type="button" disabled={busy} onClick={reset}>Hủy</button></form></CatalogDialog>}<h3>Chi phí theo nhóm</h3>{data?.groups.map(g=><div key={g.category}><p>{g.category}: {fmt(g.expense)}</p><progress max={sum||1} value={Number(g.expense)}/></div>)}<h3>Sổ chi phí</h3><div className="table-scroll"><table><thead><tr>{['Mã','Ngày','Nhóm','Nội dung','Chưa VAT','VAT không khấu trừ','Chi phí','Đã thanh toán'].map(t=><th key={t}>{t}</th>)}{hasRole(role,'ADMIN')&&<th>Thao tác</th>}</tr></thead><tbody>{data?.items.map(r=><tr key={r.id}><td>{r.reference}</td><td>{new Date(r.date).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td><td>{r.category}</td><td>{r.description}</td><td>{fmt(r.netAmount)}</td><td>{fmt(r.nonDeductibleVat)}</td><td>{fmt(Number(r.netAmount)+Number(r.nonDeductibleVat))}</td><td>{fmt(r.paidAmount)}</td>{hasRole(role,'ADMIN')&&<td><FinanceActions label={'chi phí '+r.reference} disabled={busy} onEdit={()=>edit(r)} onDelete={()=>void remove(r)}/></td>}</tr>)}</tbody></table></div><p>{data?.count??'—'} khoản chi phí</p><button disabled={page===1} onClick={()=>P(v=>v-1)}>Trước</button> <button disabled={!data||page*50>=data.count} onClick={()=>P(v=>v+1)}>Sau</button></div>
}
