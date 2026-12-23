'use client';

export type Department={id:string;name:string;active:boolean};
export type DepartmentAssignment={departmentId:string;employeeCode:string;employeeName:string;hourlyRate:string;manager:boolean;approved:boolean};
export const emptyAssignment={departmentId:'',employeeCode:'',employeeName:'',hourlyRate:'0',manager:false,approved:true};

export function AssignmentFields({value,onChange}:{value:DepartmentAssignment;onChange:(value:DepartmentAssignment)=>void}){
 return <>
  <label>Mã nhân viên<input required maxLength={40} value={value.employeeCode} onChange={e=>onChange({...value,employeeCode:e.target.value})}/></label>
  <label>Họ tên<input required maxLength={120} value={value.employeeName} onChange={e=>onChange({...value,employeeName:e.target.value})}/></label>
  <label>Đơn giá giờ (VNĐ)<input type="number" min="0" step="0.01" required value={value.hourlyRate} onChange={e=>onChange({...value,hourlyRate:e.target.value})}/></label>
  <label>Vai trò tại phòng ban<select value={value.manager?'manager':'employee'} onChange={e=>onChange({...value,manager:e.target.value==='manager'})}>
   <option value="employee">Nhân viên</option><option value="manager">Quản lý</option>
  </select></label>
  <label><input type="checkbox" checked={value.approved} onChange={e=>onChange({...value,approved:e.target.checked})}/> Phê duyệt thành viên</label>
 </>;
}

export function DepartmentAssignments({departments,rows,onChange,defaults}:{departments:Department[];rows:DepartmentAssignment[];onChange:(rows:DepartmentAssignment[])=>void;defaults?:DepartmentAssignment}){
 const identity=rows[0]??defaults;
 const available=departments.filter(d=>d.active&&!rows.some(row=>row.departmentId===d.id));
 return <fieldset><legend>Phòng ban của tài khoản</legend>
  {rows.map((row,index)=><fieldset key={index}>
   <legend>Phòng ban {index+1}</legend>
   <label>Chọn phòng ban<select required value={row.departmentId} onChange={e=>onChange(rows.map((r,i)=>i===index?{...r,departmentId:e.target.value}:r))}>
    <option value="">Chọn phòng ban</option>
    {departments.filter(d=>d.active&&(d.id===row.departmentId||available.some(a=>a.id===d.id))).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
   </select></label>
   <AssignmentFields value={row} onChange={value=>onChange(rows.map((r,i)=>i===index?value:r))}/>
   <button type="button" onClick={()=>onChange(rows.filter((_,i)=>i!==index))}>Bỏ phòng ban này</button>
  </fieldset>)}
  <button type="button" disabled={!available.length||rows.some(row=>!row.departmentId)} onClick={()=>onChange([...rows,{
   ...emptyAssignment,employeeCode:identity?.employeeCode??'',employeeName:identity?.employeeName??'',hourlyRate:String(identity?.hourlyRate??'0'),
  }])}>+ Thêm phòng ban</button>
 </fieldset>;
}
