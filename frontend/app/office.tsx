'use client';
import CatalogDialog from './catalog-dialog';
import {MemberProfile} from './employee-profile';
import OfficeBank from './office-bank';
import OfficeModulePicker from './office-module-picker';
import {useEffect,useState,useRef} from 'react';
import {request} from './api-client';
import OfficeMaintenance from './office-maintenance';
import OfficeSchedule from './office-schedule';
import OfficeEmployeeDirectory from './office-employee-directory';
import OfficePersonSummary from './office-person-summary';
import OfficeCarousel from './office-carousel';
import OfficeAttendance from './office-attendance';
import OfficePayroll from './office-payroll';
import OfficeCompanyExports from './office-company-exports';
import OfficeTasks from './office-tasks';
import OfficePlans from './office-plans';
import OfficeDocuments from './office-documents';
type Dept={id:string;code:string;name:string;active:boolean};
type Member={id:string;isSelf?:boolean;userId:string;employeeCode:string;employeeName:string;manager:boolean;approved:boolean;hourlyRate:string;user:{email:string;active:boolean}};
type User={id:string;email:string;active:boolean};
const empty={userId:'',employeeCode:'',employeeName:'',manager:false,approved:false,hourlyRate:'0'};
const officeModules = [
 {id:'people',label:'Phòng ban và nhân viên',permission:null},
 {id:'schedule',label:'Lịch làm việc',permission:'schedule'},
 {id:'attendance',label:'Chấm công',permission:'attendance'},
 {id:'payroll',label:'Tiền lương',permission:'payroll'},
 {id:'bank',label:'Tài khoản ngân hàng',permission:'payroll'},
 {id:'tasks',label:'Quản lý công việc',permission:'tasks'},
 {id:'plans',label:'Kế hoạch ngày',permission:'plans'},
 {id:'documents',label:'Tài liệu và biểu mẫu',permission:'documents'},
 {id:'maintenance',label:'Quản trị tự động hóa',permission:null},
];
export const officeHref=(section:string)=>'?office='+encodeURIComponent(section);
export const officeModuleLabel=(section:string)=>officeModules.find(module=>module.id===section)?.label??'Quản lý văn phòng';
export default function Office({token,roles,section,onNavigate}:{token:string;roles:readonly string[];section:string;onNavigate:(section:string)=>void}){
 const admin=roles.includes('ADMIN'), [departments,D]=useState<Dept[]>([]),[selected,S]=useState(''),[members,M]=useState<Member[]>([]),[users,U]=useState<User[]>([]),[search,Q]=useState(''),[rev,R]=useState(0),[error,E]=useState(''),[notice,N]=useState(''),[loading,L]=useState(true),[memberLoading,ML]=useState(false),[busy,B]=useState(false),[deptForm,F]=useState({code:'',name:'',active:true}),[memberForm,G]=useState(empty),[modal,H]=useState<'department'|'member'|null>(null);
 const [profileMember,setProfileMember]=useState<string|null>(null);
 const [profileDepartment,setProfileDepartment]=useState(''),[memberDepartment,setMemberDepartment]=useState('');
 useEffect(()=>{setProfileMember(null);setProfileDepartment('');H(null);E('');N('');Q('')},[section]);
 const [policy,SP]=useState<Record<string,boolean>|null>(null);
 useEffect(()=>{let live=true;SP(null);request<Record<string,boolean>>('office/module-restrictions',token).then(v=>{if(live)SP(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[token,rev]);
 const permitted=(k:string)=>policy!==null&&(admin||policy[k]!==false);
 const lock=useRef(false);
 useEffect(()=>{let live=true;L(true);E('');Promise.all([request<Dept[]>('office/departments',token),admin?request<User[]>('users',token):Promise.resolve([])]).then(([d,u])=>{if(live){D(d);U(u);S(old=>d.some(x=>x.id===old)?old:d[0]?.id??'')}}).catch(e=>{if(live)E(e.message)}).finally(()=>{if(live)L(false)});return()=>{live=false}},[token,admin,rev]);
 useEffect(()=>{let live=true;M([]);if(!selected||(admin&&section==='people')){ML(false);return;}ML(true);request<Member[]>('office/departments/'+encodeURIComponent(selected)+'/members',token).then(v=>{if(live)M(v)}).catch(e=>{if(live)E(e.message)}).finally(()=>{if(live)ML(false)});return()=>{live=false}},[token,selected,rev,admin,section]);
 async function save(){if(lock.current)return;lock.current=true;B(true);E('');N('');try{if(modal==='department')await request('office/departments',token,deptForm);else await request('office/members',token,{...memberForm,departmentId:memberDepartment});H(null);N('Đã lưu thông tin');R(v=>v+1)}catch(e){E(e instanceof Error?e.message:'Lỗi lưu')}finally{lock.current=false;B(false)}}
 const current=departments.find(d=>d.id===selected);
 const [scheduleScope,setScheduleScope]=useState('');
 const [scheduleDay,setScheduleDay]=useState(()=>new Date(Date.now()+25200000).toISOString().slice(0,10));
 const [scheduleMode,setScheduleMode]=useState<'week'|'month'>('week');
 const scheduleDepartment=admin?departments.find(d=>d.id===scheduleScope&&d.active):current;
 const companySchedule=admin&&!scheduleDepartment;
 const canViewProfiles=admin||members.some(m=>m.isSelf&&m.approved&&m.manager);
 const sections=officeModules.map(module=>({...module,show:module.id==='maintenance'?admin:!module.permission||permitted(module.permission)}));
 const activeSection=sections.find(module=>module.id===section);

 if(!section)return <div className="panel office-mobile"><OfficeCarousel key={token} token={token} admin={admin} title={admin?'Không gian quản trị':`Xin chào, ${members.find(m=>m.isSelf)?.employeeName??'bạn'}`}/><OfficeModulePicker token={token} admin={admin} modules={sections} href={officeHref} onSelect={onNavigate}/>{error&&<p role="alert">{error}</p>}</div>;
 return <div className="office-subpage">
  <nav aria-label="Đường dẫn văn phòng"><a href={officeHref('')} onClick={event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();onNavigate('')}}>← Quản lý văn phòng</a></nav>
  <div className="panel office-mobile">
  {!activeSection?<p role="alert">Không tìm thấy phân hệ.</p>:!activeSection.show&&policy?<p role="alert">Bạn chưa được cấp quyền {activeSection.label.toLowerCase()}.</p>:null}
 {section&&section!=='people'&&section!=='maintenance'&&!(section==='schedule'&&admin)&&activeSection?.show&&<><label>{section==='tasks'?'Phòng ban quản lý đội nhóm':'Phòng ban'}<select value={selected} onChange={e=>{setProfileMember(null);S(e.target.value)}}><option value="">Chọn phòng ban</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>{!current?.active&&<p>{section==='schedule'&&!loading&&!departments.length&&!error?'Tài khoản chưa thuộc phòng ban đang hoạt động đã duyệt. Hãy nhờ quản trị viên kiểm tra mục Phòng ban và nhân viên.':'Chọn phòng ban đang hoạt động để sử dụng chức năng.'}</p>}</>} {section==='people'&&<>
  {notice&&<p role="status">{notice}</p>}{!modal&&error&&<p role="alert">{error}</p>}
  {admin?<OfficeEmployeeDirectory token={token} revision={rev}
   onCreateDepartment={()=>{F({code:'',name:'',active:true});E('');H('department')}}
   onEditDepartment={d=>{F({code:d.code,name:d.name,active:d.active});E('');H('department')}}
   onEditMember={(departmentId,m)=>{
    setMemberDepartment(departmentId);
    G(m?{userId:m.userId,employeeCode:m.employeeCode,employeeName:m.employeeName,manager:m.manager,approved:m.approved,hourlyRate:String(m.hourlyRate)}:{...empty});
    E('');H('member');
   }}
   onProfile={(departmentId,memberId)=>{setProfileDepartment(departmentId);setProfileMember(memberId)}}/>:<>
    <h2>Phòng ban và nhân viên</h2>
    {loading?<p>Đang tải phòng ban…</p>:!departments.length?<p>Chưa có phòng ban được cấp quyền.</p>:<>
     <label>Phòng ban<select value={selected} onChange={e=>{setProfileMember(null);S(e.target.value);Q('')}}>
      {departments.map(d=><option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
     </select></label>
     <label>Tìm nhân viên<input value={search} onChange={e=>Q(e.target.value)} placeholder="Mã, tên, email"/></label>
     {memberLoading?<p>Đang tải nhân viên…</p>:<div className="table-scroll"><table>
      <thead><tr><th>Mã</th><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Duyệt</th></tr></thead><tbody>
      {members.filter(m=>(m.employeeCode+' '+m.employeeName+' '+m.user.email).toLowerCase().includes(search.toLowerCase())).map(m=>
       <tr key={m.id}><td>{m.employeeCode}</td><td>{canViewProfiles?<button type="button" onClick={()=>setProfileMember(m.id)}>{m.employeeName}</button>:m.employeeName}</td><td>{m.user.email}</td><td>{m.manager?'Quản lý':'Nhân viên'}</td><td>{m.approved?'Đã duyệt':'Chờ duyệt'}</td></tr>)}
      </tbody></table>{!members.length&&<p>Chưa có thành viên.</p>}</div>}
    </>}
  </>}
 </>}
 {section!=='people'&&!modal&&error&&<p role="alert">{error}</p>}
 {(section==='people'||section==='attendance')&&profileMember&&<MemberProfile key={(profileDepartment||selected)+profileMember} token={token} departmentId={profileDepartment||selected} memberId={profileMember} onClose={()=>setProfileMember(null)}/>}
 {section==='schedule'&&permitted('schedule')&&(admin||scheduleDepartment?.active)&&<OfficeSchedule
  key={scheduleDepartment?.id??'company'} token={token} departmentId={scheduleDepartment?.id??''}
  departmentName={scheduleDepartment?.name??'Toàn công ty'} members={members} admin={admin} day={scheduleDay} onDay={setScheduleDay} mode={scheduleMode} onMode={setScheduleMode}
  scopeControl={admin?<label>Phòng ban<select value={companySchedule?'':scheduleScope} onChange={e=>setScheduleScope(e.target.value)}>
   <option value="">Tất cả phòng ban</option>{departments.filter(d=>d.active).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
  </select></label>:undefined}/>}
 {(section==='attendance'||section==='payroll')&&permitted(section)&&<OfficePersonSummary key={'person-'+section} token={token}
  kind={section} canSelect={admin||roles.includes('ACCOUNTANT')}/>}
 {((section==='attendance'&&permitted('attendance'))||(section==='payroll'&&permitted('payroll')))&&(admin||roles.includes('ACCOUNTANT'))&&<OfficeCompanyExports key={section} token={token} attendance={section==='attendance'} payroll={section==='payroll'}/>}
 {section==='attendance'&&current?.active&&permitted('attendance')&&<OfficeAttendance key={'attendance-'+selected} token={token} departmentId={selected} departmentName={current.name} members={members} admin={admin} onViewProfile={canViewProfiles?setProfileMember:undefined} onClose={()=>onNavigate('')}/>}
 {section==='bank'&&current?.active&&!memberLoading&&permitted('payroll')&&<OfficeBank key={'bank-'+selected} token={token} departmentId={selected} members={members} admin={admin}/>}
 {section==='payroll'&&current?.active&&permitted('payroll')&&<OfficePayroll key={'payroll-'+selected} token={token} departmentId={selected} departmentName={current.name} admin={admin}/>}
 {section==='tasks'&&permitted('tasks')&&<OfficeTasks key={'tasks-'+selected} token={token} departmentId={current?.active?selected:''} admin={admin} members={memberLoading?[]:members}/>}
 {section==='plans'&&current?.active&&permitted('plans')&&<OfficePlans key={'plans-'+selected} token={token} departmentId={selected}/>}
 {section==='documents'&&current?.active&&!memberLoading&&permitted('documents')&&<OfficeDocuments key={'documents-'+selected} token={token} departmentId={selected} manage={admin||members.some(m=>m.manager&&m.approved)}/>}
 {section==='maintenance'&&admin&&<OfficeMaintenance token={token}/>}
 {modal&&<CatalogDialog title={modal==='department'?'Thông tin phòng ban':'Thông tin thành viên'} busy={busy} onClose={()=>H(null)}><form onSubmit={e=>{e.preventDefault();void save()}}>{error&&<p role="alert">{error}</p>}{modal==='department'?<><label>Mã phòng ban<input required maxLength={40} value={deptForm.code} readOnly={departments.some(d=>d.code===deptForm.code)} onChange={e=>F(v=>({...v,code:e.target.value}))}/></label><label>Tên phòng ban<input required maxLength={120} value={deptForm.name} onChange={e=>F(v=>({...v,name:e.target.value}))}/></label><label><input type="checkbox" checked={deptForm.active} onChange={e=>F(v=>({...v,active:e.target.checked}))}/> Hoạt động</label></>:<><p>Phòng ban: {departments.find(d=>d.id===memberDepartment)?.name}</p><label>Tài khoản<select required value={memberForm.userId} onChange={e=>G(v=>({...v,userId:e.target.value}))}><option value="">Chọn tài khoản</option>{users.map(u=><option key={u.id} value={u.id}>{u.email}{u.active?'':' (Đã khóa)'}</option>)}</select></label><label>Mã nhân viên<input required maxLength={40} value={memberForm.employeeCode} onChange={e=>G(v=>({...v,employeeCode:e.target.value}))}/></label><label>Họ tên<input required maxLength={120} value={memberForm.employeeName} onChange={e=>G(v=>({...v,employeeName:e.target.value}))}/></label><label>Đơn giá giờ (VNĐ)<input required type="number" min="0" step="0.01" value={memberForm.hourlyRate} onChange={e=>G(v=>({...v,hourlyRate:e.target.value}))}/></label><label><input type="checkbox" checked={memberForm.manager} onChange={e=>G(v=>({...v,manager:e.target.checked}))}/> Quản lý ban</label><label><input type="checkbox" checked={memberForm.approved} onChange={e=>G(v=>({...v,approved:e.target.checked}))}/> Đã duyệt</label></>}<button disabled={busy}>{busy?'Đang lưu…':'Lưu'}</button> <button type="button" disabled={busy} onClick={()=>H(null)}>Hủy</button></form></CatalogDialog>}</div></div>
}
