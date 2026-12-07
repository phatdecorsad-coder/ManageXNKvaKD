'use client';
import {useState} from 'react';
import {request} from './api-client';
import {excel} from './export-data';
type Report={rows:{reference:string;date:string;payment:string;cash:string|null;cashReference:string|null;status:string}[];unmatched:{reference:string;date:string;amount:string;status:string}[]};
const labels:Record<string,string>={MATCHED:'Khớp',UNLINKED:'Chưa liên kết – cần đối chiếu thủ công',AMOUNT_MISMATCH:'Sai số tiền',DATE_MISMATCH:'Khác kỳ',ORPHAN:'Thiếu giao dịch lương'};
export default function PayrollReconciliation({token,month}:{token:string;month:string}){
 const [data,D]=useState<Report|null>(null),[busy,B]=useState(false),[error,E]=useState('');
 async function load(){B(true);E('');D(null);try{D(await request<Report>('reports/payroll-reconciliation?month='+encodeURIComponent(month),token))}catch(e){E(e instanceof Error?e.message:'Lỗi đối chiếu')}finally{B(false)}}
 const rows=[...(data?.rows??[]).map(r=>[r.reference,r.date,r.payment,r.cash??'',r.cashReference??'',labels[r.status]??r.status]),...(data?.unmatched??[]).map(r=>['',r.date,'',r.amount,r.reference,labels[r.status]??r.status])];
 const headers=['Mã thanh toán','Ngày','Tiền lương','Sổ quỹ (có dấu)','Mã bút toán','Trạng thái'];
 return <section className="panel"><h3>Đối chiếu thanh toán lương – sổ quỹ</h3><p>Chỉ kiểm tra liên kết nội bộ, không xác nhận giao dịch ngân hàng. Giao dịch chưa liên kết có thể đã được hạch toán riêng.</p><button disabled={busy} onClick={()=>void load()}>{busy?'Đang đối chiếu…':'Chạy đối chiếu '+month}</button>{error&&<p role="alert">{error}</p>}{data&&<><p>Khớp: {data.rows.filter(r=>r.status==='MATCHED').length} / {data.rows.length}. Bút toán cần kiểm tra thêm: {data.unmatched.length}.</p><button onClick={()=>void excel('Doi-chieu-luong-'+month,[headers,...rows]).catch(e=>E(String(e)))}>Xuất Excel</button><div className="table-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>{!rows.length&&<p>Không có giao dịch trong kỳ.</p>}</>}</section>
}
