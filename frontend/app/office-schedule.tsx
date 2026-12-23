'use client';
import CatalogDialog from './catalog-dialog';
import FormLauncher from './form-launcher';
import {useEffect,useState,useRef,type FormEvent,type ReactNode} from 'react';
import {request} from './api-client';
import {save} from './export-data';
import styles from './office-schedule.module.css';
type Member={id:string;departmentId?:string;isSelf?:boolean;employeeName:string;employeeCode:string;approved:boolean;manager:boolean};
type Location={id:string;departmentId:string;code:string;name:string;address:string;mapsUrl:string|null;latitude:number|null;longitude:number|null;radiusMeters:number|null;active:boolean};
type Shift={id:string;membershipId:string;startsAt:string;endsAt:string;breakMinutes:number;note:string;location:Location;membership:{employeeName:string;employeeCode:string;departmentId:string}};
type History={id:string;entityId:string;action:string;createdAt:string;user:{email:string}};
type Quota={day:string;capacity:number|null;registered:number;remaining:number;closed:boolean};
type ScheduleView={departments:{id:string;name:string}[];shifts:Shift[];closures:{departmentId:string;day:string}[];members:Member[];locations:Location[]};
const monthTitle=new Intl.DateTimeFormat('vi-VN',{month:'long',year:'numeric',timeZone:'UTC'});
const dayHeaders=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const add=(d:string,n:number)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const display=(s:string)=>new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const weekday=new Intl.DateTimeFormat('vi-VN',{weekday:'long',timeZone:'UTC'});
const shortTime=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayOf=(value:string)=>new Date(Date.parse(value)+25200000).toISOString().slice(0,10);
const weekStart=(day:string)=>add(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
const blank={code:'',name:'',address:'',mapsUrl:'',latitude:'',longitude:'',radiusMeters:'',active:true};
export default function OfficeSchedule({token,departmentId,departmentName,members,admin,scopeControl,day,onDay:D,mode,onMode:V}:{token:string;departmentId:string;departmentName:string;members:Member[];admin:boolean;scopeControl?:ReactNode;day:string;onDay:(day:string)=>void;mode:'week'|'month';onMode:(mode:'week'|'month')=>void}){
 const [locations,L]=useState<Location[]>([]),[shifts,S]=useState<Shift[]>([]),[locationId,I]=useState(''),[memberId,M]=useState(''),[quota,Q]=useState<Quota|null>(null),[capacity,C]=useState(''),[start,A]=useState(day+'T08:30'),[end,Z]=useState(day+'T17:30'),[rest,B]=useState('60'),[note,N]=useState(''),[loc,F]=useState(blank),[rev,R]=useState(0),[busy,U]=useState(false),[error,E]=useState(''),[notice,T]=useState(''),[loading,J]=useState(true);
 const company=admin&&!departmentId;
 const [departments,setDepartments]=useState<ScheduleView['departments']>([]),[roster,setRoster]=useState<Member[]>([]);
 const visibleMembers=admin?roster:members;
 const nameOf=(id?:string)=>departments.find(d=>d.id===id)?.name??departmentName;
 const lock=useRef(false); const [chosen,SC]=useState<string[]>([]),[results,SR]=useState<{day:string;ok:boolean;message:string}[]>([]); const [manageOpen,MO]=useState(false); const [availability,AV]=useState<Record<string,Quota|null>>({});
 // Backend remains authoritative; manager flag alone is not a permission grant.
 const manage=admin||members.some(m=>m.isSelf&&m.manager&&m.approved);const [history,setHistory]=useState<History[]|null>(null),[exportRange,setExportRange]=useState<{from:string;to:string}|null>(null),[exporting,setExporting]=useState(false);const [summary,setSummary]=useState(company),[employeeSearch,setEmployeeSearch]=useState(''),[detail,setDetail]=useState<Shift|null>(null);const [scheduleOpen,setScheduleOpen]=useState(false); const [editId,EI]=useState(''); const [closures,CL]=useState<Record<string,boolean>>({}); const selectable=visibleMembers.filter(m=>m.approved&&(manage||m.isSelf));
 const [companyQuota,setCompanyQuota]=useState<{period:'week'|'month';day:string;capacity:string}|null>(null);
 const [companyQuotaError,setCompanyQuotaError]=useState('');
 const companyFrom=companyQuota?.day
  ?companyQuota.period==='week'?weekStart(companyQuota.day):companyQuota.day.slice(0,7)+'-01'
  :'';
 const companyThrough=companyFrom&&companyQuota
  ?companyQuota.period==='week'?add(companyFrom,6):new Date(Date.UTC(Number(companyFrom.slice(0,4)),Number(companyFrom.slice(5,7)),0)).toISOString().slice(0,10)
  :'';

 async function saveCompanyQuota(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!companyQuota||lock.current)return;
  lock.current=true;
  U(true);setCompanyQuotaError('');T('');
  try{
   const result=await request<{locations:number;departments:number;days:number;excludedDepartments:string[]}>(
    'office/quotas/company',token,{...companyQuota,capacity:Number(companyQuota.capacity)},'POST');
   const excluded=result.excludedDepartments.length
    ?' Chưa có địa điểm hoạt động: '+result.excludedDepartments.join(', ')+'.':'';
   T('Đã lưu hạn mức cho '+result.departments+' phòng ban, '+result.locations+' địa điểm và '+result.days+' ngày.'+excluded);
   setCompanyQuota(null);
   R(value=>value+1);
  }catch(error){
   setCompanyQuotaError(error instanceof Error?error.message:'Không thể lưu hạn mức toàn công ty.');
  }finally{U(false);lock.current=false}
 }
 const first=mode==='month'?day.slice(0,7)+'-01':weekStart(day);
 const last=mode==='month'?new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),1)).toISOString().slice(0,10):add(first,7);
 const week=weekStart(day),weekEnd=add(week,7);
 const viewFrom=week<first?week:first,viewTo=weekEnd>last?weekEnd:last;
 useEffect(()=>{M(old=>selectable.some(m=>m.id===old)?old:selectable[0]?.id??'')},[visibleMembers,manage]);
 useEffect(()=>{
  let live=true;
  J(true);
  const params=new URLSearchParams({from:viewFrom,to:viewTo,...(departmentId?{departmentId}:{})});
  request<ScheduleView>('office/schedule/view?'+params,token).then(data=>{
   if(!live)return;
   S(data.shifts);setDepartments(data.departments);setRoster(data.members);
   CL(Object.fromEntries(data.closures.map(row=>[row.departmentId+':'+row.day,true])));
   L(data.locations);
   if(!company)I(old=>data.locations.some(l=>l.id===old)?old:data.locations.find(l=>l.active)?.id??'');
  }).catch(e=>{if(live){S([]);CL({});E(e.message)}}).finally(()=>{if(live)J(false)});
  return()=>{live=false};
 },[token,departmentId,viewFrom,viewTo,rev,company]);
 useEffect(()=>{
  let live=true;AV({});
  if(locationId){
   const range=[first,add(last,-1),...chosen].sort();
   request<Quota[]>('office/locations/'+locationId+'/quota-range?from='+range[0]+'&to='+range[range.length-1],token)
    .then(rows=>{if(live)AV(Object.fromEntries(rows.map(row=>[row.day,row])))})
    .catch(error=>{if(live)E(error.message)});
  }
  return()=>{live=false};
 },[token,locationId,first,last,rev,chosen]);
 useEffect(()=>{const value=availability[day]??null;Q(value);C(String(value?.capacity??0));},[availability,day]);
 async function run(fn:()=>Promise<unknown>){if(lock.current)return;lock.current=true;U(true);E('');T('');try{await fn();T('Đã xử lý thành công');R(v=>v+1)}catch(e){E(e instanceof Error?e.message:'Không thể xử lý')}finally{U(false);lock.current=false}}
 const activeLocation=locations.some(l=>l.id===locationId&&l.active); const eligible=chosen.length>0&&chosen.every(d=>{const q=availability[d];return !!q&&q.capacity!==null&&q.capacity>0&&(q.remaining>0||!!editId||shifts.some(s=>s.membershipId===memberId&&s.location.id===locationId&&dayOf(s.startsAt)===d))&&(!q.closed||admin)&&(Date.parse(d+'T'+start.slice(11)+':00+07:00')>Date.now()||!!editId&&manage)});
 async function registerMany(){if(!eligible||!activeLocation||!memberId||lock.current)return;const overnight=end.slice(0,10)>start.slice(0,10);const duration=(Date.parse('2000-01-'+(overnight?'02':'01')+'T'+end.slice(11)+':00Z')-Date.parse('2000-01-01T'+start.slice(11)+':00Z'))/60000;if(!Number.isFinite(duration)||duration<=0||duration>1440||!Number.isSafeInteger(Number(rest))||Number(rest)<0||Number(rest)>duration){E('Giờ làm hoặc thời gian nghỉ không hợp lệ');return;}lock.current=true;U(true);E('');T('');SR([]);const rows:{day:string;ok:boolean;message:string}[]=[];try{for(const d of [...chosen].sort()){try{await request('office/shifts',token,{membershipId:memberId,locationId,...(editId?{editId}:{}),startsAt:d+'T'+start.slice(11)+':00+07:00',endsAt:(overnight?add(d,1):d)+'T'+end.slice(11)+':00+07:00',breakMinutes:Number(rest),note});rows.push({day:d,ok:true,message:'Đã đăng ký'})}catch(e){rows.push({day:d,ok:false,message:e instanceof Error?e.message:'Không thể đăng ký'})}SR([...rows]);}SC(rows.filter(x=>!x.ok).map(x=>x.day));if(rows.every(x=>x.ok)){EI('');setScheduleOpen(false)}T('Thành công '+rows.filter(x=>x.ok).length+'/'+rows.length+' ngày');R(v=>v+1)}finally{U(false);lock.current=false}}
 const days=Array.from({length:Math.round((Date.parse(last)-Date.parse(first))/86400000)},(_,i)=>add(first,i));
 const weekDays=Array.from({length:7},(_,index)=>add(week,index));
 const managerRows=selectable.filter(m=>(m.employeeCode+' '+m.employeeName+' '+nameOf(m.departmentId)).toLocaleLowerCase('vi').includes(employeeSearch.trim().toLocaleLowerCase('vi')));
 const weeklyShifts=shifts.filter(s=>weekDays.includes(dayOf(s.startsAt))&&(company||!locationId||s.location.id===locationId));
 const hours=(items:Shift[])=>Number((items.reduce((sum,s)=>sum+(Date.parse(s.endsAt)-Date.parse(s.startsAt))/60000-s.breakMinutes,0)/60).toFixed(2));
 const shiftLabel=(s:Shift)=>shortTime.format(new Date(s.startsAt))+'–'+shortTime.format(new Date(s.endsAt))+(dayOf(s.startsAt)!==dayOf(s.endsAt)?' +1 ngày':'');
 const weekHeader=['Mã NV','Họ tên','Phòng ban',...weekDays.map(d=>weekday.format(new Date(d))+' '+d.slice(8)+'/'+d.slice(5,7)),'Tổng giờ dự kiến'];
 const setDay=(d:string)=>{D(d);A(d+'T'+start.slice(11));Z((end.slice(0,10)>start.slice(0,10)?add(d,1):d)+'T'+end.slice(11));};
 const move=(offset:number)=>{
  SC([]);
  setDay(mode==='month'?new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7))-1+offset,1)).toISOString().slice(0,10):add(day,offset*7));
 };
 function edit(s:Shift){
  const a=new Date(Date.parse(s.startsAt)+25200000).toISOString().slice(0,16),z=new Date(Date.parse(s.endsAt)+25200000).toISOString().slice(0,16);
  setDetail(null);setScheduleOpen(true);SR([]);E('');EI(s.id);M(s.membershipId);I(s.location.id);D(a.slice(0,10));A(a);Z(z);B(String(s.breakMinutes));N(s.note);SC([a.slice(0,10)]);
 }
 function register(d:string){
  setDay(d);SC(current=>current.includes(d)?current:[d]);EI('');E('');SR([]);setScheduleOpen(true);
 }
 const isClosed=(d:string,id=departmentId)=>!!closures[id+':'+d];
 const isLocked=(s:Shift)=>isClosed(dayOf(s.startsAt),s.membership.departmentId);
 const canEdit=(s:Shift)=>admin||(!loading&&!isLocked(s)&&(manage||Date.parse(s.startsAt)>Date.now()));
 const canDelete=canEdit;
 const editDepartment=shifts.find(s=>s.id===editId)?.membership.departmentId;
 const availableLocations=company?locations.filter(l=>l.departmentId===editDepartment):locations;
 const closedCount=(d:string)=>departments.filter(dept=>isClosed(d,dept.id)).length;
 const lockedWeek=departments.length>0&&weekDays.every(d=>closedCount(d)===departments.length);
 const currentLocation=locations.find(l=>l.id===locationId);
 const mapUrl=(location:Location)=>location.mapsUrl??'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(location.latitude!==null&&location.longitude!==null?location.latitude+','+location.longitude:location.address||location.name);
 const chooseLocation=<label>Địa điểm<select value={locationId} onChange={e=>I(e.target.value)}><option value="">Chọn địa điểm</option>{availableLocations.filter(l=>manage||l.active).map(l=><option key={l.id} value={l.id}>{l.name}{l.active?'':' (Ngừng)'}</option>)}</select></label>;
 async function exportSchedule(from:string,to:string){
  const length=(Date.parse(to)-Date.parse(from))/86400000+1;
  if(!Number.isInteger(length)||length<1||length>31)throw new Error('Chọn khoảng từ 1 đến 31 ngày.');
  if(!currentLocation)throw new Error('Chọn địa điểm cần xuất lịch.');
  const [reportShifts,quotas]=await Promise.all([
   request<Shift[]>('office/departments/'+departmentId+'/shifts?from='+encodeURIComponent(from+'T00:00:00+07:00')+'&to='+encodeURIComponent(add(to,1)+'T00:00:00+07:00'),token),
   request<Quota[]>('office/locations/'+locationId+'/quota-range?from='+from+'&to='+to,token),
  ]);
  const selected=reportShifts.filter(shift=>shift.location.id===locationId&&dayOf(shift.startsAt)>=from&&dayOf(shift.startsAt)<=to&&managerRows.some(member=>member.id===shift.membershipId));
  if(!selected.length)throw new Error('Khoảng đã chọn chưa có ca để xuất.');
  const reportDays=Array.from({length},(_,index)=>add(from,index));
  const header=['Mã NV','Họ tên','Phòng ban',...reportDays.map(d=>weekday.format(new Date(d))+' '+d.slice(8)+'/'+d.slice(5,7)),'Tổng giờ dự kiến'];
  const {Workbook}=await import('exceljs');
  const workbook=new Workbook();
  const combined=managerRows.map(member=>{
   const entries=selected.filter(shift=>shift.membershipId===member.id);
   return [member.employeeCode,member.employeeName,departmentName,...reportDays.map(d=>entries.filter(shift=>dayOf(shift.startsAt)===d)
    .map(shift=>shiftLabel(shift)+' · '+shift.location.name+' · nghỉ '+shift.breakMinutes+' phút'+(shift.note?' · '+shift.note:'')).join(' / ')||'Chưa đăng ký'),hours(entries)];
  });
  const details=selected;
  const sheets=[
   {name:'Tổng hợp',header,rows:[...combined,['Tổng cộng','','',...reportDays.map(()=>''),hours(details)]]},
   {name:'Chi tiết',header:['STT','Mã NV','Họ tên','Phòng ban','Địa điểm','Ngày bắt đầu','Giờ bắt đầu','Ngày kết thúc','Giờ kết thúc','Nghỉ (phút)','Giờ dự kiến','Ghi chú','Trạng thái chốt'],
    rows:details.map((shift,index)=>[index+1,shift.membership.employeeCode,shift.membership.employeeName,departmentName,shift.location.name,dayOf(shift.startsAt),shortTime.format(new Date(shift.startsAt)),dayOf(shift.endsAt),shortTime.format(new Date(shift.endsAt)),shift.breakMinutes,hours([shift]),shift.note,quotas.find(q=>q.day===dayOf(shift.startsAt))?.closed?'Đã chốt':'Đang mở'])},
   {name:'Số lượng',header:['Ngày','Phòng ban','Địa điểm','Hạn mức','Đã đăng ký','Còn trống'],
    rows:quotas.map(q=>[q.day,departmentName,currentLocation.name,q.capacity??'Chưa thiết lập',q.registered,q.remaining])},
  ];
  for(const sheet of sheets){
   const ws=workbook.addWorksheet(sheet.name);
   ws.mergeCells(1,1,1,sheet.header.length);
   ws.getCell('A1').value=departmentName+' | '+from+' – '+to;
   ws.getCell('A1').font={bold:true,size:14,name:'Arial'};
   ws.addRow(sheet.header);
   sheet.rows.forEach(row=>ws.addRow(row));
   ws.columns.forEach(column=>{column.width=23;column.alignment={wrapText:true,vertical:'middle'};column.font={name:'Arial'};});
   ws.getRow(2).font={bold:true,color:{argb:'FFFFFFFF'},name:'Arial'};
   ws.getRow(2).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF164A80'}};
   ws.views=[{state:'frozen',xSplit:2,ySplit:2}];
   ws.autoFilter={from:{row:2,column:1},to:{row:2,column:sheet.header.length}};
  }
  const buffer=await workbook.xlsx.writeBuffer();
  const name=departmentName.replace(/[\/:*?"<>|]/g,'-');
  save(`Lich-lam-${name}-${from}-${to}.xlsx`,new Blob([new Uint8Array(buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 }
 const renderShifts=(d:string)=>shifts.filter(s=>(company||!locationId||s.location.id===locationId)&&dayOf(s.startsAt)===d&&(!manage||!employeeSearch||(s.membership.employeeCode+' '+s.membership.employeeName+' '+nameOf(s.membership.departmentId)).toLocaleLowerCase('vi').includes(employeeSearch.trim().toLocaleLowerCase('vi'))));
 const renderCards=(entries:Shift[])=><>{entries.map(s=><button type="button" className={styles.shift} key={s.id} onClick={()=>setDetail(s)}>
    <strong>{shiftLabel(s)}</strong><span>{s.membership.employeeName} · {s.membership.employeeCode}</span><small>{company?nameOf(s.membership.departmentId)+' · ':''}{s.location.name} · Nghỉ {s.breakMinutes} phút</small>
    {members.some(m=>m.id===s.membershipId&&m.isSelf)&&<small className={styles.owned}>Ca của bạn</small>}
   </button>)}
   {!entries.length&&<small>Chưa có ca hiển thị</small>}</>;
 function closure(closed:boolean){
  if(window.confirm((closed?'Chốt':'Mở lại')+' lịch '+departmentName+' từ '+week+' đến '+add(week,6)+'?'))
   void run(()=>request('office/schedule/closure',token,{departmentId,company,day:week,week:true,closed}));
 }
 return <section className={styles.schedule}><header className={styles.calendarHeader}>
  <div><p>{departmentName} · Giờ Việt Nam</p><h2>{monthTitle.format(new Date(day+'T00:00:00Z'))}</h2></div>
  <div className={styles.controls}>
   {admin&&<button type="button" disabled={busy||loading||!departments.length} onClick={()=>closure(!lockedWeek)}>{lockedWeek?'Mở khóa tuần':'Khóa tuần'}</button>}
   <span className={styles.lockBadge} data-locked={lockedWeek}>{loading?'Đang tải':lockedWeek?'Tuần đã khóa':weekDays.some(d=>closedCount(d)>0)?'Khóa một phần':'Tuần chưa khóa'}</span>
  </div>
 </header>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className={styles.toolbar}>
  <div className={styles.controls}>
   <button type="button" aria-label="Kỳ trước" onClick={()=>move(-1)}>‹</button>
   <button type="button" onClick={()=>{SC([]);setDay(today())}}>Hôm nay</button>
   <button type="button" aria-label="Kỳ sau" onClick={()=>move(1)}>›</button>
   <button type="button" disabled={busy||loading} onClick={()=>{E('');R(value=>value+1)}}>Làm mới</button>
   <button type="button" onClick={()=>{V('week');SC([])}} aria-pressed={mode==='week'}>Tuần</button>
   <button type="button" onClick={()=>{V('month');SC([])}} aria-pressed={mode==='month'}>Tháng</button>
  </div>
  <label>Ngày xem<input type="date" required value={day} onChange={e=>{if(e.target.value){SC([]);setDay(e.target.value)}}}/></label>
  {scopeControl}{!company&&chooseLocation}{!company&&currentLocation&&<a href={mapUrl(currentLocation)} target="_blank" rel="noreferrer">Xem Google Maps</a>}
 </div>
 {manage&&<div className={styles.controls}><label>Tìm nhân viên<input value={employeeSearch} onChange={e=>setEmployeeSearch(e.target.value)} placeholder={company?'Mã, họ tên hoặc phòng ban':'Mã hoặc họ tên'}/></label><button type="button" aria-expanded={summary&&mode==='week'} onClick={()=>{setSummary(!summary);V('week');SC([])}}>Tổng hợp tuần</button>{!company&&<button disabled={busy||loading||!currentLocation} onClick={()=>{E('');setExportRange({from:week,to:add(week,6)});}}>Xuất Excel lịch đăng ký</button>}</div>}
 {exportRange&&<CatalogDialog title="Xuất Excel lịch đăng ký" busy={exporting} onClose={()=>setExportRange(null)}>
  <form onSubmit={async event=>{event.preventDefault();if(exporting)return;setExporting(true);E('');try{await exportSchedule(exportRange.from,exportRange.to);setExportRange(null)}catch(error){E(error instanceof Error?error.message:'Không thể xuất Excel')}finally{setExporting(false)}}}>
   {error&&<p role="alert">{error}</p>}
   <p>{departmentName} · {currentLocation?.name}</p>
   <label>Từ ngày<input type="date" required value={exportRange.from} onChange={e=>setExportRange({...exportRange,from:e.target.value})}/></label>
   <label>Đến ngày<input type="date" required value={exportRange.to} onChange={e=>setExportRange({...exportRange,to:e.target.value})}/></label>
   <button disabled={exporting}>{exporting?'Đang xuất…':'Tải Excel'}</button>
  </form>
 </CatalogDialog>}
 <p className={styles.period}>{first.slice(8)}/{first.slice(5,7)} – {add(last,-1).slice(8)}/{add(last,-1).slice(5,7)}/{day.slice(0,4)} · Giờ Việt Nam</p>
 {loading?<p>Đang tải lịch…</p>:<div key={mode+first} className={mode==='week'?styles.week:styles.month}>
 {mode==='month'&&dayHeaders.map(label=><div className={styles.weekday} key={label}>{label}</div>)}
 {mode==='month'&&Array.from({length:(new Date(first).getUTCDay()+6)%7},(_,index)=><span aria-hidden="true" key={'pad'+index}/>)}
 {days.map(d=>{
  const q=availability[d],entries=renderShifts(d),own=entries.some(s=>members.some(m=>m.id===s.membershipId&&m.isSelf));
  return <div key={d} className={styles.day} data-selected={d===day} data-today={d===today()} data-locked={company?departments.length>0&&closedCount(d)===departments.length:isClosed(d)}>
   <button className={styles.dayButton} type="button" aria-pressed={d===day} onClick={()=>setDay(d)}>
    <span>{mode==='week'&&weekday.format(new Date(d))}</span><strong>{d.slice(8)}{mode==='week'&&'/'+d.slice(5,7)}</strong>
   </button>
   <small className={styles.capacity}>{company?(closedCount(d)?(closedCount(d)===departments.length?'Đã khóa':closedCount(d)+' phòng đã khóa'):entries.length+' ca'):isClosed(d)?'Đã khóa':!q?'Chưa tải hạn mức':q.capacity?(`${q.registered}/${q.capacity} · ${q.remaining?`Còn ${q.remaining}`:'Hết chỗ'}`):'Chưa mở'}</small>
   {mode==='month'&&entries.length>0&&(!company||closedCount(d)>0)&&<small className={styles.capacity}>{entries.length} ca{own?' · Của bạn':''}</small>}
   {mode==='week'&&<div className={styles.entries}>{renderCards(entries)}</div>}
   {!company&&mode==='week'&&<div className={styles.controls}>
    <button type="button" disabled={busy||!q?.capacity||(!admin&&isClosed(d))||d<today()} onClick={()=>register(d)}>Đăng ký</button>
    <label className={styles.multiDay}><input type="checkbox" checked={chosen.includes(d)} disabled={busy||d<today()||!!editId||(!admin&&isClosed(d))} onChange={()=>SC(current=>current.includes(d)?current.filter(value=>value!==d):[...current,d])}/> Chọn ngày</label>
   </div>}
  </div>
 })}
 </div>}
 {mode==='month'&&!loading&&<section className={styles.selectedDay} aria-label="Ca của ngày đã chọn">
  <h3>{weekday.format(new Date(day))} · {day.slice(8)}/{day.slice(5,7)}</h3>
  <div className={styles.entries}>{renderCards(renderShifts(day))}</div>
  {!company&&<div className={styles.controls}><button type="button" disabled={busy||!quota?.capacity||(!admin&&isClosed(day))||day<today()} onClick={()=>register(day)}>Đăng ký</button>
   <label className={styles.multiDay}><input type="checkbox" disabled={busy||day<today()||!!editId||(!admin&&isClosed(day))} checked={chosen.includes(day)} onChange={()=>SC(current=>current.includes(day)?current.filter(d=>d!==day):[...current,day])}/> Chọn ngày</label>
  </div>}
 </section>}

 {summary&&manage&&mode==='week'&&<section className={styles.summary}><h3>Lịch từng nhân viên</h3>
 <p>{new Set(weeklyShifts.map(s=>s.membershipId)).size}/{selectable.length} nhân viên đã đăng ký · {weeklyShifts.length} ca · {hours(weeklyShifts)} giờ dự kiến</p>
 <div className={styles.summaryScroll} tabIndex={0}><table><thead><tr>{weekHeader.map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{managerRows.map(m=>{const entries=weeklyShifts.filter(s=>s.membershipId===m.id);return <tr key={m.id}><td>{m.employeeCode}</td><td>{m.employeeName}</td><td>{nameOf(m.departmentId)}</td>{weekDays.map(d=><td key={d}>{entries.filter(s=>dayOf(s.startsAt)===d).map(s=><div key={s.id}>{shiftLabel(s)} · {s.location.name} · nghỉ {s.breakMinutes} phút {s.note}</div>)}{!entries.some(s=>dayOf(s.startsAt)===d)&&'Chưa đăng ký'}</td>)}<td>{hours(entries)}</td></tr>})}</tbody></table></div></section>}

 {detail&&<CatalogDialog title="Chi tiết ca làm việc" busy={busy} onClose={()=>setDetail(null)}><strong>{detail.membership.employeeName} · {detail.membership.employeeCode}</strong><p>{nameOf(detail.membership.departmentId)} · {detail.location.name}</p>{isLocked(detail)&&<p>Lịch ngày này đã khóa chỉnh sửa.</p>}<p>{display(detail.startsAt)} – {display(detail.endsAt)}</p><p>Nghỉ {detail.breakMinutes} phút</p>{detail.note&&<p className={styles.note}>{detail.note}</p>}<a href={mapUrl(detail.location)} target="_blank" rel="noreferrer">Xem Google Maps</a><div className={styles.controls}>{canEdit(detail)&&<button disabled={busy} onClick={()=>edit(detail)}>Sửa lịch</button>}{canDelete(detail)&&<button disabled={busy} onClick={()=>{if(window.confirm('Hủy ca đã chọn?'))void run(async()=>{await request('office/shifts/'+detail.id+'/cancel',token,{});setDetail(null);})}}>Hủy ca</button>}</div>{error&&<p role="alert">{error}</p>}</CatalogDialog>}
 {quota&&<p>{quota.capacity===null?'Chưa thiết lập hạn mức':'Hạn mức '+quota.capacity} · Đã đăng ký {quota.registered} · Còn {quota.remaining} · {quota.closed?'Đã chốt':'Chưa chốt'}</p>}
 {admin&&<div className={styles.controls}>
  <button type="button" className="module-primary" disabled={busy} onClick={()=>{
   setCompanyQuota({period:mode==='month'?'month':'week',day,capacity:''});setCompanyQuotaError('');
  }}>Thiết lập hạn mức toàn công ty</button>
 </div>}
 {companyQuota&&<CatalogDialog title="Thiết lập hạn mức toàn công ty" busy={busy} onClose={()=>setCompanyQuota(null)}>
  <form onSubmit={saveCompanyQuota}>
   {companyQuotaError&&<p role="alert">{companyQuotaError}</p>}
   <label>Áp dụng theo<select value={companyQuota.period} onChange={event=>setCompanyQuota({...companyQuota,period:event.target.value==='month'?'month':'week'})}>
    <option value="week">Tuần (Thứ Hai đến Chủ nhật)</option><option value="month">Tháng</option>
   </select></label>
   <label>Ngày thuộc kỳ<input type="date" required min="1000-01-01" max="9998-12-31" value={companyQuota.day}
    onChange={event=>setCompanyQuota({...companyQuota,day:event.target.value})}/></label>
   {companyFrom&&<p>Áp dụng từ {companyFrom.split('-').reverse().join('/')} đến {companyThrough.split('-').reverse().join('/')} cho mọi địa điểm đang hoạt động thuộc các phòng ban đang hoạt động.</p>}
   <label>Số chỗ mỗi ngày, mỗi địa điểm<input required type="number" min="0" max="100000" step="1" value={companyQuota.capacity}
    onChange={event=>setCompanyQuota({...companyQuota,capacity:event.target.value})}/></label>
   <p>Hạn mức mới thay thế hạn mức đã đặt trong kỳ. Nhập 0 để ngừng nhận đăng ký.</p>
   <button disabled={busy}>{busy?'Đang lưu…':'Áp dụng cho toàn công ty'}</button>
  </form>
 </CatalogDialog>}
 {manage&&!company&&<button type="button" onClick={()=>MO(v=>!v)}>{manageOpen?'Ẩn quản trị lịch':'Quản trị hạn mức và địa điểm'}</button>}{manage&&manageOpen&&<><FormLauncher label="Thiết lập hạn mức" busy={busy} disabled={!locationId}><form onSubmit={e=>{e.preventDefault();void run(()=>request('office/quotas',token,{locationId,days:chosen.length?chosen:weekDays,capacity:Number(capacity)}))}}>{error&&<p role="alert">{error}</p>}<label>Số lượng đăng ký cho {chosen.length||7} ngày<input type="number" min="0" max="100000" step="1" required value={capacity} onChange={e=>C(e.target.value)}/></label><button disabled={busy||!locationId||(!admin&&!!quota?.closed)}>Lưu số lượng đăng ký</button></form></FormLauncher></>}
 {!company&&<button type="button" className="module-primary" disabled={busy||!chosen.length} onClick={()=>{E('');SR([]);setScheduleOpen(true)}}>Đăng ký lịch làm việc</button>}
 {scheduleOpen&&<CatalogDialog title={editId?'Sửa lịch làm việc':'Đăng ký lịch làm việc'} busy={busy} wide onClose={()=>{setScheduleOpen(false);if(editId){EI('');SC([])}}}>
 <form onSubmit={e=>{e.preventDefault();void registerMany()}}>{error&&<p role="alert">{error}</p>}{editId&&<button type="button" disabled={busy} onClick={()=>{EI('');SC([]);setScheduleOpen(false)}}>Thoát sửa lịch</button>}{chooseLocation}{currentLocation&&<a href={mapUrl(currentLocation)} target="_blank" rel="noreferrer">Xem Google Maps</a>}<p>{departmentName} · {chosen.length} ngày. Ca qua đêm chiếm chỗ theo ngày bắt đầu.</p><button type="button" disabled={busy||!!editId||!chosen.length} onClick={()=>SC([])}>Bỏ chọn tất cả</button>{chosen.map(d=><p key={d}>{d}: {availability[d]===undefined?'Đang kiểm tra':!availability[d]?'Không tải được hạn mức':availability[d]?.closed&&!admin?'Đã chốt':!availability[d]?.capacity?'Chưa mở đăng ký':!availability[d]?.remaining?'Hết chỗ':'Còn '+availability[d]?.remaining+' chỗ'}</p>)}{!activeLocation&&<p>Chưa có địa điểm hoạt động. Liên hệ quản trị viên.</p>}{manage&&<label>Nhân viên<select required value={memberId} disabled={!!editId} onChange={e=>M(e.target.value)}><option value="">Chọn nhân viên</option>{selectable.filter(m=>!company||m.id===memberId).map(m=><option key={m.id} value={m.id}>{m.employeeCode} – {m.employeeName}</option>)}</select></label>}<label>Giờ bắt đầu (VN)<input required type="time" value={start.slice(11)} onChange={e=>A(day+'T'+e.target.value)}/></label><label>Giờ kết thúc (VN)<input required type="time" value={end.slice(11)} onChange={e=>Z(end.slice(0,10)+'T'+e.target.value)}/></label><label><input type="checkbox" checked={end.slice(0,10)>start.slice(0,10)} onChange={e=>Z((e.target.checked?add(day,1):day)+'T'+end.slice(11))}/> Kết thúc vào ngày hôm sau</label><label>Nghỉ (phút)<input required type="number" min="0" step="1" value={rest} onChange={e=>B(e.target.value)}/></label><label>Ghi chú<textarea maxLength={1000} value={note} onChange={e=>N(e.target.value)}/></label><p>Giờ dự kiến: {Math.max(0,(Date.parse(end+'+07:00')-Date.parse(start+'+07:00'))/3600000-Number(rest)/60).toLocaleString('vi-VN',{maximumFractionDigits:2})} giờ</p><button disabled={busy||!memberId||!activeLocation||!eligible}>{editId?'Lưu thay đổi':'Đăng ký '+chosen.length+' ngày'}</button></form>{results.length>0&&<div role="status">{results.map(x=><p key={x.day}>{x.day}: {x.message}</p>)}</div>}</CatalogDialog>}{!scheduleOpen&&results.length>0&&<div role="status">{results.map(x=><p key={x.day}>{x.day}: {x.message}</p>)}</div>}
 {manage&&manageOpen&&<button type="button" disabled={busy} onClick={()=>{E('');request<History[]>('office/departments/'+departmentId+'/schedule/history',token).then(setHistory).catch(error=>E(error.message));}}>Lịch sử chốt lịch</button>}
 {history&&<CatalogDialog title="Lịch sử chốt lịch" busy={false} onClose={()=>setHistory(null)}>{history.length===0?<p>Chưa có thao tác chốt hoặc mở lại lịch.</p>:<div className={styles.summaryScroll}><table><thead><tr><th>Ngày đầu kỳ</th><th>Thao tác</th><th>Người thực hiện</th><th>Thời điểm</th></tr></thead><tbody>{history.map(row=><tr key={row.id}><td>{row.entityId.split(':').at(-1)}</td><td>{row.action==='CLOSE'?'Chốt':'Mở lại'}</td><td>{row.user.email}</td><td>{display(row.createdAt)}</td></tr>)}</tbody></table></div>}</CatalogDialog>}
 {manage&&manageOpen&&<FormLauncher label="Thêm / sửa địa điểm" busy={busy} wide><form onSubmit={e=>{e.preventDefault();void run(()=>request('office/locations',token,{...loc,departmentId},'POST',true))}}>{error&&<p role="alert">{error}</p>}<h3>Thêm / sửa địa điểm</h3><button type="button" onClick={()=>F(blank)}>Thêm mới</button> <button type="button" disabled={!locationId} onClick={()=>{const l=locations.find(x=>x.id===locationId);if(l)F({code:l.code,name:l.name,address:l.address,mapsUrl:l.mapsUrl??'',latitude:l.latitude?.toString()??'',longitude:l.longitude?.toString()??'',radiusMeters:l.radiusMeters?.toString()??'',active:l.active})}}>Sửa địa điểm đã chọn</button>{(['code','name','address','mapsUrl'] as const).map((k,i)=><label key={k}>{['Mã','Tên','Địa chỉ','Google Maps'][i]}<input required={k!=='mapsUrl'} value={loc[k]} onChange={e=>F(v=>({...v,[k]:e.target.value}))}/></label>)}<label>Vĩ độ GPS<input type="number" min="-90" max="90" step="any" value={loc.latitude} onChange={e=>F(v=>({...v,latitude:e.target.value}))}/></label>
 <label>Kinh độ GPS<input type="number" min="-180" max="180" step="any" value={loc.longitude} onChange={e=>F(v=>({...v,longitude:e.target.value}))}/></label>
 <label>Bán kính chấm công (m)<input type="number" min="10" max="5000" value={loc.radiusMeters} onChange={e=>F(v=>({...v,radiusMeters:e.target.value}))}/></label>
 <label><input type="checkbox" checked={loc.active} onChange={e=>F(v=>({...v,active:e.target.checked}))}/> Hoạt động</label><button disabled={busy}>Lưu địa điểm</button></form></FormLauncher>}</section>
}
