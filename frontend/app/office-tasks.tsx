'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import CatalogDialog from './catalog-dialog';
import FormLauncher from './form-launcher';
import {request} from './api-client';
import styles from './office-tasks.module.css';

type Person={id:string;employeeName:string;departmentId?:string};
type Member=Person&{manager:boolean;approved:boolean;isSelf?:boolean};
type Team={id:string;name:string;members:{membership:Person}[]};
type Task={id:string;teamId:string;assigneeId:string|null;title:string;description:string;dueAt:string;priority:string;status:string;
 assignee:{employeeName:string}|null;team:{name:string;departmentId:string};manage:boolean;support:boolean;canStatus:boolean;canHelp:boolean};
type Board={departments:{id:string;name:string;active:boolean}[];people:Person[];memberships:{id:string;departmentId:string}[];tasks:Task[]};
type Details={checklist:{id:string;title:string;done:boolean}[];comments:{id:string;body:string;createdAt:string;authorName?:string}[];
 collaborators:{membership:Person}[];progress:number|null};
const states=[['TODO','Cần làm'],['DOING','Đang làm'],['DONE','Hoàn thành']] as const;
const priorities={LOW:'Thấp',MEDIUM:'Trung bình',HIGH:'Cao'};
const date=(value:string)=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const localTime=(value:string)=>new Date(Date.parse(value)+25200000).toISOString().slice(0,16);
const overdue=(task:Task)=>task.status!=='DONE'&&Date.parse(task.dueAt)<Date.now();

export default function OfficeTasks({token,departmentId,admin,members}:{token:string;departmentId:string;admin:boolean;members:Member[]}){
 const manageTeam=admin||members.some(m=>m.isSelf&&m.manager&&m.approved);
 const [board,setBoard]=useState<Board|null>(null),[teams,setTeams]=useState<Team[]>([]);
 const [team,setTeam]=useState(''),[newTeam,setNewTeam]=useState(''),[newMember,setNewMember]=useState('');
 const [search,setSearch]=useState(''),[department,setDepartment]=useState('');
 const [selected,setSelected]=useState(''),[details,setDetails]=useState<Details|null>(null);
 const [assignment,setAssignment]=useState<'new'|'edit'|null>(null),[mode,setMode]=useState<'all'|'departments'|'person'>(admin?'all':'person');
 const [targets,setTargets]=useState<string[]>([]),[assignee,setAssignee]=useState('');
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[due,setDue]=useState(''),[priority,setPriority]=useState('MEDIUM');
 const [item,setItem]=useState(''),[comment,setComment]=useState(''),[supporter,setSupporter]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[revision,refresh]=useState(0);
 const lock=useRef(false);
 useEffect(()=>{let live=true;
  request<Board>('office/task-board',token).then(value=>{if(live)setBoard(value)}).catch(e=>{if(live)setError(e.message)});
  return()=>{live=false};
 },[token,revision]);
 useEffect(()=>{let live=true;if(!departmentId||!manageTeam)return;
  request<Team[]>('office/departments/'+encodeURIComponent(departmentId)+'/teams',token).then(value=>{
   if(live){setTeams(value);setTeam(id=>value.some(team=>team.id===id)?id:value[0]?.id??'')}
  }).catch(e=>{if(live)setError(e.message)});
  return()=>{live=false};
 },[token,departmentId,manageTeam,revision]);
 useEffect(()=>{let live=true;
  if(selected)request<Details>('office/tasks/'+encodeURIComponent(selected)+'/details',token)
   .then(value=>{if(live)setDetails(value)}).catch(e=>{if(live)setError(e.message)});
  return()=>{live=false};
 },[token,selected,revision]);

 async function save(path:string,body:unknown,after?:()=>void,method='POST',message='Đã lưu công việc'){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await request(path,token,body,method,true);after?.();setNotice(message);refresh(v=>v+1)}
  catch(e){setError(e instanceof Error?e.message:'Không thể lưu công việc')}
  finally{setBusy(false);lock.current=false}
 }
 const task=board?.tasks.find(t=>t.id===selected);
 const activeTeam=teams.find(t=>t.id===team);
 const departments=board?.departments??[];
 const activeDepartments=departments.filter(d=>d.active);
 const departmentName=(id:string)=>departments.find(d=>d.id===id)?.name??'Phòng ban';
 const tasks=board?.tasks??[];
 const visible=tasks.filter(t=>(!department||t.team.departmentId===department)&&
  [t.title,t.description,t.assignee?.employeeName,departmentName(t.team.departmentId)].some(value=>value?.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))));
 const taskPath='office/tasks/'+encodeURIComponent(selected);
 const detailPath=taskPath+'/details';
 function openAssignment(edit?:Task){
  setError('');setAssignment(edit?'edit':'new');setMode(admin?'all':'person');setTargets([]);setAssignee(edit?.assigneeId??'');
  setTitle(edit?.title??'');setDescription(edit?.description??'');setDue(edit?localTime(edit.dueAt):'');setPriority(edit?.priority??'MEDIUM');
 }
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const dueAt=new Date(due+':00+07:00');
  if(!Number.isFinite(+dueAt)){setError('Chọn hạn hoàn thành hợp lệ.');return}
  const fields={title,description,dueAt:dueAt.toISOString(),priority};
  if(assignment==='edit')void save(taskPath,{...fields,assigneeId:assignee||null},()=>setAssignment(null),'PUT');
  else if(mode==='person')void save('office/tasks',{...fields,teamId:team,assigneeId:assignee},()=>setAssignment(null));
  else void save('office/tasks/departments',{...fields,departmentIds:mode==='all'?'ALL':targets},()=>setAssignment(null),'POST','Đã giao việc cho các phòng ban đã chọn');
 }
 function openTask(id:string){
  setDetails(null);setError('');setSelected(id);setItem('');setComment('');setSupporter('');
 }
 return <section className={styles.board}>
  <header className={styles.header}>
   <div><h2>Bảng phân công</h2><p>{tasks.length} công việc · {tasks.filter(t=>t.status==='DONE').length} hoàn thành · {tasks.filter(overdue).length} quá hạn</p></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy} onClick={()=>{setError('');refresh(v=>v+1)}}>Làm mới</button>
    {(admin||manageTeam&&!!activeTeam)&&<button type="button" className="module-primary" disabled={busy||!board} onClick={()=>openAssignment()}>+ Giao việc</button>}
   </div>
  </header>
  {!selected&&!assignment&&error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  <div className={styles.filters}>
   <label>Tìm công việc<input type="search" placeholder="Tiêu đề, phòng ban, người thực hiện" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <label>Phòng ban trên bảng<select value={department} onChange={e=>setDepartment(e.target.value)}>
    <option value="">Tất cả phòng ban</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}{d.active?'':' (Ngừng hoạt động)'}</option>)}
   </select></label>
  </div>
  {!board&&!error?<p>Đang tải công việc…</p>:<div className={styles.columns}>
   {states.map(([status,label])=>{
    const cards=visible.filter(t=>t.status===status);
    return <section key={status} className={styles.column} data-status={status}><h3>{label}<span>{cards.length}</span></h3>
     {cards.length===0&&<p className={styles.empty}>Chưa có công việc</p>}
     {cards.map(t=><button type="button" className={styles.card} key={t.id} onClick={()=>openTask(t.id)}>
      <span className={styles.pin} aria-hidden="true"/>
      <span className={styles.department}>{departmentName(t.team.departmentId)}</span>
      <strong>{t.title}</strong>
      <span>{t.assignee?.employeeName??'Cả phòng ban'}</span>
      <span className={styles.meta}><time dateTime={t.dueAt}>{date(t.dueAt)}</time><span data-high={t.priority==='HIGH'}>{overdue(t)?'Quá hạn':priorities[t.priority as keyof typeof priorities]}</span></span>
     </button>)}
    </section>
   })}
  </div>}
  {manageTeam&&departmentId&&<details className={styles.teams}><summary>Quản lý đội nhóm · {departmentName(departmentId)}</summary>
   <div className={styles.actions}>
    <FormLauncher label="Tạo đội nhóm" busy={busy}><form onSubmit={e=>{e.preventDefault();void save('office/teams',{departmentId,name:newTeam},()=>setNewTeam(''))}}>
     {error&&<p role="alert">{error}</p>}<label>Tên đội nhóm<input required maxLength={120} value={newTeam} onChange={e=>setNewTeam(e.target.value)}/></label>
     <button disabled={busy}>Tạo nhóm</button>
    </form></FormLauncher>
    {activeTeam&&<FormLauncher label="Thêm thành viên đội nhóm" busy={busy}><form onSubmit={e=>{e.preventDefault();void save('office/teams/'+encodeURIComponent(team)+'/members',{membershipId:newMember},()=>setNewMember(''))}}>
     {error&&<p role="alert">{error}</p>}<label>Thêm thành viên<select required value={newMember} onChange={e=>setNewMember(e.target.value)}>
      <option value="">Chọn nhân viên</option>{members.filter(m=>m.approved&&!activeTeam.members.some(x=>x.membership.id===m.id)).map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}
     </select></label><button disabled={busy}>Thêm</button>
    </form></FormLauncher>}
   </div>
   <label>Đội nhóm<select value={team} onChange={e=>{setTeam(e.target.value);setNewMember('')}}>
    {teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
   </select></label>
  </details>}
  {assignment&&<CatalogDialog title={assignment==='edit'?'Sửa công việc':'Giao việc'} busy={busy} wide onClose={()=>{setAssignment(null);setError('')}}>
   <form className={styles.form} onSubmit={submit}>
    {error&&<p role="alert">{error}</p>}
    {assignment==='new'&&admin&&<label>Phạm vi giao việc<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
     <option value="all">Tất cả phòng ban đang hoạt động ({activeDepartments.length})</option>
     <option value="departments">Chọn phòng ban</option><option value="person">Giao cho một nhân viên</option>
    </select></label>}
    {assignment==='new'&&mode==='departments'&&<fieldset className={styles.deptList}><legend>Phòng ban nhận việc</legend>
     {activeDepartments.map(d=><label key={d.id}><input type="checkbox" checked={targets.includes(d.id)}
      onChange={e=>setTargets(v=>e.target.checked?[...v,d.id]:v.filter(id=>id!==d.id))}/>{d.name}</label>)}
    </fieldset>}
    {assignment==='new'&&mode==='person'&&<div className={styles.fields}>
     <label>Đội nhóm<select required value={team} onChange={e=>{setTeam(e.target.value);setAssignee('')}}>
      <option value="">Chọn đội nhóm</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
     </select></label>
     <label>Người thực hiện<select required value={assignee} onChange={e=>setAssignee(e.target.value)}>
      <option value="">Chọn người thực hiện</option>{activeTeam?.members.map(({membership:m})=><option key={m.id} value={m.id}>{m.employeeName}</option>)}
     </select></label>
    </div>}
    {assignment==='edit'&&task&&<label>Người thực hiện<select value={assignee} onChange={e=>setAssignee(e.target.value)}>
     <option value="">Cả phòng ban</option>
     {task.assigneeId&&!board?.people.some(m=>m.id===task.assigneeId)&&<option value={task.assigneeId}>{task.assignee?.employeeName}</option>}
     {board?.people.filter(m=>m.departmentId===task.team.departmentId).map(m=><option key={m.id} value={m.id}>{m.employeeName}</option>)}
    </select></label>}
    <label>Tiêu đề<input required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Mô tả<textarea required rows={4} maxLength={10000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <div className={styles.fields}>
     <label>Hạn hoàn thành (giờ Việt Nam)<input required type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></label>
     <label>Ưu tiên<select value={priority} onChange={e=>setPriority(e.target.value)}>
      {Object.entries(priorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
     </select></label>
    </div>
    <div className={styles.actions}><button type="submit" className="module-primary" disabled={busy||assignment==='new'&&(mode==='departments'&&!targets.length||mode==='all'&&!activeDepartments.length)}>{assignment==='edit'?'Lưu chỉnh sửa':'Giao việc'}</button>
     <button type="button" disabled={busy} onClick={()=>setAssignment(null)}>Hủy</button></div>
   </form>
  </CatalogDialog>}
  {task&&!assignment&&<CatalogDialog title={task.title} busy={busy} wide onClose={()=>setSelected('')}>
   <div className={styles.detail}>
    {error&&<p role="alert">{error}</p>}
    <p>{departmentName(task.team.departmentId)} · {task.assignee?.employeeName??'Cả phòng ban'} · {date(task.dueAt)}</p>
    <p className={styles.description}>{task.description}</p>
    {admin&&<div className={styles.actions}>
     <button type="button" disabled={busy} onClick={()=>openAssignment(task)}>Sửa công việc</button>
     <button type="button" disabled={busy} onClick={()=>{if(window.confirm('Xóa công việc “'+task.title+'”?'))void save(taskPath,undefined,()=>setSelected(''),'DELETE','Đã xóa công việc')}}>Xóa công việc</button>
    </div>}
    {task.canStatus&&<label>Trạng thái<select disabled={busy} value={task.status} onChange={e=>void save(taskPath+'/status',{status:e.target.value})}>
     {states.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select></label>}
    {details?<><section><h3>Việc cần làm {details.progress===null?'':'· '+details.progress+'%'}</h3>
     {details.checklist.map(x=><label key={x.id} className={styles.check}><input type="checkbox" checked={x.done} disabled={busy||!task.canStatus&&!task.support} onChange={e=>void save(detailPath,{action:'TOGGLE',itemId:x.id,done:e.target.checked})}/>{x.title}</label>)}
     {task.manage&&<form className={styles.inline} onSubmit={e=>{e.preventDefault();void save(detailPath,{action:'ITEM',title:item},()=>setItem(''))}}>
      <input aria-label="Công việc con" placeholder="Công việc con" required maxLength={200} value={item} onChange={e=>setItem(e.target.value)}/><button disabled={busy}>Thêm mục</button>
     </form>}
    </section><section><h3>Phối hợp liên phòng ban</h3>
     {details.collaborators.length===0&&<p>Chưa có người phối hợp.</p>}
     {details.collaborators.map(({membership:m})=><div className={styles.collaborator} key={m.id}>
      <span>{m.employeeName}{m.departmentId?' · '+departmentName(m.departmentId):''}</span>
      {task.manage&&<button type="button" disabled={busy} onClick={()=>void save(detailPath,{action:'REMOVE_COLLABORATOR',membershipId:m.id})}>Gỡ</button>}
     </div>)}
     {task.canHelp&&<button type="button" className="module-primary" disabled={busy} onClick={()=>{
      const mine=board?.memberships.find(m=>m.departmentId===departmentId&&m.id!==task.assigneeId)??board?.memberships.find(m=>m.id!==task.assigneeId);
      if(mine)void save(detailPath,{action:'JOIN',membershipId:mine.id},undefined,'POST','Đã tham gia hỗ trợ');
     }}>Tham gia hỗ trợ</button>}
     {task.manage&&<form className={styles.inline} onSubmit={e=>{e.preventDefault();void save(detailPath,{action:'COLLABORATOR',membershipId:supporter},()=>setSupporter(''))}}>
      <select aria-label="Người phối hợp" required value={supporter} onChange={e=>setSupporter(e.target.value)}>
       <option value="">Chọn người phối hợp</option>{board?.people.filter(m=>m.id!==task.assigneeId&&!details.collaborators.some(c=>c.membership.id===m.id)).map(m=><option key={m.id} value={m.id}>{m.employeeName} · {departmentName(m.departmentId??'')}</option>)}
      </select><button disabled={busy}>Thêm người</button>
     </form>}
    </section><section><h3>Bình luận</h3>
     {details.comments.map(c=><div className={styles.comment} key={c.id}><small>{c.authorName??'Nhân viên'} · {date(c.createdAt)}</small><p>{c.body}</p></div>)}
     <form className={styles.form} onSubmit={e=>{e.preventDefault();void save(detailPath,{action:'COMMENT',body:comment},()=>setComment(''))}}>
      <textarea aria-label="Bình luận" required rows={2} maxLength={5000} value={comment} onChange={e=>setComment(e.target.value)}/><button disabled={busy}>Gửi bình luận</button>
     </form>
    </section></>:!error&&<p>Đang tải chi tiết…</p>}
   </div>
  </CatalogDialog>}
 </section>;
}
