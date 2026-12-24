'use client';
import AttendanceImport from './office-attendance-import';
import AttendanceWorkPlan,{WorkPlanSummary,workPlanPayload,type WorkPlan,type DraftWorkPlan} from './attendance-work-plan';
import AttendancePhotoPreview,{attendancePhoto,type AttendancePosition} from './attendance-photo';
import FormLauncher from './form-launcher';
import {useEffect,useState,useRef} from 'react';
import {request} from './api-client';
import {notifyAction} from './action-feedback';
import CatalogDialog from './catalog-dialog';
import {officeExport,type OfficeFormat} from './office-export';
type Member={id:string;manager?:boolean;isSelf?:boolean;employeeName:string;employeeCode:string;approved:boolean};
type Shift={id:string;breakMinutes:number;membershipId:string;startsAt:string;endsAt:string;location:{name:string}};
type Evidence={id:string;kind:string;latitude:number;longitude:number;accuracy:number};
type Attendance={id:string;shiftId:string|null;breakMinutes:number;plannedEnd?:string|null;shift?:{endsAt:string}|null;membershipId:string;actualIn:string;actualOut:string|null;paidMinutes:number|null;overtimeRate:string|null;workPlan?:WorkPlan|null;status:string;reason:string;membership:{employeeName:string;employeeCode:string};evidence:Evidence[];canEdit:boolean;canGrantEdit:boolean;editGrantActive:boolean};
type ReportRow=Pick<Attendance,'actualIn'|'actualOut'|'breakMinutes'|'paidMinutes'|'status'|'reason'|'membership'>;
type EditForm={id:string;name:string;mode:'edit'|'grant';actualIn:string;actualOut:string;breakMinutes:string;reason:string;oneTime:boolean;overtimeRate?:string;workPlan?:DraftWorkPlan};
const dateInput=(value:string|null)=>value?new Date(Date.parse(value)+25200000).toISOString().slice(0,19):'';
const vnDay=()=>new Date(Date.now()+25200000).toISOString().slice(0,10);
const fmt=(s:string|null)=>s?new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'';
const labels:Record<string,string>={OPEN:'Đang làm',OPEN_PENDING:'Đang làm, cần duyệt',PENDING:'Chờ duyệt',APPROVED:'Đã duyệt',REJECTED:'Từ chối'};
export default function OfficeAttendance({token,departmentId,departmentName,members,onClose,admin,onViewProfile}:{token:string;departmentId:string;departmentName:string;members:Member[];onClose:()=>void;admin:boolean;onViewProfile?:(id:string)=>void}){
 const [month,M]=useState(vnDay().slice(0,7)),[rows,R]=useState<Attendance[]>([]),[shifts,S]=useState<Shift[]>([]),[member,I]=useState(''),[shift,H]=useState(''),[photo,P]=useState(''),[gps,G]=useState<AttendancePosition|null>(null),[reason,N]=useState(''),[error,E]=useState(''),[notice,T]=useState(''),[busy,B]=useState(false),[loading,L]=useState(true),[rev,V]=useState(0),[page,Q]=useState(1);
 const [cameraPlan,setCameraPlan]=useState<DraftWorkPlan|null>(null),[supplementPlan,setSupplementPlan]=useState<DraftWorkPlan>({regular:'8',overtime:'2',rate:''});
 const [capturedAt,setCapturedAt]=useState<number|null>(null);
 const [viewPhoto,VP]=useState(''); const [formOpen,FO]=useState(false),[cameraOn,CO]=useState(false);const [facing,FC]=useState<'user'|'environment'>('user'),[cameraBusy,CB]=useState(false);const cameraGeneration=useRef(0);const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null);const [now,NN]=useState(Date.now());const [planned,PL]=useState('17:30'),[rest,BR]=useState('60');const canApprove=admin||members.some(m=>m.isSelf&&m.approved&&m.manager);const own=members.filter(m=>m.isSelf&&m.approved); const [check,setCheck]=useState<{attendanceId:string|null;locationVerified:boolean;time:string;needsReason:boolean;shiftId:string;regularRate?:string}|null>(null);
 function stopCamera(){cameraGeneration.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;CO(false)}
 useEffect(()=>()=>{cameraGeneration.current++;stream.current?.getTracks().forEach(t=>t.stop())},[]);
 useEffect(()=>{if(!formOpen)return;const t=setInterval(()=>NN(Date.now()),1000);return()=>clearInterval(t)},[formOpen]);
 useEffect(()=>{if(cameraOn&&video.current)video.current.srcObject=stream.current},[cameraOn]);
 async function checkPosition(){
  if(!navigator.geolocation)throw new Error('Thiết bị không hỗ trợ GPS.');
  const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,
   ()=>reject(new Error('Không lấy được GPS. Kiểm tra quyền vị trí.')),{enableHighAccuracy:true,maximumAge:0,timeout:15000}));
  const coords={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy};
  const result=await request<NonNullable<typeof check>>('office/attendance/check',token,{...coords,membershipId:member,shiftId:effectiveShift||null},'POST',true);
  return {coords,result:{...result,shiftId:effectiveShift}};
 }
 async function camera(mode:'user'|'environment'=facing,openCamera=true){
  if(cameraBusy)return;
  stopCamera();const generation=cameraGeneration.current;
  CB(true);E('');P('');G(null);setCheck(null);
  try{
   const {coords,result}=await checkPosition();
   if(generation!==cameraGeneration.current)return;
   G(coords);setCheck(result);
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
 async function preparePhoto(render:(coords:AttendancePosition)=>string|Promise<string>,captured:number){
  if(cameraBusy)return;
  const generation=cameraGeneration.current;
  CB(true);E('');P('');G(null);setCheck(null);
  try{
   const {coords,result}=await checkPosition();
   if(generation!==cameraGeneration.current)return;
   const image=await render(coords);
   if(generation!==cameraGeneration.current)return;
   stopCamera();
   setCapturedAt(captured);G(coords);setCheck(result);P(image);
  }catch(e){
   if(generation===cameraGeneration.current)E(e instanceof Error?e.message:'Không thể chuẩn bị ảnh chấm công.');
  }finally{CB(false)}
 }
 function capture(){
  const frame=video.current;
  if(!frame?.videoWidth||!frame.videoHeight||cameraBusy)return;
  const captured=Date.now();
  const snapshot=document.createElement('canvas');
  snapshot.width=frame.videoWidth;snapshot.height=frame.videoHeight;
  const context=snapshot.getContext('2d');
  if(!context){E('Không thể chụp ảnh.');return}
  context.drawImage(frame,0,0);
  void preparePhoto(coords=>attendancePhoto(snapshot,snapshot.width,snapshot.height,coords,captured,!!outId),captured);
 }
 async function selectPhoto(file:File){
  if(!file.type.startsWith('image/')||file.size>15*1024*1024){E('Chọn ảnh tối đa 15 MB');return}
  const captured=Date.now();
  await preparePhoto(async coords=>{
   const url=URL.createObjectURL(file);
   try{
    const img=new Image();img.src=url;await img.decode();
    return attendancePhoto(img,img.width,img.height,coords,captured,!!outId);
   }finally{URL.revokeObjectURL(url)}
  },captured);
 }
 const lock=useRef(false),fileRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{I(old=>own.some(m=>m.id===old)?old:own[0]?.id??'')},[members]);
 useEffect(()=>{let live=true;L(true);R([]);Q(1);Promise.all([request<Attendance[]>('office/departments/'+departmentId+'/attendance?month='+month,token),request<Shift[]>('office/departments/'+departmentId+'/attendance/shifts',token)]).then(([a,s])=>{if(live){R(a);S(s)}}).catch(e=>{if(live)E(e.message)}).finally(()=>{if(live)L(false)});return()=>{live=false}},[token,departmentId,month,rev]);
 async function run(fn:()=>Promise<unknown>,clear=false){if(lock.current)return;lock.current=true;B(true);E('');T('');try{await fn();T('Đã xử lý thành công');if(clear){FO(false);stopCamera();P('');G(null);setCheck(null);N('');if(fileRef.current)fileRef.current.value=''}V(v=>v+1)}catch(e){E(e instanceof Error?e.message:'Lỗi xử lý')}finally{B(false);lock.current=false}}
 const [editing,setEditing]=useState<EditForm|null>(null),[exportMember,setExportMember]=useState(''),[exporting,setExporting]=useState(false);
 function edit(row:Attendance,mode:EditForm['mode']){
  E('');T('');
  setEditing({id:row.id,name:row.membership.employeeName,mode,actualIn:dateInput(row.actualIn),
   actualOut:dateInput(row.actualOut),breakMinutes:String(row.breakMinutes),reason:'',
   oneTime:!canApprove&&row.editGrantActive,overtimeRate:row.overtimeRate??undefined,
   workPlan:admin&&row.workPlan?{regular:String(row.workPlan.regularMinutes/60),overtime:String(row.workPlan.overtimeMinutes/60),rate:row.workPlan.overtimeRate??''}:undefined});
 }
 async function exportAttendance(format:OfficeFormat){
  if(exporting)return;
  setExporting(true);E('');
  try{
   const query=new URLSearchParams({month,...(exportMember?{membershipId:exportMember}:{})});
   const {member,rows:reportRows}=await request<{member:ReportRow['membership']|null;rows:ReportRow[]}>(
    'office/departments/'+encodeURIComponent(departmentId)+'/attendance/report?'+query,token);
   if(!reportRows.length)throw new Error('Kỳ đã chọn chưa có bản ghi chấm công để xuất.');
   const minutes=reportRows.reduce((total,row)=>total+(row.status==='APPROVED'?(row.paidMinutes??0):0),0);
   await officeExport(token,{
    title:'PHIẾU CHẤM CÔNG',filename:'Phieu-cham-cong-'+month+(member?'-'+member.employeeCode:''),
    details:['Tháng '+month,'Phòng ban '+departmentName,...(member?['Nhân viên '+member.employeeCode+' · '+member.employeeName]:[]),
     'Tổng phút công đã duyệt trên phiếu '+minutes],
    columns:['Mã NV','Họ và tên','Giờ vào','Giờ ra','Nghỉ (phút)','Phút công','Trạng thái','Lý do'],
    rows:reportRows.map(row=>[row.membership.employeeCode,row.membership.employeeName,fmt(row.actualIn),fmt(row.actualOut)||'—',
     row.breakMinutes,row.status==='APPROVED'?(row.paidMinutes??'—'):'—',labels[row.status]??row.status,row.reason??'']),
    widths:[8,17,14,14,8,8,12,19],landscape:true,signatures:['Người lập phiếu','Người duyệt'],
    notes:['Giờ Việt Nam (UTC+7). Phút công trên phiếu là dữ liệu ca đã duyệt, trước phân bổ lương cho ca giao tháng.'],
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
   breakMinutes:Number(editing.breakMinutes),...(editing.workPlan?{workPlan:workPlanPayload(editing.workPlan)}:{}),...(editing.overtimeRate!==undefined?{overtimeRate:editing.overtimeRate}:{}),
  };
  void run(async()=>{
   await request(action+(editing.mode==='grant'?'/edit-grant':'/edit'),token,body,'POST',true);
   setEditing(null);
  });
 }
 const [supplement,setSupplement]=useState<'regular'|'overtime'|'mixed'|null>(null);
 const emptyEntry={membershipId:'',actualIn:'',actualOut:'',breakMinutes:'0',reason:'',overtimeRate:''};
 const [entry,setEntry]=useState(emptyEntry),[defaultRate,setDefaultRate]=useState('');
 const ratePath='office/departments/'+encodeURIComponent(departmentId)+'/overtime-rate';
 useEffect(()=>{
  let active=true;
  request<{rate:string}>(ratePath,token).then(v=>{if(active)setDefaultRate(v.rate)}).catch(e=>{if(active)E(e.message)});
  return()=>{active=false};
 },[ratePath,token]);
 function startSupplement(kind:'regular'|'overtime'|'mixed'){
  E('');T('');setEntry({...emptyEntry,membershipId:own[0]?.id??'',overtimeRate:kind==='overtime'?defaultRate:''});setSupplementPlan({regular:'8',overtime:'2',rate:defaultRate});setSupplement(kind);
 }
 function saveSupplement(e:React.FormEvent){
  e.preventDefault();
  void run(async()=>{
   const overtime=supplement==='overtime';
   await request('office/attendance/supplement',token,{
    ...entry,actualIn:entry.actualIn+'+07:00',actualOut:entry.actualOut+'+07:00',
    breakMinutes:Number(entry.breakMinutes),overtime,...(supplement==='mixed'?{workPlan:workPlanPayload(supplementPlan)}:{}),...(!overtime?{overtimeRate:undefined}:{}),
   },'POST',true);
   M(entry.actualIn.slice(0,7));setSupplement(null);
  });
 }
 const open=rows.find(r=>r.membershipId===member&&!r.actualOut);const currentShift=shifts.filter(s=>s.membershipId===member&&Date.parse(s.endsAt)>now&&!rows.some(r=>r.shiftId===s.id))
  .sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))[0];
 const effectiveShift=shift==='outside'?'':shift||currentShift?.id||'';
 const selectedShift=shifts.find(s=>s.id===effectiveShift&&s.membershipId===member);
 const outId=check?.attendanceId??open?.id;
 const livePlan=cameraPlan?workPlanPayload(cameraPlan):null;
 const breaks=selectedShift?.breakMinutes??Number(rest);
 const estimatedEnd=livePlan&&Number.isFinite(breaks)?new Date(now+(livePlan.regularMinutes+livePlan.overtimeMinutes+breaks)*60000).toISOString():null;
 const timing:Record<string,string>={EARLY:'Trước giờ vào ca',ON_TIME:'Trong khung giờ vào ca',LATE:'Đi muộn, cần lý do',UNSCHEDULED:'Ngoài lịch, cần lý do',EARLY_OUT:'Ra trước giờ kết thúc ca',OUT:'Có thể chấm công ra'};
 return <section><h2>{admin?'Quản lý và duyệt chấm công':'Chấm công hình ảnh và GPS'}</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!admin&&<button type="button" disabled={loading||!member||cameraBusy} onClick={()=>{FO(true);setCameraPlan(null);NN(Date.now());P('');G(null);N('');void camera()}} style={{display:'inline-flex',alignItems:'center',gap:12,padding:'14px 22px'}}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/></svg>{outId?'Chấm công ra bằng camera':'Chấm công bằng camera'}</button>}{!admin&&formOpen&&<CatalogDialog title="Chấm công" busy={busy} onClose={()=>{FO(false);stopCamera();P('');G(null);onClose()}}><h3>{loading?'Đang tải chấm công…':outId?'Check-out':'Check-in'}</h3>{error&&<p role="alert">{error}</p>}{!loading&&!member&&<p>Chưa có thành viên phòng ban được duyệt hoặc dữ liệu quyền chưa đồng bộ.</p>}<button type="button" disabled={busy} onClick={()=>{FO(false);stopCamera();P('');G(null);onClose()}}>Thoát chấm công</button> <button type="button" disabled={busy} onClick={()=>{FO(false);stopCamera()}}>Xem bảng chấm công</button><p>Giờ vào: {fmt(open?.actualIn??new Date(photo&&capturedAt!==null?capturedAt:now).toISOString())}</p>{open&&<p>Giờ chụp khi ra: {fmt(new Date(photo&&capturedAt!==null?capturedAt:now).toISOString())}</p>}<label>Nhân viên<select value={member} onChange={e=>{stopCamera();I(e.target.value);H('');P('');G(null);setCheck(null)}}>{own.map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}</select></label>{!outId&&<label>Ca hôm nay<select value={effectiveShift||'outside'} onChange={e=>{stopCamera();H(e.target.value);P('');G(null);setCheck(null)}}><option value="outside">Ngoài lịch / chưa chọn ca</option>{shifts.filter(s=>s.membershipId===member).map(s=><option key={s.id} value={s.id}>{s.location.name} – {fmt(s.startsAt)}</option>)}</select></label>}<p>Giờ ra dự kiến: {open?fmt(open.plannedEnd??open.shift?.endsAt??null)||'Ngoài lịch':estimatedEnd?fmt(estimatedEnd):selectedShift?fmt(selectedShift.endsAt):'Ngoài lịch'}</p>{!outId&&!selectedShift&&!cameraPlan&&<label>Giờ ra dự kiến<input type="time" value={planned} onChange={e=>PL(e.target.value)}/></label>}<label>Nghỉ trưa (phút)<input type="number" min="0" max="1440" value={open?open.breakMinutes:selectedShift?selectedShift.breakMinutes:rest} readOnly={!!open||!!selectedShift} onChange={e=>BR(e.target.value)}/></label><p>Thời gian nghỉ được trừ khi tính công.</p><button type="button" disabled={busy||loading||!member||cameraBusy} onClick={()=>void camera()}>Mở camera</button> <button type="button" disabled={busy||loading||!member||cameraBusy} onClick={()=>void camera(facing==='user'?'environment':'user')}>↻ Chuyển camera {facing==='user'?'sau':'trước'}</button>{cameraOn&&<><video ref={video} autoPlay playsInline muted style={{width:'100%',maxHeight:240}}/><button type="button" disabled={cameraBusy||busy} onClick={capture}>Chụp ảnh</button></>}
 <label>Ảnh chấm công<input ref={fileRef} type="file" accept="image/*" capture={facing}
  disabled={busy||cameraBusy||!member} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void selectPhoto(file)}}/></label>
 {photo&&gps&&capturedAt!==null?<AttendancePhotoPreview photo={photo} position={gps} capturedAt={capturedAt}/>:<>
  <button type="button" onClick={()=>void camera(facing,false)} disabled={busy||cameraBusy||!member}>Kiểm tra lại vị trí và giờ</button>
  {gps&&<p>GPS: {gps.latitude.toFixed(6)}, {gps.longitude.toFixed(6)} · ±{Math.round(gps.accuracy)} m</p>}
 </>}
 {cameraBusy&&<p role="status">Đang kiểm tra vị trí và giờ chấm công…</p>}
 {check&&<p role="status">{check.locationVerified?'Đúng khu vực chấm công':'Đã lấy GPS · ca chưa có bán kính hoặc ngoài lịch'} · {timing[check.time]}</p>}
 {!outId&&<><label><input type="checkbox" checked={!!cameraPlan} onChange={e=>setCameraPlan(e.target.checked?{
  regular:selectedShift?String(Math.max(0,(Date.parse(selectedShift.endsAt)-Date.parse(selectedShift.startsAt))/3600000-selectedShift.breakMinutes/60)):'8',overtime:'0',rate:defaultRate,
 }:null)}/> Khai giờ hành chính và ngoài giờ</label>
 {cameraPlan&&<AttendanceWorkPlan draft={cameraPlan} change={setCameraPlan} defaultRate={defaultRate} regularRate={check?.regularRate} breakMinutes={selectedShift?.breakMinutes??Number(rest)}/>}</>}
 {open?.workPlan&&<WorkPlanSummary plan={open.workPlan}/>}
 {!outId&&<label>Lý do (bắt buộc khi đi muộn hoặc ngoài lịch)<textarea value={reason} onChange={e=>N(e.target.value)} maxLength={1000}/></label>}<button disabled={busy||cameraBusy||!photo||!gps||!check||!member||loading||(check.needsReason&&!reason.trim())} onClick={()=>void run(()=>outId?request('office/attendance/'+outId+'/check-out',token,{photo,...gps},'POST',true):request('office/attendance/check-in',token,{membershipId:member,shiftId:check?.shiftId||null,photo,...gps,reason,breakMinutes:Number(rest),plannedEnd:planned,...(cameraPlan?{workPlan:workPlanPayload(cameraPlan)}:{})},'POST',true),true)}>{busy?'Đang xử lý…':outId?'Check-out':'Check-in'}</button></CatalogDialog>}
 {canApprove&&<AttendanceImport token={token} departmentId={departmentId} onSaved={()=>V(v=>v+1)}/>}
 {canApprove&&<button type="button" onClick={()=>startSupplement('regular')}>Chấm công bổ sung</button>}
 {(canApprove||own.length>0)&&<button type="button" onClick={()=>startSupplement('overtime')}>Chấm công ngoài hành chính</button>}
 {(canApprove||own.length>0)&&<button type="button" onClick={()=>startSupplement('mixed')}>Bổ sung công hành chính và ngoài giờ</button>}
 {admin&&<FormLauncher label="Thiết lập đơn giá ngoài giờ" busy={busy}><form onSubmit={e=>{
  e.preventDefault();void run(()=>request(ratePath,token,{rate:defaultRate},'PUT',true));
 }}>
  <label>Đơn giá ngoài giờ mặc định (VNĐ/giờ)<input type="number" min="0.01" step="0.01" value={defaultRate} onChange={e=>setDefaultRate(e.target.value)}/></label>
  <button disabled={busy}>Lưu đơn giá</button>
 </form></FormLauncher>}
 {supplement&&<CatalogDialog title={supplement==='overtime'?'Chấm công ngoài hành chính':supplement==='mixed'?'Bổ sung công hành chính và ngoài giờ':'Chấm công bổ sung'} busy={busy} onClose={()=>setSupplement(null)}>
  <form onSubmit={saveSupplement}>
   {error&&<p role="alert">{error}</p>}
   <label>Nhân viên<select required value={entry.membershipId} onChange={e=>setEntry({...entry,membershipId:e.target.value})}>
    <option value="">Chọn nhân viên</option>{(canApprove?members.filter(m=>m.approved):own).map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}
   </select></label>
   <label>Giờ vào (giờ Việt Nam)<input type="datetime-local" required value={entry.actualIn} onChange={e=>setEntry({...entry,actualIn:e.target.value})}/></label>
   <label>Giờ ra (giờ Việt Nam)<input type="datetime-local" required value={entry.actualOut} onChange={e=>setEntry({...entry,actualOut:e.target.value})}/></label>
   <label>Nghỉ (phút)<input type="number" required min="0" step="1" value={entry.breakMinutes} onChange={e=>setEntry({...entry,breakMinutes:e.target.value})}/></label>
   {supplement==='overtime'&&<label>Đơn giá ngoài giờ (VNĐ/giờ)<input type="number" min="0.01" step="0.01" value={entry.overtimeRate} required={!defaultRate} onChange={e=>setEntry({...entry,overtimeRate:e.target.value})}/></label>}
   {supplement==='mixed'&&<AttendanceWorkPlan draft={supplementPlan} change={setSupplementPlan} defaultRate={defaultRate} breakMinutes={Number(entry.breakMinutes)}/>}
   <label>Lý do<textarea required maxLength={1000} value={entry.reason} onChange={e=>setEntry({...entry,reason:e.target.value})}/></label>
   <button disabled={busy}>Gửi chờ duyệt</button>
  </form>
 </CatalogDialog>}
 <h3>Bảng chấm công tháng</h3>
 <label>Tháng<input type="month" value={month} disabled={exporting} onChange={e=>{if(e.target.value)M(e.target.value)}}/></label>
 <button onClick={()=>V(v=>v+1)}>Làm mới / thử lại</button>
 <label>Nhân viên trên phiếu<select value={exportMember} disabled={exporting} onChange={e=>setExportMember(e.target.value)}>
  <option value="">Tất cả trong phạm vi quyền xem</option>
  {members.map(m=><option key={m.id} value={m.id}>{m.employeeCode} · {m.employeeName}</option>)}
 </select></label>
 {(['xlsx','docx','pdf'] as const).map(format=><button key={format} type="button" disabled={busy||loading||exporting}
  onClick={()=>void exportAttendance(format)}>Xuất phiếu chấm công {format.toUpperCase()}</button>)}
 {loading?<p>Đang tải…</p>:<><p>{rows.length} bản ghi · Giờ đã duyệt: {rows.reduce((n,r)=>n+(r.status==='APPROVED'?(r.paidMinutes??0):0),0)/60}</p><div className="table-scroll"><table><thead><tr>{['Nhân viên','Giờ vào','Giờ ra','Nghỉ (phút)','Phút công','Trạng thái','GPS','Thao tác'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.slice((page-1)*10,page*10).map(r=><tr key={r.id}><td>{onViewProfile?<button type="button" onClick={()=>onViewProfile(r.membershipId)}>{r.membership.employeeName}</button>:r.membership.employeeName}</td><td>{fmt(r.actualIn)}</td><td>{fmt(r.actualOut)}</td><td>{r.breakMinutes}</td><td>{r.status==='APPROVED'?r.paidMinutes:'—'}</td><td>{labels[r.status]??r.status}<br/>{r.reason}{r.workPlan&&<WorkPlanSummary plan={r.workPlan} minutes={r.paidMinutes}/>}{r.overtimeRate!=null&&<><br/>Ngoài hành chính · {Number(r.overtimeRate).toLocaleString('vi-VN')} đ/giờ
 {r.paidMinutes!==null&&<> · {(Number(r.overtimeRate)*r.paidMinutes/60).toLocaleString('vi-VN',{maximumFractionDigits:2})} đ</>}</>}</td><td>{r.evidence.map(e=><span key={e.id}><a href={'https://www.google.com/maps?q='+e.latitude+','+e.longitude} target="_blank" rel="noopener noreferrer">{e.kind} GPS </a><button disabled={busy} onClick={()=>void run(async()=>{const v=await request<{photo:string}>('office/evidence/'+e.id,token);VP(v.photo)})}>Xem ảnh</button></span>)}</td><td>{canApprove&&(admin||r.overtimeRate==null&&!r.workPlan?.overtimeMinutes)&&r.status==='PENDING'&&<>{[true,false].map(approved=><button key={String(approved)} disabled={busy} onClick={()=>{const why=window.prompt('Lý do '+(approved?'duyệt':'từ chối'));if(why?.trim())void run(()=>request('office/attendance/'+r.id+'/approve',token,{approved,reason:why},'POST',true))}}>{approved?'Duyệt':'Từ chối'}</button>)}</>}
 {r.canEdit&&<button type="button" disabled={busy} onClick={()=>edit(r,'edit')}>Sửa chấm công</button>}
 {r.canGrantEdit&&<button type="button" disabled={busy} onClick={()=>edit(r,'grant')}>Cho phép sửa 1 lần</button>}
 {r.editGrantActive&&<small> Đã cấp 1 lượt sửa</small>}
 </td></tr>)}</tbody></table></div>{!rows.length&&<p>Chưa có dữ liệu chấm công.</p>}<button disabled={page===1} onClick={()=>Q(p=>p-1)}>Trước</button> {page} <button disabled={page*10>=rows.length} onClick={()=>Q(p=>p+1)}>Sau</button></>}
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
    {editing.workPlan&&<AttendanceWorkPlan draft={editing.workPlan} change={workPlan=>setEditing({...editing,workPlan})} defaultRate={defaultRate} breakMinutes={Number(editing.breakMinutes)}/>}
    <p>Bản ghi sẽ chuyển về Chờ duyệt sau khi lưu.{editing.oneTime?' Lưu thành công sẽ dùng hết lượt sửa.':''}</p>
   </>:<p>Nhân viên có thể lưu chỉnh sửa đúng một lần cho bản ghi này.</p>}
   <label>Lý do<textarea required maxLength={1000} value={editing.reason} disabled={busy} onChange={e=>setEditing({...editing,reason:e.target.value})}/></label>
   <button disabled={busy||!editing.reason.trim()}>{editing.mode==='grant'?'Cấp quyền sửa 1 lần':'Lưu chỉnh sửa'}</button>
  </form>
 </CatalogDialog>}
 {viewPhoto&&<div role="dialog" aria-label="Ảnh chấm công" style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(0,0,0,.85)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:16}}><img src={viewPhoto} alt="Bằng chứng chấm công" style={{maxWidth:'90vw',maxHeight:'75vh',objectFit:'contain'}}/><button onClick={()=>VP('')}>Đóng ảnh</button></div>}
 </section>
}
