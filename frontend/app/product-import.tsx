'use client';
import {useState} from 'react';
import {request} from './api-client';
const fields=['sku','name','category','hsCode','origin','unit','minimumStock'];
const aliases:Record<string,string>={'sku':'sku','mã sku':'sku','mã hàng':'sku','name':'name','tên hàng':'name','tên hàng hóa':'name','category':'category','nhóm':'category','nhóm hàng':'category','hscode':'hsCode','hs':'hsCode','mã hs':'hsCode','origin':'origin','xuất xứ':'origin','unit':'unit','đvt':'unit','đơn vị tính':'unit','minimumstock':'minimumStock','tồn tối thiểu':'minimumStock'};
function parse(text:string){
 text=text.replace(/^\uFEFF/,'');
 const first=text.split(/\r?\n/)[0];const sep=first.includes('\t')?'\t':first.includes(';')&&!first.includes(',')?';':',';
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted;}else if(!quoted&&c===sep){row.push(cell);cell=''}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}else cell+=c;}
 if(quoted)throw new Error('CSV có dấu ngoặc kép chưa đóng');if(cell||row.length){row.push(cell);rows.push(row)}
 return validate(rows);
}
function validate(rows:string[][]){
 const header=(rows.shift()??[]).map(v=>aliases[v.trim().toLowerCase()]??'');
 if(!header.includes('sku')||!header.includes('name'))throw new Error('Thiếu cột SKU hoặc Tên hàng');
 const data=rows.filter(r=>r.some(v=>v.trim())).map((r,i)=>{if(r.length!==header.length)throw new Error('Sai số cột ở dòng '+(i+2));const obj:Record<string,string>={};header.forEach((k,j)=>{if(k)obj[k]=r[j].trim()});if(!obj.sku||!obj.name)throw new Error('Thiếu SKU hoặc tên ở dòng '+(i+2));return obj});
 const seen=new Set<string>();for(const r of data){const key=r.sku.toLowerCase();if(seen.has(key))throw new Error('SKU trùng trong file: '+r.sku);seen.add(key);if(r.minimumStock&&!/^\d+(\.\d{1,4})?$/.test(r.minimumStock))throw new Error('Tồn tối thiểu không hợp lệ: '+r.sku);}
 if(!data.length||data.length>10000)throw new Error('Chọn file từ 1 đến 10.000 sản phẩm');return data;
}
export default function ProductImport({token,onDone}:{token:string;onDone:()=>void}){
 const [rows,setRows]=useState<Record<string,string>[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[skipped,setSkipped]=useState<string[]>([]);
 async function load(file?:File){setRows([]);setMessage('');setSkipped([]);if(!file)return;try{if(file.size>5000000)throw new Error('File tối đa 5 MB');if(/\.xlsx$/i.test(file.name)){const {Workbook}=await import('exceljs');const wb=new Workbook();await wb.xlsx.load(await file.arrayBuffer());const sheet=wb.worksheets[0];if(!sheet||sheet.rowCount>10003||sheet.columnCount>100)throw new Error('Bảng Excel vượt giới hạn hoặc trống');const grid:string[][]=[];for(let i=1;i<=sheet.rowCount;i++){const row=sheet.getRow(i);grid.push(Array.from({length:sheet.columnCount},(_,j)=>{const cell=row.getCell(j+1);if(cell.type===6)throw new Error('Không hỗ trợ ô công thức; hãy dán giá trị trước khi nhập');return cell.text;}));}const start=grid.slice(0,3).findIndex(row=>row.some(v=>aliases[v.trim().toLowerCase()]==='sku')&&row.some(v=>aliases[v.trim().toLowerCase()]==='name'));if(start<0)throw new Error('Không tìm thấy tiêu đề SKU và Tên hàng trong 3 dòng đầu');setRows(validate(grid.slice(start)));}else setRows(parse(await file.text()))}catch(e){setMessage(e instanceof Error?e.message:'Không đọc được file')}}
 async function submit(){if(busy||!rows.length||!window.confirm('Nhập '+rows.length+' sản phẩm? SKU đã tồn tại sẽ bỏ qua.'))return;setBusy(true);let created=0,done=0;const duplicates:string[]=[];try{for(let i=0;i<rows.length;i+=100){const batch=rows.slice(i,i+100);const result=await request<{created:number;skipped:string[]}>('products/import',token,batch);created+=result.created;duplicates.push(...result.skipped);done+=batch.length;setMessage('Đã xử lý '+done+'/'+rows.length+'; thêm '+created)}setRows([])}catch(e){setMessage('Dừng sau '+done+' dòng đã xác nhận; thêm '+created+'. '+(e instanceof Error?e.message:'Lỗi import')+'. Có thể chọn lại file để thử lại; SKU đã tồn tại sẽ được bỏ qua.')}finally{setSkipped(duplicates);setBusy(false);onDone()}}
 return <details><summary>Import hàng hóa Excel / CSV</summary><p>Chọn Excel (.xlsx, sheet đầu tiên) hoặc CSV UTF-8. Excel hỗ trợ tiêu đề trong 3 dòng đầu. Cột bắt buộc: SKU, Tên hàng. Không ghi đè SKU hiện có.</p><input type="file" accept=".xlsx,.csv,.tsv,text/csv" disabled={busy} onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/>{rows.length>0&&<><p>{rows.length} dòng; xem trước tối đa 10 dòng.</p><div className="table-scroll"><table><thead><tr>{fields.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.slice(0,10).map((r,i)=><tr key={i}>{fields.map(k=><td key={k}>{r[k]??''}</td>)}</tr>)}</tbody></table></div><button disabled={busy} onClick={()=>void submit()}>{busy?'Đang import…':'Xác nhận import '+rows.length+' sản phẩm'}</button></>}{message&&<p role="status">{message}</p>}{skipped.length>0&&<p>SKU bỏ qua ({skipped.length}): {skipped.join(', ')}</p>}</details>
}
