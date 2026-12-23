'use client';

import {useEffect,useState} from 'react';
import {request} from './api-client';
import styles from './office-employee-directory.module.css';

export type DirectoryMember={id:string;userId:string;employeeCode:string;employeeName:string;manager:boolean;approved:boolean;hourlyRate:string;user:{email:string;active:boolean}};
export type DirectoryDepartment={id:string;code:string;name:string;active:boolean};
type Directory={departments:(DirectoryDepartment&{members:DirectoryMember[]})[];profiles:Record<string,{avatar?:string;bio?:string}>};
const normalize=(text:string)=>text.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').trim();

export default function OfficeEmployeeDirectory({token,revision,onCreateDepartment,onEditDepartment,onEditMember,onProfile}:{
 token:string;revision:number;onCreateDepartment:()=>void;onEditDepartment:(department:DirectoryDepartment)=>void;
 onEditMember:(departmentId:string,member?:DirectoryMember)=>void;onProfile:(departmentId:string,memberId:string)=>void;
}){
 const [data,setData]=useState<Directory|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0);
 const [department,setDepartment]=useState(''),[search,setSearch]=useState('');
 useEffect(()=>{
  let live=true;
  setLoading(true);setError('');
  request<Directory>('office/employee-directory',token).then(value=>{if(live)setData(value)})
   .catch(e=>{if(live)setError(e instanceof Error?e.message:'Không tải được danh sách nhân viên')})
   .finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[token,revision,refresh]);
 const query=normalize(search);
 const departments=(data?.departments??[]).filter(d=>!department||d.id===department).map(d=>({
  ...d,visible:d.members.filter(m=>!query||normalize([d.name,d.code,m.employeeName,m.employeeCode,m.user.email,data?.profiles[m.userId]?.bio??''].join(' ')).includes(query)),
 })).filter(d=>!query||d.visible.length>0||normalize(d.name+' '+d.code).includes(query));
 return <section className={styles.directory}>
  <div className={styles.heading}>
   <h2>Danh sách nhân viên</h2>
   <div className={styles.actions}>
    <button type="button" disabled={loading} onClick={()=>setRefresh(v=>v+1)}>Làm mới</button>
    <button type="button" className="module-primary" onClick={onCreateDepartment}>+ Phòng ban</button>
   </div>
  </div>
  {error&&<p role="alert">{error}</p>}
  <div className={styles.filters}>
   <label>Phòng ban<select value={department} onChange={e=>setDepartment(e.target.value)}>
    <option value="">Tất cả phòng ban</option>{data?.departments.map(d=><option key={d.id} value={d.id}>{d.code} – {d.name}{d.active?'':' (Ngừng hoạt động)'}</option>)}
   </select></label>
   <label>Tìm nhân viên<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Mã, tên, email hoặc giới thiệu"/></label>
  </div>
  {loading&&!data&&<p role="status">Đang tải phòng ban và nhân viên…</p>}
  {data&&!departments.length&&<p>{query?'Không tìm thấy nhân viên phù hợp.':'Chưa có phòng ban.'}</p>}
  {departments.map(d=><section key={d.id} className={styles.department} aria-labelledby={'dept-'+d.id}>
   <div className={styles.heading}>
    <div><h3 id={'dept-'+d.id}>{d.name}</h3><p>{d.code} · {d.visible.length} thành viên{d.active?'':' · Ngừng hoạt động'}</p></div>
    <div className={styles.actions}>
     <button type="button" onClick={()=>onEditDepartment(d)}>Sửa phòng ban</button>
     <button type="button" onClick={()=>onEditMember(d.id)}>+ Thành viên</button>
    </div>
   </div>
   {d.visible.length===0?<p>{query?'Không có nhân viên khớp tìm kiếm.':'Chưa có thành viên.'}</p>:<ul className={styles.cards}>
    {d.visible.map(m=>{
     const profile=data?.profiles[m.userId],initials=m.employeeName.trim().split(/\s+/).slice(-2).map(word=>word[0]).join('').toLocaleUpperCase('vi');
     return <li key={m.id} className={styles.card}>
      <div className={styles.identity}>
       {profile?.avatar?<img src={profile.avatar} width={52} height={52} loading="lazy" decoding="async" alt={'Ảnh đại diện của '+m.employeeName}/>:
        <span className={styles.initials} aria-hidden="true">{initials}</span>}
       <div>
        <button type="button" className={styles.profile} onClick={()=>onProfile(d.id,m.id)}>{m.employeeName}</button>
        <p>{m.employeeCode} · {m.manager?'Quản lý':'Nhân viên'}</p>
       </div>
      </div>
      <p className={styles.bio}>{profile?.bio?.trim()||'Chưa cập nhật giới thiệu.'}</p>
      <p className={styles.meta}>{m.user.email}</p>
      <div className={styles.cardFooter}>
       <small>{m.approved?'Đã duyệt':'Chờ duyệt'}{m.user.active?'':' · Tài khoản đã khóa'} · {Number(m.hourlyRate).toLocaleString('vi-VN')} đ/giờ</small>
       <button type="button" aria-label={'Sửa thành viên '+m.employeeName} onClick={()=>onEditMember(d.id,m)}>Sửa</button>
      </div>
     </li>;
    })}
   </ul>}
  </section>)}
 </section>;
}
