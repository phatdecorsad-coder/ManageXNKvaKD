'use client';
import AttendanceImport from './office-attendance-import';
import FormLauncher from './form-launcher';
import {useEffect,useState,useRef} from 'react';
import {request} from './api-client';
import {notifyAction} from './action-feedback';
import CatalogDialog from './catalog-dialog';
import {officeExport,type OfficeFormat} from './office-export';
type Member={id:string;manager?:boolean;isSelf?:boolean;employeeName:string;employeeCode:string;approved:boolean};
type Shift={id:string;breakMinutes:number;membershipId:string;startsAt:string;endsAt:string;location:{name:string}};
type Evidence={replacementReason?:string|null;canReplace?:boolean;canRequest?:boolean;id:string;kind:string;latitude:number;longitude:number;accuracy:number};
type Attendance={id:string;shiftId:string|null;breakMinutes:number;plannedEnd?:string|null;shift?:{endsAt:string}|null;membershipId:string;actualIn:string;actualOut:string|null;roundedIn?:string;roundedOut?:string|null;paidMinutes:number|null;periodPaidMinutes?:number|null;overtimeRate:string|null;workName?:string|null;fixedPay?:string|null;status:string;reason:string;membership:{employeeName:string;employeeCode:string};evidence:Evidence[];canEdit:boolean;canGrantEdit:boolean;editGrantActive:boolean};
type ReportRow=Pick<Attendance,'actualIn'|'actualOut'|'breakMinutes'|'paidMinutes'|'periodPaidMinutes'|'roundedIn'|'roundedOut'|'status'|'reason'|'membership'>;
type EditForm={id:string;name:string;mode:'edit'|'grant';actualIn:string;actualOut:string;breakMinutes:string;reason:string;oneTime:boolean;overtimeRate?:string};
const dateInput=(value:string|null)=>value?new Date(Date.parse(value)+25200000).toISOString().slice(0,19):'';
const vnDay=()=>new Date(Date.now()+25200000).toISOString().slice(0,10);
const zone='Asia/Ho_Chi_Minh';
const fmt=(s:string|null)=>s?new Date(s).toLocaleString('vi-VN',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}):'';
const rounded=(s?:string|null)=>s?new Date(s).toLocaleTimeString('vi-VN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'—';
const labels:Record<string,string>={OPEN:'Đang làm',OPEN_PENDING:'Đang làm, cần duyệt',PENDING:'Chờ duyệt',APPROVED:'Đã duyệt',REJECTED:'Từ chối'};
function rawHeif(file:File,mime:string){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('Không đọc được ảnh từ thiết bị.'));
  reader.onload=()=>resolve('data:'+mime+';base64,'+String(reader.result).split(',')[1]);
  reader.readAsDataURL(file);
 });
}
const isHeif=(photo:string)=>/^data:image\/hei[cf];/.test(photo);
async function photoData(file:File){
 const heif=/\.hei[cf]$/i.test(file.name)||/^image\/hei[cf]$/.test(file.type);
 if((!heif&&!file.type.startsWith('image/'))||file.size>15*1024*1024)throw new Error('Chọn ảnh tối đa 15 MB.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;
  try{await img.decode();}
  catch{
   if(heif&&file.size<=2*1024*1024)return rawHeif(file,/heic$/i.test(file.name)||file.type==='image/heic'?'image/heic':'image/heif');
   throw new Error(heif?'Ảnh HEIC/HEIF chưa xem được. Chọn ảnh tối đa 2 MiB hoặc chuyển sang JPEG.':'Trình duyệt không đọc được ảnh. Hãy thử ảnh JPEG hoặc PNG.');
  }
  const scale=Math.min(1,1280/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Không thể xử lý ảnh');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',0.8);
  if(data.length>2796200)throw new Error('Ảnh sau nén vượt 2 MiB.');
  return data;
 }finally{URL.revokeObjectURL(url);}
}
function Preview({photo,label}:{photo:string;label:string}){
 return isHeif(photo)?<p>Ảnh HEIC/HEIF · <a href={photo} download={'minh-chung.'+(photo.startsWith('data:image/heic;')?'heic':'heif')}>Tải ảnh</a></p>:
  <img src={photo} alt={label} style={{maxWidth:'100%',maxHeight:240,objectFit:'contain'}}/>;
}
export default function OfficeAttendance({token,departmentId,departmentName,members,onClose,admin,onViewProfile}:{token:string;departmentId:string;departmentName:string;members:Member[];onClose:()=>void;admin:boolean;onViewProfile?:(id:string)=>void}){
 const [month,M]=useState(vnDay().slice(0,7)),[rows,R]=useState<Attendance[]>([]),[shifts,S]=useState<Shift[]>([]),[member,I]=useState(''),[shift,H]=useState(''),[photo,P]=useState(''),[gps,G]=useState<{latitude:number;longitude:number;accuracy:number;gpsAt:number}|null>(null),[reason,N]=useState(''),[error,E]=useState(''),[notice,T]=useState(''),[busy,B]=useState(false),[loading,L]=useState(true),[rev,V]=useState(0),[page,Q]=useState(1);
 const [viewPhoto,VP]=useState(''); const [formOpen,FO]=useState(false),[cameraOn,CO]=useState(false);const [facing,FC]=useState<'user'|'environment'>('environment'),[cameraBusy,CB]=useState(false);const cameraGeneration=useRef(0);const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null);const [now,NN]=useState(Date.now());const [planned,PL]=useState(''),[rest,BR]=useState('60');const canApprove=admin||members.some(m=>m.isSelf&&m.approved&&m.manager);const own=members.filter(m=>m.isSelf&&m.approved); const [workMode,setWorkMode]=useState<'hourly'|'fixed'|''>(''),[workName,setWorkName]=useState('');const [nextDay,setNextDay]=useState(false),[actualRest,setActualRest]=useState(''),[employeeSearch,setEmployeeSearch]=useState('');const requestId=useRef('');const photoAt=useRef<number|null>(null);const serverOffset=useRef(0);const [photoBusy,setPhotoBusy]=useState(false);
 const [check,setCheck]=useState<{attendanceId:string|null;locationVerified:boolean;time:string;needsReason:boolean;shiftId:string;serverTime?:string}|null>(null);
 function stopCamera(){cameraGeneration.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;CO(false)}
 useEffect(()=>()=>{cameraGeneration.current++;stream.current?.getTracks().forEach(t=>t.stop())},[]);
 useEffect(()=>{if(!formOpen)return;const t=setInterval(()=>NN(Date.now()+serverOffset.current),1000);return()=>clearInterval(t)},[formOpen]);
 useEffect(()=>{if(cameraOn&&video.current)video.current.srcObject=stream.current},[cameraOn]);
 async function checkPosition(){
  if(!navigator.geolocation)throw new Error('Thiết bị không hỗ trợ GPS.');
  const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,
   ()=>reject(new Error('Không lấy được GPS. Kiểm tra quyền vị trí.')),{enableHighAccuracy:true,maximumAge:0,timeout:15000}));
  const coords={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,gpsAt:position.timestamp};
  const result=await request<NonNullable<typeof check>>('office/attendance/check',token,{...coords,membershipId:member,shiftId:effectiveShift||null},'POST',true);
  return {coords,result:{...result,shiftId:effectiveShift}};
 }
 async function camera(mode:'user'|'environment'=facing,openCamera=true){
  if(cameraBusy)return;
  stopCamera();const generation=cameraGeneration.current;
  CB(true);E('');G(null);setCheck(null);
  try{
   const {coords,result}=await checkPosition();
   if(generation!==cameraGeneration.current)return;
   G(coords);setCheck(result);
   if(result.serverTime){serverOffset.current=Date.parse(result.serverTime)-Date.now();NN(Date.now()+serverOffset.current);}
   if(!openCamera)return;
   const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:mode}},audio:false})
    .catch(()=>{throw new Error('Camera không khả dụng. Kiểm tra quyền camera hoặc chọn ảnh.')});
   if(generation!==cameraGeneration.current){next.getTracks().forEach(t=>t.stop());return}
   stream.current=next;FC(mode);CO(true);
  }catch(e){
   if(generation===cameraGeneration.current){
    const message=e instanceof Error?e.message:'Không kiểm tra được chấm công.';
    E(message);notifyAction('error',message);
   }
  }
  finally{CB(false)}
 }
 function capture(){const v=video.current;if(!v?.videoWidth)return;const c=document.createElement('canvas');const scale=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight));c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);c.getContext('2d')?.drawImage(v,0,0,c.width,c.height);photoAt.current=Date.now();P(c.toDataURL('image/jpeg',.8));stopCamera()}
 const lock=useRef(false),fileRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{I(old=>own.some(m=>m.id===old)?old:own[0]?.id??'')},[members]);
 useEffect(()=>{let live=true;L(true);R([]);Q(1);Promise.all([request<Attendance[]>('office/departments/'+departmentId+'/attendance?month='+month,token),request<Shift[]>('office/departments/'+departmentId+'/attendance/shifts',token)]).then(([a,s])=>{if(live){R(a);S(s)}}).catch(e=>{if(live)E(e.message)}).finally(()=>{if(live)L(false)});return()=>{live=false}},[token,departmentId,month,rev]);
 async function run(fn:()=>Promise<unknown>,clear=false){if(lock.current)return;lock.current=true;B(true);E('');T('');try{await fn();T('Đã xử lý thành công');if(clear){FO(false);stopCamera();P('');G(null);setCheck(null);N('');if(fileRef.current)fileRef.current.value=''}V(v=>v+1)}catch(e){E(e instanceof Error?e.message:'Lỗi xử lý')}finally{B(false);lock.current=false}}
 const [proof,setProof]=useState<{id:string;mode:'request'|'replace';reason:string;photo:string}|null>(null);
 const [proofError,setProofError]=useState('');
 const [editing,setEditing]=useState<EditForm|null>(null),[exportMembers,setExportMembers]=useState<string[]>([]),[exporting,setExporting]=useState(false);
 function edit(row:Attendance,mode:EditForm['mode']){
  E('');T('');
  setEditing({id:row.id,name:row.membership.employeeName,mode,actualIn:dateInput(row.actualIn),
   actualOut:dateInput(row.actualOut),breakMinutes:String(row.breakMinutes),reason:'',
   oneTime:!canApprove&&row.editGrantActive,overtimeRate:row.fixedPay?undefined:row.overtimeRate??undefined});
 }
 async function exportAttendance(format:OfficeFormat){
  if(exporting)return;
  setExporting(true);E('');
  try{
   const query=new URLSearchParams({month,...(exportMembers.length?{memberships:exportMembers.join(',')}:{})});
   const {member,rows:reportRows}=await request<{member:ReportRow['membership']|null;rows:ReportRow[]}>(
    'office/departments/'+encodeURIComponent(departmentId)+'/attendance/report?'+query,token);
   if(!reportRows.length)throw new Error('Kỳ đã chọn chưa có bản ghi chấm công để xuất.');
   const minutes=reportRows.reduce((total,row)=>total+(row.periodPaidMinutes??0),0);
   await officeExport(token,{
    title:'PHIẾU CHẤM CÔNG',filename:'Phieu-cham-cong-'+month+(member?'-'+member.employeeCode:''),
    details:['Tháng '+month,'Phòng ban '+departmentName,...(member?['Nhân viên '+member.employeeCode+' · '+member.employeeName]:[]),
     'Tổng phút công đã duyệt trên phiếu '+minutes],
    columns:['Mã NV','Họ và tên','Giờ vào thực tế','Giờ ra thực tế','Giờ tính công','Nghỉ (phút)','Phút công trong kỳ','Trạng thái','Lý do'],
    rows:reportRows.map(row=>[row.membership.employeeCode,row.membership.employeeName,fmt(row.actualIn),fmt(row.actualOut)||'—',
     rounded(row.roundedIn)+' – '+rounded(row.roundedOut),row.breakMinutes,row.periodPaidMinutes??'—',labels[row.status]??row.status,row.reason??'']),
    widths:[7,15,13,13,12,7,9,10,14],landscape:true,signatures:['Người lập phiếu','Người duyệt'],
    notes:['Giờ Việt Nam (UTC+7). Phút công chỉ gồm công đủ điều kiện của kỳ. Ca qua tháng chưa xác nhận phân bổ được để trống.'],
   },format);
  }catch(e){E(e instanceof Error?e.message:'Không xuất được phiếu chấm công')}
  finally{setExporting(false)}
 }
 function submitEdit(e:React.FormEvent){
  e.preventDefault();
  if(!editing)return;
  const action='office/attendance/'+encodeURIComponent(editing.id);
  const body=editing.mode==='grant'?{reason:editing.reason}:{
   reason:editing.reason,actualIn:editing.actualIn+'+07:00',actualOut:editing.actualOut+'+07:00',
   breakMinutes:Number(editing.breakMinutes),...(editing.overtimeRate!==undefined?{overtimeRate:editing.overtimeRate}:{}),
  };
  void run(async()=>{
   await request(action+(editing.mode==='grant'?'/edit-grant':'/edit'),token,body,'POST',true);
   setEditing(null);
  });
 }
 const [supplement,setSupplement]=useState<'regular'|'overtime'|null>(null);
 const emptyEntry={membershipId:'',actualIn:'',actualOut:'',breakMinutes:'0',reason:'',overtimeRate:''};
 const [entry,setEntry]=useState(emptyEntry),[defaultRate,setDefaultRate]=useState(''),[fixedRate,setFixedRate]=useState('');
 const ratePath='office/departments/'+encodeURIComponent(departmentId)+'/overtime-rate';
 useEffect(()=>{
  let active=true;
  request<{rate:string;fixedRate?:string}>(ratePath,token).then(v=>{if(active){setDefaultRate(v.rate);setFixedRate(v.fixedRate??'');}}).catch(e=>{if(active)E(e.message)});
  return()=>{active=false};
 },[ratePath,token]);
 function startSupplement(kind:'regular'|'overtime'){
  E('');T('');setEntry({...emptyEntry,membershipId:own[0]?.id??'',overtimeRate:kind==='overtime'?defaultRate:''});setSupplement(kind);
 }
 function saveSupplement(e:React.FormEvent){
  e.preventDefault();
  void run(async()=>{
   const overtime=supplement==='overtime';
   await request('office/attendance/supplement',token,{
    ...entry,actualIn:entry.actualIn+'+07:00',actualOut:entry.actualOut+'+07:00',
    breakMinutes:Number(entry.breakMinutes),overtime,...(!overtime?{overtimeRate:undefined}:{}),
   },'POST',true);
   M(entry.actualIn.slice(0,7));setSupplement(null);
  });
 }
 const open=rows.find(r=>r.membershipId===member&&!r.actualOut);const currentShift=shifts.filter(s=>s.membershipId===member&&Date.parse(s.endsAt)>now&&!rows.some(r=>r.shiftId===s.id))
  .sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))[0];
 const effectiveShift=shift==='outside'?'':shift||currentShift?.id||'';
 const selectedShift=shifts.find(s=>s.id===effectiveShift&&s.membershipId===member);
 const outId=check?.attendanceId??open?.id;
 const needle=employeeSearch.trim().toLocaleLowerCase('vi-VN');
 const visible=rows.filter(row=>!needle||(row.membership.employeeCode+' '+row.membership.employeeName).toLocaleLowerCase('vi-VN').includes(needle));
 function submitDirect(){
  if(!gps||!check||!photo||busy||photoBusy)return;
  const requestKey=requestId.current||crypto.randomUUID();
  requestId.current=requestKey;
  const evidence={photo,...gps,photoAt:photoAt.current,requestId:requestKey,reason};
  void run(()=>outId
   ?request('office/attendance/'+outId+'/check-out',token,{...evidence,...(actualRest!==''?{breakMinutes:Number(actualRest)}:{})},'POST',true)
   :request('office/attendance/check-in',token,{...evidence,membershipId:member,shiftId:check.shiftId||null,breakMinutes:Number(rest),
      plannedEnd:planned,nextDay,...(workMode?{workMode,workName,reason:reason||workName}:{})},'POST',true),true);
 }
 function showDirect(other=false){
  requestId.current='';photoAt.current=null;setActualRest('');setWorkMode(other?'hourly':'');setWorkName('');
  if(other)H('outside');
  FO(true);NN(Date.now());P('');G(null);N('');
  if(!other)void camera(facing,false);
 }
 const timing:Record<string,string>={EARLY:'Trước giờ vào ca',ON_TIME:'Trong khung giờ vào ca',LATE:'Đi muộn, cần lý do',UNSCHEDULED:'Ngoài lịch, cần lý do',EARLY_OUT:'Ra trước giờ kết thúc ca',OUT:'Có thể chấm công ra',LATE_OUT:'Ra muộn hơn 15 phút · cần lý do và duyệt'};
 return <section className="attendance-module"><h2>{admin?'Quản lý và duyệt chấm công':'Chấm công hình ảnh và GPS'}</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{own.length>0&&<button type="button" disabled={loading||!member||cameraBusy} onClick={()=>showDirect()} style={{display:'inline-flex',alignItems:'center',gap:12,padding:'14px 22px'}}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/></svg>{outId?'Chấm công ra bằng camera':'Chấm công bằng camera'}</button>}{own.length>0&&!outId&&<button type="button" disabled={loading||!member||cameraBusy} onClick={()=>showDirect(true)}>Chấm công khác</button>}
 {formOpen&&<CatalogDialog title={workMode?'Chấm công khác':'Chấm công'} busy={busy} onClose={()=>{FO(false);stopCamera();P('');G(null);onClose()}}><h3>{loading?'Đang tải chấm công…':outId?'Check-out':'Check-in'}</h3>{error&&<p role="alert">{error}</p>}{!loading&&!member&&<p>Chưa có thành viên phòng ban được duyệt hoặc dữ liệu quyền chưa đồng bộ.</p>}<button type="button" disabled={busy} onClick={()=>{FO(false);stopCamera();P('');G(null);onClose()}}>Thoát chấm công</button> <button type="button" disabled={busy} onClick={()=>{FO(false);stopCamera()}}>Xem bảng chấm công</button><p>Giờ vào: {fmt(open?.actualIn??new Date(now).toISOString())}</p>{open&&<p>Giờ ra thực tế: {fmt(new Date(now).toISOString())}</p>}<label>Nhân viên<select value={member} onChange={e=>{stopCamera();I(e.target.value);H('');P('');G(null);setCheck(null)}}>{own.map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}</select></label>{!outId&&!workMode&&<label>Ca hôm nay<select value={effectiveShift||'outside'} onChange={e=>{stopCamera();H(e.target.value);G(null);setCheck(null)}}><option value="outside">Ngoài lịch / chưa chọn ca</option>{shifts.filter(s=>s.membershipId===member).map(s=><option key={s.id} value={s.id}>{s.location.name} – {fmt(s.startsAt)}</option>)}</select></label>}<p>Giờ ra dự kiến: {open?fmt(open.plannedEnd??open.shift?.endsAt??null)||'Ngoài lịch':selectedShift?fmt(selectedShift.endsAt):'Ngoài lịch'}</p> {!outId&&workMode&&<>
  <label>Tên công việc<input required maxLength={160} value={workName} onChange={e=>setWorkName(e.target.value)}/></label>
  <label>Cách tính tiền<select value={workMode} onChange={e=>setWorkMode(e.target.value as 'hourly'|'fixed')}><option value="hourly">Theo giờ</option><option value="fixed">Cố định theo buổi</option></select></label>
 </>}
 {!outId&&<><label>Điều chỉnh giờ ra dự kiến<input type="time" value={planned} onChange={e=>PL(e.target.value)}/></label>
 <label><input type="checkbox" checked={nextDay} onChange={e=>setNextDay(e.target.checked)}/>Giờ ra vào ngày hôm sau</label></>}<label>Nghỉ (phút)<input type="number" min="0" max="1440" step="15" value={outId?(actualRest||open?.breakMinutes||0):selectedShift?selectedShift.breakMinutes:rest} readOnly={!outId&&!!selectedShift} onChange={e=>outId?setActualRest(e.target.value):BR(e.target.value)}/></label><p>Thời gian nghỉ được trừ khi tính công.</p><button type="button" disabled={busy||loading||!member||cameraBusy} onClick={()=>void camera()}>Mở camera</button> <button type="button" disabled={busy||loading||!member||cameraBusy} onClick={()=>void camera(facing==='user'?'environment':'user')}>↻ Chuyển camera {facing==='user'?'sau':'trước'}</button>{cameraOn&&<><video ref={video} autoPlay playsInline muted style={{width:'100%',maxHeight:240}}/><button type="button" onClick={capture}>Chụp ảnh</button></>}
 <label>Ảnh chấm công<input ref={fileRef} type="file" accept="image/*,.heic,.heif" capture={facing} onChange={async e=>{photoAt.current=null;P('');const f=e.target.files?.[0];if(f)try{setPhotoBusy(true);P(await photoData(f))}catch(err){E(err instanceof Error?err.message:'Không đọc được ảnh')}finally{setPhotoBusy(false)}}}/></label>{photo&&<Preview photo={photo} label="Ảnh chấm công xem trước"/>}<button type="button" onClick={()=>void camera(facing,false)} disabled={busy||cameraBusy||!member}>Kiểm tra lại vị trí và giờ</button>{gps?<p>GPS: {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)} · ±{Math.round(gps.accuracy)} m · <a href={`https://www.google.com/maps?q=${gps.latitude},${gps.longitude}`} target="_blank" rel="noreferrer">Xem trên Google Maps</a></p>:!cameraBusy&&<p>Chưa lấy vị trí.</p>}
 {photo&&<button type="button" disabled={busy||photoBusy} onClick={()=>{P('');photoAt.current=null;}}>Bỏ ảnh / chụp lại</button>}
 {cameraBusy&&<p role="status">Đang kiểm tra vị trí và giờ chấm công…</p>}
 {check&&<p role="status">{check.locationVerified?'Đúng khu vực chấm công':'Đã lấy GPS · ca chưa có bán kính hoặc ngoài lịch'} · {timing[check.time]}</p>}
 {(!outId||check?.needsReason)&&<label>Lý do (bắt buộc khi ngoài lịch hoặc lệch giờ quy định)<textarea value={reason} onChange={e=>N(e.target.value)} maxLength={1000}/></label>}<button type="button" disabled={busy||cameraBusy||photoBusy||!photo||!gps||!check||!member||loading||
  (!outId&&!selectedShift&&!planned)||(!outId&&!!workMode&&!workName.trim())||(check.needsReason&&!(reason.trim()||(!outId&&workMode&&workName.trim())))} onClick={submitDirect}>
  {busy?'Đang xử lý…':outId?'Xác nhận chấm ra':'Xác nhận chấm vào'}</button></CatalogDialog>}
 {canApprove&&<AttendanceImport token={token} departmentId={departmentId} onSaved={()=>V(v=>v+1)}/>}
 {canApprove&&<button type="button" onClick={()=>startSupplement('regular')}>Chấm công bổ sung</button>}
 {(canApprove||own.length>0)&&<button type="button" onClick={()=>startSupplement('overtime')}>Chấm công ngoài hành chính</button>}
 {admin&&<FormLauncher label="Thiết lập đơn giá ngoài giờ" busy={busy}><form onSubmit={e=>{
  e.preventDefault();void run(()=>request(ratePath,token,{rate:defaultRate,fixedRate},'PUT',true));
 }}>
  <label>Đơn giá ngoài giờ mặc định (VNĐ/giờ)<input type="number" min="0.01" step="0.01" value={defaultRate} onChange={e=>setDefaultRate(e.target.value)}/></label>
  <label>Tiền công cố định (VNĐ/buổi)<input type="number" min="0.01" step="0.01" value={fixedRate} onChange={e=>setFixedRate(e.target.value)}/></label>
  <button disabled={busy}>Lưu đơn giá</button>
 </form></FormLauncher>}
 {supplement&&<CatalogDialog title={supplement==='overtime'?'Chấm công ngoài hành chính':'Chấm công bổ sung'} busy={busy} onClose={()=>setSupplement(null)}>
  <form onSubmit={saveSupplement}>
   {error&&<p role="alert">{error}</p>}
   <label>Nhân viên<select required value={entry.membershipId} onChange={e=>setEntry({...entry,membershipId:e.target.value})}>
    <option value="">Chọn nhân viên</option>{(canApprove?members.filter(m=>m.approved):own).map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}
   </select></label>
   <label>Giờ vào (giờ Việt Nam)<input type="datetime-local" required value={entry.actualIn} onChange={e=>setEntry({...entry,actualIn:e.target.value})}/></label>
   <label>Giờ ra (giờ Việt Nam)<input type="datetime-local" required value={entry.actualOut} onChange={e=>setEntry({...entry,actualOut:e.target.value})}/></label>
   <label>Nghỉ (phút)<input type="number" required min="0" step="1" value={entry.breakMinutes} onChange={e=>setEntry({...entry,breakMinutes:e.target.value})}/></label>
   {supplement==='overtime'&&<label>Đơn giá ngoài giờ (VNĐ/giờ)<input type="number" min="0.01" step="0.01" value={entry.overtimeRate} required={!defaultRate} onChange={e=>setEntry({...entry,overtimeRate:e.target.value})}/></label>}
   <label>Lý do<textarea required maxLength={1000} value={entry.reason} onChange={e=>setEntry({...entry,reason:e.target.value})}/></label>
   <button disabled={busy}>Gửi chờ duyệt</button>
  </form>
 </CatalogDialog>}
 <h3>Bảng chấm công tháng</h3>
 <label>Tháng<input type="month" value={month} disabled={exporting} onChange={e=>{if(e.target.value)M(e.target.value)}}/></label>
 <button onClick={()=>V(v=>v+1)}>Làm mới / thử lại</button>
 {canApprove&&<details><summary>Nhân viên trên phiếu{exportMembers.length?' · Đã chọn '+exportMembers.length:''}</summary>
  <button type="button" disabled={exporting} onClick={()=>setExportMembers(members.filter(m=>visible.some(row=>row.membershipId===m.id)).map(m=>m.id))}>Chọn tất cả kết quả đang lọc</button>
  <button type="button" disabled={exporting} onClick={()=>setExportMembers([])}>Bỏ chọn</button>
  <p>Bỏ chọn để xuất toàn bộ nhân viên có công trong phạm vi quyền xem.</p>
  {members.filter(m=>rows.some(row=>row.membershipId===m.id)).map(m=><label key={m.id}>
   <input type="checkbox" disabled={exporting} checked={exportMembers.includes(m.id)} onChange={e=>{
    const checked=e.target.checked;setExportMembers(current=>checked?[...current,m.id]:current.filter(id=>id!==m.id));
   }}/>{m.employeeCode} · {m.employeeName}
  </label>)}
 </details>}
 {(['xlsx','docx','pdf'] as const).map(format=><button key={format} type="button" disabled={busy||loading||exporting}
  onClick={()=>void exportAttendance(format)}>Xuất phiếu chấm công {format.toUpperCase()}</button>)}
 {canApprove&&<label>Tìm nhân viên<input value={employeeSearch} onChange={e=>{setEmployeeSearch(e.target.value);Q(1)}} placeholder="Mã hoặc họ tên"/></label>}
 {loading?<p>Đang tải…</p>:<><p>{visible.length} bản ghi · Công đã duyệt: {visible.reduce((n,r)=>n+(r.periodPaidMinutes??0),0)/60} giờ · Ca mở: {visible.filter(r=>!r.actualOut).length} · Chờ duyệt: {visible.filter(r=>r.status==='PENDING').length}</p><div className="table-scroll"><table><thead><tr>{['Nhân viên','Giờ vào thực tế','Giờ ra thực tế','Giờ tính công','Nghỉ (phút)','Phút công','Trạng thái','GPS','Thao tác'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.slice((page-1)*10,page*10).map(r=><tr key={r.id}><td>{onViewProfile?<button type="button" onClick={()=>onViewProfile(r.membershipId)}>{r.membership.employeeName}</button>:r.membership.employeeName}</td><td>{fmt(r.actualIn)}</td><td>{fmt(r.actualOut)}</td><td>{rounded(r.roundedIn)} – {rounded(r.roundedOut)}</td><td>{r.breakMinutes}</td><td>{r.periodPaidMinutes??'—'}</td><td>{labels[r.status]??r.status}<br/>{r.reason}{r.overtimeRate!=null&&<><br/>{r.workName||'Ngoài hành chính'} · {r.fixedPay?Number(r.fixedPay).toLocaleString('vi-VN')+' đ/buổi':Number(r.overtimeRate).toLocaleString('vi-VN')+' đ/giờ'}
 {r.paidMinutes!==null&&!r.fixedPay&&<> · {(Number(r.overtimeRate)*r.paidMinutes/60).toLocaleString('vi-VN',{maximumFractionDigits:2})} đ</>}</>}</td><td>{r.evidence.map(e=><span key={e.id}><a href={'https://www.google.com/maps?q='+e.latitude+','+e.longitude} target="_blank" rel="noopener noreferrer">{e.kind} GPS </a><button disabled={busy} onClick={()=>void run(async()=>{const v=await request<{photo:string}>('office/evidence/'+e.id,token);VP(v.photo)})}>Xem ảnh</button>
 {e.replacementReason&&<small>Cần thay minh chứng: {e.replacementReason}</small>}
 {e.canRequest&&<button type="button" onClick={()=>{setProofError('');setProof({id:e.id,mode:'request',reason:'',photo:''});}}>Yêu cầu thay ảnh</button>}
 {e.canReplace&&<button type="button" onClick={()=>{setProofError('');setProof({id:e.id,mode:'replace',reason:e.replacementReason??'',photo:''});}}>Thay minh chứng</button>}
 </span>)}</td><td>{canApprove&&(admin||r.overtimeRate==null)&&r.status==='PENDING'&&<>{[true,false].map(approved=><button key={String(approved)} disabled={busy} onClick={()=>{const why=window.prompt('Lý do '+(approved?'duyệt':'từ chối'));if(why?.trim())void run(()=>request('office/attendance/'+r.id+'/approve',token,{approved,reason:why},'POST',true))}}>{approved?'Duyệt':'Từ chối'}</button>)}</>}
 {r.canEdit&&<button type="button" disabled={busy} onClick={()=>edit(r,'edit')}>Sửa chấm công</button>}
 {r.canGrantEdit&&<button type="button" disabled={busy} onClick={()=>edit(r,'grant')}>Cho phép sửa 1 lần</button>}
 {r.editGrantActive&&<small> Đã cấp 1 lượt sửa</small>}
 </td></tr>)}</tbody></table></div>{!rows.length&&<p>Chưa có dữ liệu chấm công.</p>}<button disabled={page===1} onClick={()=>Q(p=>p-1)}>Trước</button> {page} <button disabled={page*10>=visible.length} onClick={()=>Q(p=>p+1)}>Sau</button></>}
 {editing&&<CatalogDialog title={editing.mode==='grant'?'Cho phép nhân viên sửa 1 lần':'Sửa chấm công'} busy={busy} onClose={()=>{setEditing(null);E('')}}>
  <form onSubmit={submitEdit}>
   <strong>{editing.name}</strong>
   {error&&<p role="alert">{error}</p>}
   {editing.mode==='edit'?<>
    <label>Giờ vào thực tế (giờ Việt Nam)<input required type="datetime-local" step="1" value={editing.actualIn} disabled={busy}
     onChange={e=>setEditing({...editing,actualIn:e.target.value})}/></label>
    <label>Giờ ra thực tế (giờ Việt Nam)<input required type="datetime-local" step="1" value={editing.actualOut} disabled={busy}
     onChange={e=>setEditing({...editing,actualOut:e.target.value})}/></label>
    <label>Nghỉ (phút)<input required type="number" min="0" max="1440" step="1" value={editing.breakMinutes} disabled={busy}
     onChange={e=>setEditing({...editing,breakMinutes:e.target.value})}/></label>
    {editing.overtimeRate!==undefined&&<label>Đơn giá ngoài giờ (VNĐ/giờ)<input type="number" required min="0.01" step="0.01" value={editing.overtimeRate} onChange={e=>setEditing({...editing,overtimeRate:e.target.value})}/></label>}
    <p>Bản ghi sẽ chuyển về Chờ duyệt sau khi lưu.{editing.oneTime?' Lưu thành công sẽ dùng hết lượt sửa.':''}</p>
   </>:<p>Nhân viên có thể lưu chỉnh sửa đúng một lần cho bản ghi này.</p>}
   <label>Lý do<textarea required maxLength={1000} value={editing.reason} disabled={busy} onChange={e=>setEditing({...editing,reason:e.target.value})}/></label>
   <button disabled={busy||!editing.reason.trim()}>{editing.mode==='grant'?'Cấp quyền sửa 1 lần':'Lưu chỉnh sửa'}</button>
  </form>
 </CatalogDialog>}
 {proof&&<CatalogDialog title={proof.mode==='request'?'Yêu cầu thay minh chứng':'Thay minh chứng'} busy={busy||photoBusy} onClose={()=>setProof(null)}>
  <form onSubmit={e=>{e.preventDefault();void run(async()=>{
   try{
    await request('office/evidence/'+proof.id+(proof.mode==='request'?'/request-replacement':'/replace'),token,
     proof.mode==='request'?{reason:proof.reason}:{photo:proof.photo},'POST',true);
    setProof(null);
   }catch(error){setProofError(error instanceof Error?error.message:'Không thể lưu.');throw error;}
  });}}>
   {proofError&&<p role="alert">{proofError}</p>}
   {proof.mode==='request'?<label>Lý do<textarea required maxLength={1000} value={proof.reason} onChange={e=>setProof({...proof,reason:e.target.value})}/></label>:<>
    <p>{proof.reason}</p>
    <label>Ảnh thay thế<input type="file" accept="image/*,.heic,.heif" disabled={busy||photoBusy} onChange={async e=>{
     const file=e.target.files?.[0];if(!file)return;
     setPhotoBusy(true);setProofError('');setProof({...proof,photo:''});
     try{const photo=await photoData(file);setProof(current=>current&&current.id===proof.id?{...current,photo}:current);}
     catch(error){setProofError(error instanceof Error?error.message:'Không đọc được ảnh.');}
     finally{setPhotoBusy(false);}
    }}/></label>
    {proof.photo&&<Preview photo={proof.photo} label="Ảnh thay thế xem trước"/>}
   </>}
   <button type="submit" disabled={busy||photoBusy||(proof.mode==='request'?!proof.reason.trim():!proof.photo)}>Xác nhận</button>
  </form>
 </CatalogDialog>}
 {viewPhoto&&<CatalogDialog title="Ảnh chấm công" busy={false} wide onClose={()=>VP('')}>
  <Preview photo={viewPhoto} label="Bằng chứng chấm công"/>
 </CatalogDialog>}
 </section>
}
