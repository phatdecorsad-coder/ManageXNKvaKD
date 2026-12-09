'use client';

import {useState} from 'react';
import {request} from './api-client';
import {officeExport,reportMoney,type OfficeFormat,type OfficeReport} from './office-export';

type Attendance={actualIn:string|null;actualOut:string|null;breakMinutes:number|null;paidMinutes:number|null;status:string;membership:{employeeCode:string;employeeName:string;department:{name:string}}};
type Salary={month:string;department:string;employeeCode:string;employeeName:string;minutes:number;basePay:string;additions:string;deductions:string;net:string;paid:string;finalized:boolean;blocked:number};
const labels:Record<string,string>={NO_ATTENDANCE:'Chưa chấm công',OPEN:'Đang làm',OPEN_PENDING:'Đang làm, cần duyệt',PENDING:'Chờ duyệt',APPROVED:'Đã duyệt',REJECTED:'Từ chối'};
const date=(value:string|null)=>value?new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';

export default function OfficeCompanyExports({token,attendance,payroll}:{token:string;attendance:boolean;payroll:boolean}){
 const today=new Date(Date.now()+25200000).toISOString();
 const [month,setMonth]=useState(today.slice(0,7)),[year,setYear]=useState(today.slice(0,4));
 const [preview,setPreview]=useState<{period:string;columns:string[];rows:(string|number)[][]}|null>(null);
 const [page,setPage]=useState(1);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function download(kind:'attendance'|'payroll',period:string,format?:OfficeFormat){
  if(busy)return;
  setBusy(true);setError('');
  try{
   if(kind==='attendance'){
    const rows=await request<Attendance[]>('office/exports/attendance?month='+encodeURIComponent(period),token,undefined,'GET',true);
    if(!rows.length)throw new Error('Tháng này chưa có dữ liệu chấm công.');
    const report:OfficeReport={filename:'Cham-cong-toan-cong-ty-'+period,title:'BẢNG CHẤM CÔNG TOÀN CÔNG TY',
     details:['Tháng '+period,'Tất cả phòng ban · Giờ Việt Nam (UTC+7)'],landscape:true,
     columns:['Phòng ban','Mã NV','Họ và tên','Giờ vào','Giờ ra','Nghỉ (phút)','Phút công','Trạng thái'],
     rows:rows.map(r=>[r.membership.department.name,r.membership.employeeCode,r.membership.employeeName,date(r.actualIn),date(r.actualOut),
      r.breakMinutes??'—',r.status==='APPROVED'?(r.paidMinutes??'—'):'—',labels[r.status]??r.status]),
     signatures:['Người lập bảng','Người duyệt']};
    if(format)await officeExport(token,report,format);
    else{setPreview({period,columns:report.columns,rows:report.rows});setPage(1)}
   }else{
    const rows=await request<Salary[]>('office/exports/payroll?period='+encodeURIComponent(period),token,undefined,'GET',true);
    if(!rows.length)throw new Error('Kỳ này chưa có dữ liệu lương để xuất.');
    const report:OfficeReport={filename:'Bang-luong-toan-cong-ty-'+period,title:'BẢNG LƯƠNG TOÀN CÔNG TY',
     details:[(period.length===4?'Năm ':'Tháng ')+period,'Tất cả phòng ban · Đơn vị tiền VNĐ'],landscape:true,
     columns:['Kỳ','Phòng ban','Mã NV','Họ và tên','Phút công','Lương theo công','Phụ cấp','Khấu trừ','Thực hưởng','Đã chi / ứng','Trạng thái'],
     rows:rows.map(r=>[r.month,r.department,r.employeeCode,r.employeeName,r.minutes,...[r.basePay,r.additions,r.deductions,r.net].map(reportMoney),
      r.finalized?reportMoney(r.paid):'—',r.finalized?'Đã chốt':r.blocked?'Tạm tính · '+r.blocked+' công cần xử lý':'Tạm tính']),
     notes:[period.length===4?'Bảng năm gồm các kỳ đã chốt.':'Các kỳ chưa chốt được đánh dấu tạm tính.'],
     signatures:['Người lập bảng','Người duyệt']};
    if(format)await officeExport(token,report,format);
    else{setPreview({period,columns:report.columns,rows:report.rows});setPage(1)}
   }
  }catch(e){setError(e instanceof Error?e.message:'Không xuất được tệp')}
  finally{setBusy(false)}
 }
 return <section className="panel">
  <h3>Xuất toàn công ty</h3>
  {error&&<p role="alert">{error}</p>}
  <label>Tháng báo cáo<input type="month" disabled={busy} value={month} onChange={e=>{setMonth(e.target.value);setPreview(null)}}/></label>
  <button disabled={busy||!month} onClick={()=>void download(attendance?'attendance':'payroll',month)}>Xem tất cả</button>
  {attendance&&(['xlsx','docx','pdf'] as const).map(format=><button key={format} disabled={busy||!month} onClick={()=>void download('attendance',month,format)}>Chấm công tháng {format.toUpperCase()}</button>)}
  {payroll&&<>
   {(['xlsx','pdf'] as const).map(format=><button key={format} disabled={busy||!month} onClick={()=>void download('payroll',month,format)}>Lương tháng {format.toUpperCase()}</button>)}
   <label>Năm báo cáo<input type="number" min="2000" max="2099" disabled={busy} value={year} onChange={e=>{setYear(e.target.value);setPreview(null)}}/></label>
   <button disabled={busy||!/^20\d{2}$/.test(year)} onClick={()=>void download('payroll',year)}>Xem tất cả theo năm</button>
   {(['xlsx','pdf'] as const).map(format=><button key={format} disabled={busy||!/^20\d{2}$/.test(year)} onClick={()=>void download('payroll',year,format)}>Lương năm {format.toUpperCase()}</button>)}
  </>}
  {preview&&<section aria-label="Dữ liệu toàn công ty">
   <h4>{attendance?'Chấm công':'Tiền lương'} toàn công ty · {preview.period}</h4>
   <p>{preview.rows.length} dòng</p>
   <div className="table-scroll" tabIndex={0}><table><thead><tr>{preview.columns.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{preview.rows.slice((page-1)*50,page*50).map((row,index)=><tr key={index}>{row.map((value,column)=><td key={column}>{value}</td>)}</tr>)}</tbody></table></div>
   <button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trang trước</button> {page} <button disabled={page*50>=preview.rows.length} onClick={()=>setPage(p=>p+1)}>Trang sau</button>
   <button onClick={()=>setPreview(null)}>Đóng bảng toàn công ty</button>
  </section>}
 </section>;
}
