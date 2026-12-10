'use client';
import FormLauncher from './form-launcher';
import {useState,useEffect,useRef} from 'react';
import QRCode from 'qrcode';
import {bankAccountQR} from './vietqr';
import {vietqrBanks} from './vietqr-banks';
import {request} from './api-client';
type Bank={bankName:string;bin:string;account:string;holder:string};
const empty:Bank={bankName:'',bin:'',account:'',holder:''};
export default function OfficeBank({token,departmentId,members,admin,selfId}:{token:string;departmentId?:string;selfId?:string;members:{userId:string;employeeName:string}[];admin:boolean}){
 const [id,I]=useState(''),[bank,B]=useState<Bank>(empty),[error,E]=useState(''),[notice,N]=useState(''),[ready,R]=useState(false),[busy,U]=useState(false);const lock=useRef(false);
 useEffect(()=>{I(v=>members.some(m=>m.userId===v)?v:members.length===1?members[0].userId:'')},[members]);
 useEffect(()=>{
  let live=true;R(false);B(empty);E('');N('');
  if(id){
   const bank=selfId?request<{bank:Bank|null}>('office/me/bank',token).then(r=>r.bank):
    request<Bank|null>('office/departments/'+encodeURIComponent(departmentId??'')+'/bank-details/'+encodeURIComponent(id),token);
   bank.then(v=>{if(live){B(v??empty);R(true)}}).catch(e=>{if(live)E(e.message)});
  }
  return()=>{live=false};
 },[id,departmentId,token,selfId]);
 const [qr,setQr]=useState<{image:string;payload:string}|null>(null);
 const payload=bank.bankName.trim()&&bank.holder.trim()&&/^9704\d{2}$/.test(bank.bin)&&/^\d{6,34}$/.test(bank.account)
  ?bankAccountQR(bank.bin,bank.account):'';
 useEffect(()=>{
  let active=true;
  setQr(null);
  if(payload)QRCode.toDataURL(payload,{width:180,margin:2}).then(image=>{if(active)setQr({image,payload})}).catch(()=>{});
  return()=>{active=false};
 },[payload]);
 return <section className="panel"><h3>Thông tin ngân hàng</h3>{!selfId&&<label>Nhân viên<select disabled={busy} value={id} onChange={e=>I(e.target.value)}><option value="">Chọn nhân viên</option>{members.map(m=><option key={m.userId} value={m.userId}>{m.employeeName}</option>)}</select></label>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{ready&&<FormLauncher label="Cập nhật tài khoản ngân hàng" busy={busy}><form onSubmit={async e=>{e.preventDefault();if(lock.current)return;lock.current=true;U(true);E('');N('');try{await request('office/bank-details',token,{...bank,userId:id},'POST',true);N('Đã lưu thông tin ngân hàng')}catch(e){E(e instanceof Error?e.message:'Không thể lưu')}finally{lock.current=false;U(false)}}}>{error&&<p role="alert">{error}</p>}<label>Ngân hàng<select required value={bank.bin} disabled={busy} onChange={e=>{
    const selected=vietqrBanks.find(option=>option.bin===e.target.value);
    if(selected)B(v=>({...v,bankName:selected.name,bin:selected.bin}));
   }}>
    <option value="" disabled>Chọn ngân hàng</option>
    {bank.bin&&!vietqrBanks.some(option=>option.bin===bank.bin)&&<option value={bank.bin}>{bank.bankName} (đã lưu)</option>}
    {vietqrBanks.map(option=><option key={option.bin} value={option.bin}>{option.name}</option>)}
   </select></label>
   <label>Số tài khoản<input required value={bank.account} disabled={busy} maxLength={34} pattern="[0-9]{6,34}" inputMode="numeric" onChange={e=>B(v=>({...v,account:e.target.value}))}/></label>
   <label>Chủ tài khoản<input required value={bank.holder} disabled={busy} maxLength={100} onChange={e=>B(v=>({...v,holder:e.target.value}))}/></label>
   <p>{admin?'Admin có thể cập nhật thông tin.':'Chỉ được lưu thông tin của chính mình; quản lý có quyền xem theo phòng ban.'} Chưa xác minh với ngân hàng.</p><button disabled={busy}>Lưu thông tin ngân hàng</button></form></FormLauncher>}
 {ready&&qr&&qr.payload===payload&&<figure>
  <img src={qr.image} width={180} height={180} alt="Mã VietQR tài khoản ngân hàng"/>
  <figcaption>{bank.bankName} · {bank.holder} · {bank.account}</figcaption>
 </figure>}</section>
}
