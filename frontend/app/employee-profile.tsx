'use client';
import FormLauncher from './form-launcher';

import {useEffect,useState,type FormEvent} from 'react';
import QRCode from 'qrcode';
import AvatarInput from './avatar-input';
import CatalogDialog from './catalog-dialog';
import OfficeBank from './office-bank';
import {request} from './api-client';

type Profile={bio?:string;phone?:string;link?:string;links?:string[];avatar?:string};
type Member={id:string;employeeName:string;employeeCode:string;department:{name:string}};
type OwnProfile={userId:string;email:string;profile:Profile;memberships:(Member&{departmentId:string})[]};
const draftOf=(profile:Profile)=>({
 bio:profile.bio??'',avatar:profile.avatar??'',links:(profile.links??(profile.link?[profile.link]:[])).join('\n'),
});

function attendanceUrl(departmentId:string,memberId:string){
 const url=new URL(window.location.origin);
 url.search=new URLSearchParams({attendance:memberId,department:departmentId}).toString();
 return url.href;
}

function AttendanceQR({departmentId,memberId}:{departmentId:string;memberId:string}){
 const [qr,setQr]=useState<{url:string;image:string}|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{
  let current=true;
  setQr(null);setError(false);
  const url=attendanceUrl(departmentId,memberId);
  QRCode.toDataURL(url,{width:180,margin:2}).then(image=>{if(current)setQr({url,image})})
   .catch(()=>{if(current)setError(true)});
  return()=>{current=false};
 },[departmentId,memberId]);
 return error?<p role="alert">Không tạo được mã QR.</p>:qr&&<div>
  <a href={qr.url}><img src={qr.image} width={180} height={180} alt="Mã QR mở bảng chấm công"/></a>
  <p><a href={qr.url}>Mở bảng chấm công của nhân viên</a></p>
 </div>;
}

export function MemberProfile({token,departmentId,memberId,accountId,onClose}:{token:string;departmentId?:string;memberId?:string;accountId?:string;onClose:()=>void}){
 const [data,setData]=useState<{member:Omit<Member,'department'>&{department:Member['department']|null;departmentId?:string};profile:Profile}|null>(null);
 const [error,setError]=useState(''),[zoom,setZoom]=useState(false);
 useEffect(()=>{
  let active=true;
  const path=accountId?'office/account-profiles/'+encodeURIComponent(accountId):
   'office/departments/'+encodeURIComponent(departmentId??'')+'/member-profiles/'+encodeURIComponent(memberId??'');
  request<typeof data>(path,token)
   .then(value=>{if(active)setData(value)}).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[token,departmentId,memberId,accountId]);
 const links=data?data.profile.links??(data.profile.link?[data.profile.link]:[]):[];
 return <CatalogDialog title={data?.member.employeeName??'Hồ sơ nhân viên'} busy={false} onClose={onClose}>
  {error?<p role="alert">{error}</p>:!data?<p>Đang tải hồ sơ…</p>:<>
   {data.member.department&&<p>{data.member.employeeCode} · {data.member.department.name}</p>}
   {data.profile.avatar&&<button type="button" aria-label={zoom?'Thu nhỏ ảnh đại diện':'Phóng to ảnh đại diện'} onClick={()=>setZoom(v=>!v)} style={{padding:0,background:'transparent'}}>
    <img src={data.profile.avatar} alt={'Ảnh đại diện của '+data.member.employeeName} style={{display:'block',width:zoom?'min(75vw, 520px)':200,maxWidth:'100%',maxHeight:'65vh',objectFit:'contain'}}/>
   </button>}
   {data.profile.bio&&<p style={{whiteSpace:'pre-wrap'}}>{data.profile.bio}</p>}
   {links.length>0&&<ul>{links.map(url=><li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{url}</a></li>)}</ul>}
   {(departmentId||data.member.departmentId)&&data.member.id&&<AttendanceQR departmentId={departmentId??data.member.departmentId!} memberId={data.member.id}/>}
  </>}
 </CatalogDialog>;
}

export default function EmployeeProfile({token,bankAllowed,attendanceAllowed,onSaved}:{token:string;bankAllowed:boolean;attendanceAllowed:boolean;onSaved?:()=>void}){
 const [data,setData]=useState<OwnProfile|null>(null),[draft,setDraft]=useState(draftOf({})),[memberId,setMemberId]=useState('');
 const [busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  let active=true;
  request<OwnProfile>('office/me',token).then(value=>{
   if(active){setData(value);setDraft(draftOf(value.profile));setMemberId(value.memberships[0]?.id??'')}
  }).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[token]);
 async function save(e:FormEvent){
  e.preventDefault();if(busy||uploading)return;
  setBusy(true);setError('');setNotice('');
  try{
   await request('office/me/profile',token,{...draft,links:draft.links.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)},'POST',true);
   setNotice('Đã lưu hồ sơ.');onSaved?.();
  }catch(e){setError(e instanceof Error?e.message:'Không thể lưu hồ sơ.')}
  finally{setBusy(false)}
 }
 const member=data?.memberships.find(m=>m.id===memberId);
 return <section>
  <h2>Hồ sơ cá nhân</h2>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {data&&<>
   <p>{member?.employeeName??data.email}</p>
   <FormLauncher label="Chỉnh sửa hồ sơ" busy={busy||uploading}><form onSubmit={save}>{error&&<p role="alert">{error}</p>}
    <AvatarInput value={draft.avatar} onChange={avatar=>setDraft(v=>({...v,avatar}))} onBusy={setUploading} disabled={busy||uploading}/>
    <label>Giới thiệu bản thân<textarea maxLength={2000} value={draft.bio} onChange={e=>setDraft({...draft,bio:e.target.value})}/></label>
    <label>Trang web cá nhân (mỗi dòng một liên kết HTTPS)<textarea maxLength={5010} value={draft.links} onChange={e=>setDraft({...draft,links:e.target.value})}/></label>
    <button disabled={busy||uploading}>Lưu hồ sơ</button>
   </form></FormLauncher>
   {bankAllowed&&<OfficeBank token={token} selfId={data.userId} members={[{userId:data.userId,employeeName:member?.employeeName??data.email}]} admin={false}/>}
   {attendanceAllowed&&member&&<section className="panel">
    <h3>Mã QR bảng chấm công</h3>
    {data.memberships.length>1&&<label>Phòng ban<select value={memberId} onChange={e=>setMemberId(e.target.value)}>
     {data.memberships.map(m=><option key={m.id} value={m.id}>{m.department.name}</option>)}
    </select></label>}
    <AttendanceQR departmentId={member.departmentId} memberId={member.id}/>
   </section>}
  </>}
 </section>;
}

export function OwnProfilePage({token,onSaved,admin}:{token:string;onSaved:()=>void;admin:boolean}){
 const [policy,setPolicy]=useState<Record<string,boolean>|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  request<Record<string,boolean>>('office/module-restrictions',token).then(value=>{if(active)setPolicy(value)})
   .catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[token]);
 return <div className="panel">
  {error&&<p role="alert">{error}</p>}
  <EmployeeProfile token={token} onSaved={onSaved} bankAllowed={admin||(policy!==null&&policy.payroll!==false)}
   attendanceAllowed={admin||(policy!==null&&policy.attendance!==false)}/>
 </div>;
}

type AttendanceReport={member:Pick<Member,'employeeName'|'employeeCode'>;rows:{actualIn:string;actualOut:string|null;paidMinutes:number|null;status:string}[]};
const statuses:Record<string,string>={OPEN:'Đang làm',OPEN_PENDING:'Đang làm, cần duyệt',PENDING:'Chờ duyệt',APPROVED:'Đã duyệt',REJECTED:'Từ chối'};
const format=(date:string|null)=>date?new Date(date).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';

export function EmployeeAttendanceLink({token,departmentId,memberId}:{token:string;departmentId:string;memberId:string}){
 const [month,setMonth]=useState(()=>new Date(Date.now()+25200000).toISOString().slice(0,7));
 const [data,setData]=useState<AttendanceReport|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  setData(null);setError('');
  const query=new URLSearchParams({month,membershipId:memberId});
  request<AttendanceReport>('office/departments/'+encodeURIComponent(departmentId)+'/attendance/report?'+query,token,undefined,'GET',true)
   .then(value=>{if(active)setData(value)}).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[token,departmentId,memberId,month]);
 return <section className="panel">
  <label>Tháng chấm công<input type="month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value)}}/></label>
  {error?<p role="alert">{error}</p>:!data?<p>Đang tải bảng chấm công…</p>:<>
   <h2>{data.member.employeeName} · {data.member.employeeCode}</h2>
   {data.rows.length===0?<p>Chưa có bản ghi trong tháng này.</p>:<div className="table-scroll"><table>
    <thead><tr>{['Giờ vào','Giờ ra','Phút công','Trạng thái'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{data.rows.map((r,i)=><tr key={i}><td>{format(r.actualIn)}</td><td>{format(r.actualOut)}</td>
     <td>{r.status==='APPROVED'?r.paidMinutes??'—':'—'}</td><td>{statuses[r.status]??r.status}</td></tr>)}</tbody>
   </table></div>}
  </>}
 </section>;
}
