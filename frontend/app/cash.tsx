'use client';
import {hasRole, type RoleSelection} from './roles';
import {useEffect,useState,type FormEvent} from 'react';
import BankReconcile from './bank-reconcile';
import {request} from './api-client';
import CatalogDialog from './catalog-dialog';
import FinanceActions from './finance-actions';
import {excel,printReport} from './export-data';
type SummaryRow={month:string;start:string;initial:string;inflow:string;outflow:string;net:string;transferNet:string;end:string};
function CashSummary({token,revision}:{token:string;revision:number}){
 const [year,Y]=useState(()=>new Date(Date.now()+25200000).getUTCFullYear()),[data,D]=useState<SummaryRow[]|null>(null),[error,E]=useState('');
 useEffect(()=>{D(null);E('');if(!Number.isInteger(year)||year<2000||year>2099)return;let live=true;request<{year:number;months:SummaryRow[]}>('cash/summary?year='+year,token).then(r=>{if(live)D(r.months)}).catch(e=>{if(live)E(String(e))});return()=>{live=false}},[token,year,revision]);
 const headers=['Tháng','Đầu kỳ','Khởi tạo','Thu ngoài','Chi ngoài','Thuần','Chênh chuyển nội bộ','Cuối kỳ'];
 const keys=['start','initial','inflow','outflow','net','transferNet','end'] as const;
 const rows=[headers,...(data??[]).map(r=>[r.month,...keys.map(k=>r[k])])];
 return <div className="panel"><h2>Dòng tiền hợp nhất</h2><label>Năm<input type="number" min="2000" max="2099" value={year} onChange={e=>Y(Number(e.target.value))}/></label><p>Loại trừ chuyển nội bộ khỏi thu chi; số dư khởi tạo trình bày riêng. Chỉ phản ánh giao dịch đã ghi sổ tiền.</p>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Chọn năm hợp lệ hoặc chờ tải dữ liệu.</p>}<button disabled={!data} onClick={()=>void excel('dong-tien-'+year,rows).catch(e=>E(String(e)))}>Xuất Excel</button> <button disabled={!data} onClick={()=>printReport('Dòng tiền '+year,rows)}>In / PDF</button>{data?.some(r=>Number(r.transferNet)!==0)&&<p role="alert">Chênh lệch chuyển nội bộ: cần đối chiếu sổ tiền.</p>}<div className="table-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data?.map(r=><tr key={r.month}><td>{r.month}</td>{keys.map(k=><td key={k}>{fmt(r[k])}</td>)}</tr>)}</tbody></table></div></div>
}
type Account={id:string;code:string;name:string;kind:string;opening:string;balance:string};
type Entry={id:string;reference:string;date:string;amount:string;description:string;source:string};
type Ledger={items:Entry[];start:string;initial:string;inflow:string;outflow:string;end:string};
const fmt=(v:string|undefined)=>v===undefined?'—':Number(v).toLocaleString('vi-VN',{maximumFractionDigits:2})+' đ';
const local=(v:string)=>new Date(v).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
export default function Cash({token,role}:{token:string;role:RoleSelection}){
 const [accounts,A]=useState<Account[]>([]),[id,I]=useState(''),[month,M]=useState(()=>new Date(Date.now()+25200000).toISOString().slice(0,7)),[page,P]=useState(1),[ledger,L]=useState<Ledger|null>(null),[rev,R]=useState(0),[error,E]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false);
 const [code,C]=useState(''),[name,H]=useState(''),[accountKind,AK]=useState('CASH'),[opening,O]=useState('0'),[kind,K]=useState('IN'),[reference,F]=useState(''),[amount,V]=useState(''),[description,D]=useState(''),[destination,T]=useState('');
 const write=hasRole(role,'ADMIN','ACCOUNTANT'),read=write||hasRole(role,'DIRECTOR'),selected=accounts.find(a=>a.id===id);
 useEffect(()=>{if(!read)return;let active=true;request<Account[]>('cash/accounts',token).then(a=>{if(active){A(a);I(old=>a.some(x=>x.id===old)?old:a[0]?.id??'')}}).catch(e=>{if(active)E(e.message)});return()=>{active=false}},[token,read,rev]);
 useEffect(()=>{L(null);if(!read||!id)return;let active=true;request<Ledger>('cash/entries/'+encodeURIComponent(id)+'?month='+month+'&page='+page,token).then(v=>{if(active)L(v)}).catch(e=>{if(active)E(e.message)});return()=>{active=false}},[token,read,id,month,page,rev]);
 const [createForm,setCreateForm]=useState<'account'|'entry'|null>(null);
 function openCreate(form:NonNullable<typeof createForm>){E('');setCreateForm(form)}
 async function saveAccount(e:FormEvent){e.preventDefault();if(busy||!confirm('Tạo tài khoản với số dư đầu kỳ đã nhập?'))return;B(true);E('');N('');try{await request('cash/accounts',token,{code,name,kind:accountKind,opening});C('');H('');O('0');setCreateForm(null);N('Đã tạo tài khoản');R(v=>v+1)}catch(e){E(String(e))}finally{B(false)}}
 async function saveEntry(e:FormEvent){e.preventDefault();if(busy||!id||!confirm('Xác nhận ghi sổ tiền?'))return;B(true);E('');N('');try{await request('cash/entries',token,{accountId:id,kind,reference,amount,description,destination});F('');V('');D('');T('');P(1);setCreateForm(null);N('Đã ghi giao dịch');R(v=>v+1)}catch(e){E(String(e))}finally{B(false)}}
 const [correction,setCorrection]=useState<
  {kind:'accounts';id:string;code:string;name:string;accountKind:string;opening:string}|
  {kind:'entries';id:string;reference:string;amount:string;description:string}|null
 >(null);
 const [correctionError,setCorrectionError]=useState('');
 async function saveCorrection(e:FormEvent){
  e.preventDefault();if(busy||!correction)return;
  B(true);setCorrectionError('');
  const data=correction.kind==='accounts'?
   {code:correction.code,name:correction.name,kind:correction.accountKind,opening:correction.opening}:
   {reference:correction.reference,amount:correction.amount,description:correction.description};
  try{
   await request('cash/'+correction.kind+'/'+correction.id,token,data,'PUT',true);
   setCorrection(null);R(v=>v+1);
  }catch(e){setCorrectionError(e instanceof Error?e.message:'Không thể lưu thay đổi.')}
  finally{B(false)}
 }
 async function remove(kind:'accounts'|'entries',recordId:string,label:string){
  if(busy||!confirm('Xóa '+label+'? Số dư quỹ sẽ được tính lại.'))return;
  B(true);E('');
  try{
   await request('cash/'+kind+'/'+recordId,token,undefined,'DELETE',true);
   if(kind==='entries'&&ledger?.items.length===1&&page>1)P(page-1);
   R(v=>v+1);
  }catch(e){E(e instanceof Error?e.message:'Không thể xóa.')}
  finally{B(false)}
 }
 const rows=[['Mã giao dịch','Ngày','Nội dung','Nguồn','Số tiền có dấu VNĐ'],...(ledger?.items??[]).map(r=>[r.reference,local(r.date),r.description,r.source,r.amount])];
 if(!read)return <div className="panel">Bạn không có quyền xem sổ quỹ.</div>;
 return <>{correction&&<CatalogDialog title={correction.kind==='accounts'?'Sửa tài khoản tiền':'Sửa phiếu quỹ'} busy={busy} onClose={()=>setCorrection(null)}>
  <form onSubmit={saveCorrection}>
   {correctionError&&<p role="alert">{correctionError}</p>}
   {correction.kind==='accounts'?<>
    <label>Mã tài khoản<input required maxLength={100} value={correction.code} onChange={e=>setCorrection({...correction,code:e.target.value})}/></label>
    <label>Tên tài khoản<input required maxLength={200} value={correction.name} onChange={e=>setCorrection({...correction,name:e.target.value})}/></label>
    <label>Loại<select value={correction.accountKind} onChange={e=>setCorrection({...correction,accountKind:e.target.value})}><option value="CASH">Tiền mặt</option><option value="BANK">Ngân hàng</option></select></label>
    <label>Số dư đầu kỳ VNĐ<input type="number" required min="0" step="0.01" value={correction.opening} onChange={e=>setCorrection({...correction,opening:e.target.value})}/></label>
   </>:<>
    <label>Mã phiếu<input required maxLength={100} value={correction.reference} onChange={e=>setCorrection({...correction,reference:e.target.value})}/></label>
    <label>Số tiền VNĐ<input required type="number" min="0.01" step="0.01" value={correction.amount} onChange={e=>setCorrection({...correction,amount:e.target.value})}/></label>
    <label>Nội dung<input required maxLength={500} value={correction.description} onChange={e=>setCorrection({...correction,description:e.target.value})}/></label>
   </>}
   <button disabled={busy}>Lưu thay đổi</button>
   <button type="button" disabled={busy} onClick={()=>setCorrection(null)}>Hủy</button>
  </form>
 </CatalogDialog>}<CashSummary token={token} revision={rev}/><div className="panel"><h2>Quỹ tiền mặt và ngân hàng</h2><p>Sổ tiền VNĐ. Chuyển nội bộ không phải doanh thu hoặc chi phí. Thanh toán công nợ và chi phí đã trả được liên kết tự động; không lập lại phiếu thủ công cho các khoản đó.</p>{error&&!createForm&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<div className="metrics">{accounts.map(a=><div key={a.id}><button type="button" disabled={busy} className="dashboard-metric" onClick={()=>{I(a.id);P(1);T('')}}><small>{a.code} · {a.kind==='CASH'?'Tiền mặt':'Ngân hàng'}</small><strong>{a.name}</strong><span>{fmt(a.balance)}</span></button>{hasRole(role,'ADMIN')&&<div>
  <FinanceActions label={'tài khoản '+a.code} disabled={busy}
   onEdit={()=>{setCorrectionError('');setCorrection({kind:'accounts',id:a.id,code:a.code,name:a.name,accountKind:a.kind,opening:a.opening})}}
   onDelete={()=>void remove('accounts',a.id,'tài khoản '+a.code)}/>
 </div>}</div>)}</div>{hasRole(role,'ADMIN')&&<button type="button" className="module-primary" disabled={busy} onClick={()=>openCreate('account')}>Thêm tài khoản tiền</button>}
 {createForm==='account'&&<CatalogDialog title="Thêm tài khoản tiền" busy={busy} onClose={()=>{setCreateForm(null);E('')}}><form onSubmit={saveAccount}>{error&&<p role="alert">{error}</p>}<label>Mã<input required maxLength={100} value={code} onChange={e=>C(e.target.value)}/></label><label>Tên<input required maxLength={200} value={name} onChange={e=>H(e.target.value)}/></label><label>Loại<select value={accountKind} onChange={e=>AK(e.target.value)}><option value="CASH">Tiền mặt</option><option value="BANK">Ngân hàng</option></select></label><label>Số dư đầu kỳ VNĐ<input required pattern="[0-9]+([.][0-9]{1,2})?" inputMode="decimal" value={opening} onChange={e=>O(e.target.value)}/></label><button disabled={busy}>Tạo tài khoản</button></form></CatalogDialog>}</div><div className="panel"><label>Tài khoản<select value={id} disabled={busy} onChange={e=>{I(e.target.value);P(1);T('')}}><option value="">Chọn tài khoản</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></label>{write&&id&&<button type="button" className="module-primary" disabled={busy} onClick={()=>openCreate('entry')}>Lập phiếu thu / chi / chuyển tiền</button>}
 {createForm==='entry'&&<CatalogDialog title="Lập phiếu thu / chi / chuyển tiền" busy={busy} onClose={()=>{setCreateForm(null);E('')}}><form onSubmit={saveEntry}>{error&&<p role="alert">{error}</p>}<label>Loại<select value={kind} onChange={e=>K(e.target.value)}><option value="IN">Thu</option><option value="OUT">Chi</option><option value="TRANSFER">Chuyển nội bộ</option></select></label>{kind==='TRANSFER'&&<label>Tài khoản nhận<select required value={destination} onChange={e=>T(e.target.value)}><option value="">Chọn tài khoản nhận</option>{accounts.filter(a=>a.id!==id).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}<label>Mã phiếu<input required maxLength={100} value={reference} onChange={e=>F(e.target.value)}/></label><label>Số tiền VNĐ<input required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" value={amount} onChange={e=>V(e.target.value)}/></label><label>Nội dung<input required maxLength={500} value={description} onChange={e=>D(e.target.value)}/></label><button disabled={busy}>Ghi sổ ngày hiện tại</button></form></CatalogDialog>}<label>Tháng<input type="month" value={month} onChange={e=>{M(e.target.value);P(1)}}/></label><button onClick={()=>R(v=>v+1)}>Làm mới</button><div className="metrics">{[['Đầu kỳ',ledger?.start],['Số dư khởi tạo trong kỳ',ledger?.initial],['Tổng thu',ledger?.inflow],['Tổng chi',ledger?.outflow],['Cuối kỳ',ledger?.end]].map(([label,v])=><div key={label}><small>{label}</small><strong>{fmt(v)}</strong></div>)}</div>{selected?.kind==='BANK'&&<BankReconcile key={id+month+rev} token={token} accountId={id} month={month}/>}<p>Tổng thu chi của từng tài khoản bao gồm chuyển nội bộ. Xuất Excel chỉ gồm trang đang xem.</p><button disabled={!ledger} onClick={()=>void excel('so-quy-'+month+'-'+page,rows).catch(e=>E(String(e)))}>Xuất Excel</button><div className="table-scroll"><table><thead><tr><th>Mã phiếu</th><th>Ngày</th><th>Nội dung</th><th>Nguồn</th><th>Thu / chi</th><th>Thao tác</th></tr></thead><tbody>{ledger?.items.map(r=><tr key={r.id}><td>{r.reference}</td><td>{local(r.date)}</td><td>{r.description}</td><td>{r.source}</td><td>{fmt(r.amount)}</td><td><button onClick={()=>{try{printReport('Phiếu '+(Number(r.amount)>0?'thu':'chi')+' '+r.reference,[['Thông tin','Giá trị'],['Tài khoản',selected?.name],['Ngày',local(r.date)],['Nội dung',r.description],['Số tiền VNĐ',r.amount],['Nguồn',r.source],['Người lập / Kế toán / Người duyệt','Ký xác nhận']])}catch(e){E(String(e))}}}>In / PDF</button>{hasRole(role,'ADMIN')&&r.source==='MANUAL'&&<>
  {' '}<FinanceActions label={'phiếu quỹ '+r.reference} disabled={busy}
   onEdit={()=>{setCorrectionError('');setCorrection({kind:'entries',id:r.id,reference:r.reference,amount:r.amount.replace(/^-/,''),description:r.description})}}
   onDelete={()=>void remove('entries',r.id,'phiếu quỹ '+r.reference)}/>
 </>}</td></tr>)}</tbody></table></div><button disabled={page===1} onClick={()=>P(v=>v-1)}>Trước</button> Trang {page} <button disabled={!ledger||ledger.items.length<50} onClick={()=>P(v=>v+1)}>Sau</button></div></>
}
