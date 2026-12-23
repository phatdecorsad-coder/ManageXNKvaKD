'use client';

import {useEffect,useState} from 'react';
import {request} from './api-client';
import {reportMoney} from './office-export';

type Attendance={records:number;minutes:number;pending:number};
type Payroll={minutes:number;net:string;paid:string};
type Identity={department:string;employeeName:string;employeeCode:string};
type Summary={people:{id:string;email:string}[]} & (
 {rows:(Identity&Attendance)[];totals:Attendance} |
 {rows:(Identity&Payroll&{finalized:boolean;blocked:number})[];totals:Payroll}
);
const duration=(minutes:number)=>Math.floor(minutes/60)+' giờ '+minutes%60+' phút';

export default function OfficePersonSummary({token,kind,canSelect}:{token:string;kind:'attendance'|'payroll';canSelect:boolean}){
 const [open,setOpen]=useState(false),[month,setMonth]=useState(()=>new Date(Date.now()+25200000).toISOString().slice(0,7));
 const [person,setPerson]=useState(''),[data,setData]=useState<Summary|null>(null),[error,setError]=useState(''),[revision,refresh]=useState(0);
 useEffect(()=>{
  if(!open||!month)return;
  let live=true;
  setData(null);setError('');
  const query=new URLSearchParams({month,...(person?{personId:person}:{})});
  request<Summary>('office/'+kind+'/person-summary?'+query,token,undefined,'GET',true).then(value=>{if(live)setData(value)})
   .catch(e=>{if(live)setError(e instanceof Error?e.message:'Không tải được tổng hợp cá nhân')});
  return()=>{live=false};
 },[open,month,person,kind,token,revision]);
 const [people,setPeople]=useState<Summary['people']>([]);
 useEffect(()=>{if(data)setPeople(data.people)},[data]);
 const attendance=kind==='attendance';
 return <details className="panel" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{attendance?'Chấm công':'Tiền lương'} theo người · Tất cả phòng ban</summary>
  {open&&<>
   <label>Tháng tổng hợp<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
   {canSelect&&<label>Tài khoản nhân viên<select value={person} onChange={e=>setPerson(e.target.value)}>
    <option value="">Tài khoản của tôi</option>{people.map(p=><option key={p.id} value={p.id}>{p.email}</option>)}
   </select></label>}
   <button type="button" onClick={()=>refresh(v=>v+1)}>Làm mới tổng hợp</button>
   {error&&<p role="alert">{error}</p>}
   {!data&&!error&&month&&<p>Đang tải tổng hợp…</p>}
   {data&&data.rows.length===0&&<p>Chưa có dữ liệu cho tài khoản trong tháng này.</p>}
   {data&&data.rows.length>0&&<>
    <p><b>Tổng công</b> {duration(data.totals.minutes)}
     {'records' in data.totals?<> · {data.totals.records} bản ghi · {data.totals.pending} công chờ xử lý</>:
      <> · Thực hưởng {reportMoney(data.totals.net)} · Đã chi / ứng {reportMoney(data.totals.paid)}</>}
    </p>
    <p>{attendance?'Tổng công đã duyệt của các ca bắt đầu trong tháng.':'Tổng gồm các phần lương đã chốt và tạm tính theo từng phòng ban.'}</p>
    <div className="table-scroll"><table><thead><tr>
     {['Phòng ban','Mã NV','Họ tên','Phút công',...(attendance?['Bản ghi','Chờ xử lý']:['Thực hưởng','Đã chi / ứng','Trạng thái'])].map(label=><th scope="col" key={label}>{label}</th>)}
    </tr></thead><tbody>{data.rows.map((row,index)=><tr key={index}>
     <td>{row.department}</td><td>{row.employeeCode}</td><td>{row.employeeName}</td><td>{row.minutes}</td>
     {'records' in row?<><td>{row.records}</td><td>{row.pending}</td></>:<><td>{reportMoney(row.net)}</td><td>{reportMoney(row.paid)}</td>
      <td>{row.finalized?'Đã chốt':row.blocked?'Tạm tính · '+row.blocked+' công cần xử lý':'Tạm tính'}</td></>}
    </tr>)}</tbody></table></div>
   </>}
  </>}
 </details>;
}
