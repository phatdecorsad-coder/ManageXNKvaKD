'use client';
import {useState} from 'react';
import FormLauncher from './form-launcher';
import {excel} from './export-data';
import {request} from './api-client';

const columns=['Mã nhân viên','Giờ vào','Giờ ra','Phút nghỉ','Lý do'];
type Row={employeeCode:string;actualIn:string;actualOut:string;breakMinutes:number;reason:string};

export default function AttendanceImport({token,departmentId,onSaved}:{token:string;departmentId:string;onSaved:()=>void}){
 const [rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 async function read(file:File){
  setBusy(true);setRows([]);setError('');setNotice('');
  try{
   if(!/\.xlsx$/i.test(file.name)||file.size>2_000_000)throw new Error('Chọn file XLSX tối đa 2 MB.');
   const {Workbook,ValueType}=await import('exceljs');
   const workbook=new Workbook();
   await workbook.xlsx.load(await file.arrayBuffer());
   const sheet=workbook.worksheets[0];
   if(!sheet||sheet.rowCount>101||sheet.columnCount>20||columns.some((column,i)=>sheet.getRow(1).getCell(i+1).text.trim()!==column))
    throw new Error('Dùng mẫu đã tải, tối đa 100 dòng dữ liệu.');
   const result:Row[]=[];
   for(let i=2;i<=sheet.rowCount;i++){
    const cells=columns.map((_,j)=>sheet.getRow(i).getCell(j+1));
    if(cells.some(cell=>cell.type===ValueType.Formula))throw new Error('Dòng '+i+' có công thức.');
    const [employeeCode,actualIn,actualOut,minutes,reason]=cells.map(cell=>cell.text.trim());
    if(!employeeCode&&!actualIn&&!actualOut&&!minutes&&!reason)continue;
    if(!employeeCode||!actualIn||!actualOut||!/^\d+$/.test(minutes)||!reason)throw new Error('Dữ liệu chưa hợp lệ tại dòng '+i+'.');
    result.push({employeeCode,actualIn,actualOut,breakMinutes:Number(minutes),reason});
   }
   if(!result.length)throw new Error('Tệp chưa có bản ghi chấm công.');
   setRows(result);
  }catch(error){setError(error instanceof Error?error.message:'Không đọc được file.')}
  finally{setBusy(false);}
 }
 async function submit(){
  setBusy(true);setError('');setNotice('');
  try{
   const result=await request<{imported:number}>('office/departments/'+encodeURIComponent(departmentId)+'/attendance/import',token,{rows},'POST',true);
   setNotice('Đã nhập '+result.imported+' bản ghi chờ duyệt.');setRows([]);onSaved();
  }catch(error){setError(error instanceof Error?error.message:'Không thể nhập chấm công.')}
  finally{setBusy(false);}
 }
 return <FormLauncher label="Nhập chấm công hàng loạt" busy={busy} wide>
  <p>Tối đa 100 dòng cho phòng ban đang chọn. Nhập giờ Việt Nam theo mẫu 2026-12-01 08:00 và định dạng văn bản cho mã nhân viên, giờ vào và giờ ra. Bản ghi hợp lệ sẽ vào danh sách chờ duyệt.</p>
  <button type="button" onClick={()=>void excel('Mau-cham-cong-hang-loat',[columns]).catch(error=>setError(String(error)))}>Tải mẫu chấm công XLSX</button>
  <label>File chấm công XLSX<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void read(file);}}/></label>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!!rows.length&&<><p>{rows.length} bản ghi. Xem trước tối đa 10 dòng.</p>
   <div className="table-scroll"><table><thead><tr>{columns.map(column=><th key={column}>{column}</th>)}</tr></thead>
   <tbody>{rows.slice(0,10).map((row,i)=><tr key={i}><td>{row.employeeCode}</td><td>{row.actualIn}</td><td>{row.actualOut}</td><td>{row.breakMinutes}</td><td>{row.reason}</td></tr>)}</tbody></table></div>
   <button type="button" disabled={busy} onClick={()=>void submit()}>Xác nhận nhập chấm công</button>
  </>}
 </FormLauncher>;
}
