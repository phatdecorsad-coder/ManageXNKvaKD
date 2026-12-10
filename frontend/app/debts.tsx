'use client';
import {hasRole, type RoleSelection} from './roles';
import {excel} from './export-data';
import ExportButtons from './export-buttons';
import {useEffect,useState,type FormEvent} from 'react';
import {request} from './api-client';
import FinanceActions,{correctedDate,financeDate} from './finance-actions';
type Debt={id:string;code:string;partner:string;amount:string;paid:string;remaining:string;dueAt:string|null;overdue:boolean};
type Payment={id:string;reference:string;date:string;amountVnd:string;accountId:string|null};
export default function Debts({token,role,mode}:{token:string;role:RoleSelection;mode:string}){
 const [rows,S]=useState<Debt[]>([]),[page,P]=useState(1),[revision,R]=useState(0),[error,E]=useState(''),[selected,D]=useState<Debt|null>(null),[history,H]=useState<Payment[]>([]),[reference,F]=useState(''),[date,T]=useState(''),[amount,A]=useState(''),[busy,B]=useState(false);
 const [opening,O]=useState(false),[importRows,IR]=useState<Record<string,string>[]>([]),[notice,N]=useState('');
 const type=mode==='Phải trả'?'PAYABLE':'RECEIVABLE';
 async function load(f?:File){IR([]);N('');if(!f)return;B(true);try{if(f.size>5000000||!/\.xlsx$/i.test(f.name))throw Error('Chọn XLSX tối đa 5 MB');const {Workbook}=await import('exceljs');const w=new Workbook();await w.xlsx.load(await f.arrayBuffer());const s=w.worksheets[0];if(!s||s.rowCount>10001||s.columnCount>100)throw Error('Bảng vượt giới hạn');const labels=['Mã công nợ','Mã đối tác','Số dư VNĐ','Hạn thanh toán'];if(labels.some((l,i)=>s.getRow(1).getCell(i+1).text.trim()!==l))throw Error('Tiêu đề không đúng mẫu');const seen=new Set<string>(),data:Record<string,string>[]=[];for(let i=2;i<=s.rowCount;i++){const row=s.getRow(i);const [code,partnerCode,amount,due]=labels.map((_,j)=>{const c=row.getCell(j+1);if(c.type===6)throw Error('Không hỗ trợ công thức');return c.text.trim()});if(!code&&!partnerCode&&!amount&&!due)continue;if(!code||!partnerCode||seen.has(code)||!/^\d{1,18}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error('Dữ liệu không hợp lệ dòng '+i);seen.add(code);data.push({code,partnerCode,amount,type,dueAt:due?due+'T00:00:00+07:00':''})}if(!data.length)throw Error('Không có dữ liệu');IR(data)}catch(e){N(String(e))}finally{B(false)}}
 async function importDebts(){if(busy||!importRows.length||!confirm('Nhập '+importRows.length+' khoản công nợ đầu kỳ?'))return;B(true);let done=0,created=0;try{for(let i=0;i<importRows.length;i+=100){const batch=importRows.slice(i,i+100);const r=await request<{created:number;skipped:string[]}>('opening-debts/import',token,batch);done+=batch.length;created+=r.created;N('Đã xử lý '+done+'; thêm '+created+'; bỏ qua '+(done-created))}IR([])}catch(e){N('Dừng sau '+done+' dòng: '+String(e))}finally{B(false);R(v=>v+1)}}
 const write=hasRole(role,'ADMIN','ACCOUNTANT');
 const [cashAccounts,CA]=useState<{id:string;name:string;code:string}[]>([]),[accountId,AI]=useState('');
 useEffect(()=>{if(!write)return;let live=true;request<{id:string;name:string;code:string}[]>('cash/accounts',token).then(v=>{if(live)CA(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[token,write]);
 useEffect(()=>{let live=true;request<Debt[]>((opening?'opening-debts':'balances')+'?type='+type+'&page='+page,token).then(v=>{if(live){S(v);D(old=>v.find(r=>r.id===old?.id)??null)}}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[token,mode,page,revision,opening,type]);
 const id=selected?.id;
 useEffect(()=>{H([]);if(!id)return;let live=true;request<Payment[]>(opening?'opening-debts/'+id+'/payments':'payments/'+id,token).then(v=>{if(live)H(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[id,token,revision,opening]);
 const [editing,setEditing]=useState<Payment|null>(null);
 const paymentPath=opening?'opening-payments':'payments';
 function reset(){
  setEditing(null);F('');T('');A('');AI('');
 }
 function edit(row:Payment){
  setEditing(row);F(row.reference);T(financeDate(row.date));A(row.amountVnd);AI(row.accountId??'');E('');
 }
 async function save(e:FormEvent){
  e.preventDefault();if(busy||!id)return;
  B(true);E('');
  try{
   await request(editing?paymentPath+'/'+editing.id:paymentPath,token,{
    reference,orderId:id,debtId:id,date:correctedDate(date,editing?.date),amountVnd:amount,accountId,
   },editing?'PUT':'POST',true);
   reset();R(v=>v+1);
  }catch(e){E(e instanceof Error?e.message:'Lỗi thanh toán')}
  finally{B(false)}
 }
 async function remove(row:Payment){
  if(busy||!confirm('Xóa ghi nhận thanh toán '+row.reference+' và cập nhật công nợ, sổ quỹ?'))return;
  B(true);E('');
  try{
   await request(paymentPath+'/'+row.id,token,undefined,'DELETE',true);
   if(editing?.id===row.id)reset();
   R(v=>v+1);
  }catch(e){E(e instanceof Error?e.message:'Không thể xóa thanh toán')}
  finally{B(false)}
 }
 const fmt=(v:string|number)=>Number(v).toLocaleString('vi-VN',{maximumFractionDigits:2})+' đ';
 const day=(v:string|null)=>v?new Date(v).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';
 return <div className="panel"><label><input type="checkbox" checked={opening} disabled={busy} onChange={e=>{O(e.target.checked);S([]);D(null);P(1);IR([]);N('');reset()}}/> Công nợ đầu kỳ</label>{opening&&hasRole(role,'ADMIN')&&<details><summary>Import số dư đầu kỳ</summary><button type="button" onClick={()=>void excel("mau-cong-no",[[ "Mã công nợ","Mã đối tác","Số dư VNĐ","Hạn thanh toán"]]).catch(e=>N(String(e)))}>Tải mẫu Excel</button><p>Hạn thanh toán nhập dạng văn bản YYYY-MM-DD hoặc để trống.</p><input type="file" accept=".xlsx" disabled={busy} onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/>{importRows.length>0&&<><p>{importRows.length} dòng; xem trước 10 dòng</p><table><tbody>{importRows.slice(0,10).map(r=><tr key={r.code}><td>{r.code}</td><td>{r.partnerCode}</td><td>{r.amount}</td><td>{r.dueAt}</td></tr>)}</tbody></table><button disabled={busy} onClick={()=>void importDebts()}>Xác nhận nhập</button></>}{notice&&<p role="status">{notice}</p>}</details>}<ExportButtons name={mode+(opening?'-dau-ky':'')+'-trang-'+page} scope="Trang công nợ hiện tại" rows={[[ 'Mã đơn','Đối tác','Tổng thanh toán VNĐ','Đã thanh toán','Còn lại','Hạn','Quá hạn'],...rows.map(r=>[r.code,r.partner,r.amount,r.paid,r.remaining,day(r.dueAt),r.overdue?'Có':'Không'])]}/>{error&&<p role="alert">{error}</p>}<p>{opening?'Số dư chuyển tiếp, không tính vào doanh thu hoặc chi phí kỳ hiện tại.':'Công nợ theo tổng thanh toán của đơn đã hoàn tất, gồm thuế và khoản cộng đã ghi trên đơn.'}</p><div className="table-scroll"><table><thead><tr>{['Mã đơn','Đối tác','Tổng thanh toán','Đã thanh toán','Còn lại','Hạn','Trạng thái','Chi tiết'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.code}</td><td>{r.partner}</td><td>{fmt(r.amount)}</td><td>{fmt(r.paid)}</td><td>{fmt(r.remaining)}</td><td>{day(r.dueAt)}</td><td>{Number(r.remaining)===0?'Đã thanh toán':r.overdue?'Quá hạn':'Còn nợ'}</td><td><button disabled={busy} onClick={()=>{D(r);reset()}}>Chi tiết</button></td></tr>)}</tbody></table></div><button disabled={busy||page===1} onClick={()=>{D(null);reset();P(v=>v-1)}}>Trước</button> <button disabled={busy||rows.length<50} onClick={()=>{D(null);reset();P(v=>v+1)}}>Sau</button>{selected&&<section><h2>{selected.code} · {selected.partner}</h2><p>Còn lại: {fmt(selected.remaining)}</p>{write&&(editing||Number(selected.remaining)>0)&&<form onSubmit={save} aria-label={editing?'Sửa phiếu thanh toán':'Ghi thanh toán'}>{editing&&<h3>Sửa phiếu {editing.reference}</h3>}<label>Mã phiếu<input required value={reference} onChange={e=>F(e.target.value)}/></label><label>Ngày thanh toán<input required type="date" value={date} onChange={e=>T(e.target.value)}/></label><label>Số tiền VNĐ<input required type="number" min="0.01" step="0.01" max={editing?undefined:selected.remaining} value={amount} onChange={e=>A(e.target.value)}/></label><label>Tài khoản tiền<select required  value={accountId} onChange={e=>AI(e.target.value)}><option value="">Chọn quỹ / ngân hàng</option>{cashAccounts.map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></label><button disabled={busy||!accountId}>{editing?'Lưu phiếu thanh toán':mode==='Phải trả'?'Ghi nhận chi tiền':'Ghi nhận thu tiền'}</button>{editing&&<button type="button" disabled={busy} onClick={reset}>Hủy sửa</button>}</form>}<h3>Lịch sử thanh toán</h3><table><thead><tr><th>Mã phiếu</th><th>Ngày</th><th>Số tiền</th>{hasRole(role,'ADMIN')&&<th>Thao tác</th>}</tr></thead><tbody>{history.map(p=><tr key={p.id}><td>{p.reference}</td><td>{day(p.date)}</td><td>{fmt(p.amountVnd)}</td>{hasRole(role,'ADMIN')&&<td><FinanceActions label={'phiếu thanh toán '+p.reference} disabled={busy} onEdit={()=>edit(p)} onDelete={()=>void remove(p)}/></td>}</tr>)}</tbody></table></section>}</div>
}
