'use client';
import FormLauncher from './form-launcher';
import {useEffect,useState,useRef} from 'react';
import QRCode from 'qrcode';
import {vietqr} from './vietqr';
import OfficeBatchPay from './office-batch-pay';
import {request} from './api-client';
import {officeExport,reportMoney,type OfficeFormat,type OfficeReport} from './office-export';
type CrossMonth={confirmationStatus?:'CONFIRMED'|'STALE'|'UNCONFIRMED';reason?:string;confirmedAt?:string;attendanceId:string;allocation:{month:string;minutes:number}[];storedMinutes:number};
type Row={crossMonthPreview?:CrossMonth[];membershipId:string;employeeCode:string;employeeName:string;minutes:number;net:string;basePay?:string;gross?:string;commission?:string;additions:string;deductions:string;blocked?:number;valid?:boolean;finalized?:boolean};
type Payment={id:string;reference:string;kind:string;amount:string;date:string;note:string;reversalOf?:string};
type SalaryAmounts={minutes:number;basePay:string;additions:string;deductions:string;net:string;advance:string;paid:string;remaining:string};
type Balance=SalaryAmounts & {payslipId:string;membershipId:string;month:string;employeeCode:string;employeeName:string;payments:Payment[]};
type Annual={rows:Omit<Balance,'payments'>[];totals:SalaryAmounts};
type PayrollFormat=Extract<OfficeFormat,'pdf'|'xlsx'>;
const formats=['xlsx','pdf'] as const;
const hours=(minutes:number)=>Math.round(minutes/60*100)/100;

const money=(v:string|number)=>Number(v).toLocaleString('vi-VN');
export default function OfficePayroll({token,departmentId,departmentName,admin}:{token:string;departmentId:string;departmentName:string;admin:boolean}){
 const [month,M]=useState(new Date(Date.now()+25200000).toISOString().slice(0,7)),[rows,R]=useState<Row[]>([]),[balances,B]=useState<Balance[]>([]),[error,E]=useState(''),[notice,N]=useState(''),[loading,L]=useState(true),[busy,U]=useState(false),[rev,V]=useState(0),[policy,P]=useState({membershipId:'',commission:'0',additions:'0',deductions:'0'}),[pay,Q]=useState({payslipId:'',kind:'PAYMENT',amount:'',note:''});
 const lock=useRef(false),reference=useRef('');
 const [accounts,CA]=useState<{id:string;name:string;code:string;balance:string}[]>([]),[accountId,CI]=useState('');
 useEffect(()=>{if(!admin)return;let live=true;request<{id:string;name:string;code:string;balance:string}[]>('cash/accounts',token).then(v=>{if(live)CA(v)}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[admin,token,rev]);

 const [transfer,T]=useState<{bank:{bankName:string;bin:string;account:string;holder:string};remaining:string;content:string;verified:boolean}|null>(null);
 const [reverse,Z]=useState<{id:string;reference:string;note:string}|null>(null);
 const [qr,QR]=useState('');const [qrError,QE]=useState('');
 useEffect(()=>{T(null)},[pay.payslipId,rev]);
 useEffect(()=>{let live=true;QR('');QE('');if(transfer&&pay.amount){try{if(Number(pay.amount)>Number(transfer.remaining))throw new Error('Vượt số dư');const payload=vietqr(transfer.bank.bin,transfer.bank.account,pay.amount,transfer.content);QRCode.toDataURL(payload,{width:280,margin:4,errorCorrectionLevel:'M'}).then(v=>{if(live)QR(v)}).catch(()=>{if(live)QE('Không thể tạo QR')})}catch(e){QE(e instanceof Error?e.message:'QR không hợp lệ')}}return()=>{live=false}},[transfer,pay.amount]);

 async function loadTransfer(){try{E('');T(await request('office/payslips/'+encodeURIComponent(pay.payslipId)+'/transfer-details',token))}catch(e){E(e instanceof Error?e.message:'Không thể tải thông tin')}}
 const base='office/departments/'+encodeURIComponent(departmentId);
 useEffect(()=>{let live=true;L(true);E('');R([]);B([]);Promise.all([request<Row[]>(base+'/payroll?month='+encodeURIComponent(month),token),request<Balance[]>(base+'/salary-balances',token)]).then(([r,b])=>{if(live){R(r);B(b)}}).catch(e=>{if(live)E(e.message)}).finally(()=>{if(live)L(false)});return()=>{live=false}},[base,month,token,rev]);
 async function run(fn:()=>Promise<unknown>){if(lock.current)return;lock.current=true;U(true);E('');N('');try{await fn();N('Đã ghi nhận');V(v=>v+1)}catch(e){E(e instanceof Error?e.message:'Không thể xử lý')}finally{lock.current=false;U(false)}}
 const [exporting,setExporting]=useState(false),[year,setYear]=useState(month.slice(0,4)),[annualMember,setAnnualMember]=useState('');
 const membersInYear=[...new Map(balances.filter(row=>row.month.startsWith(year+'-')).map(row=>[row.membershipId,row])).values()];
 const annualSelection=membersInYear.find(row=>row.membershipId===annualMember)?.membershipId??
  (membersInYear.length===1?membersInYear[0].membershipId:'');
 async function download(format:PayrollFormat,report:()=>OfficeReport|Promise<OfficeReport>){
  if(exporting)return;
  setExporting(true);E('');
  try{await officeExport(token,await report(),format)}
  catch(e){E(e instanceof Error?e.message:'Không xuất được phiếu lương')}
  finally{setExporting(false)}
 }
 function monthlySlip(row:Row|Balance,period:string):OfficeReport{
  const paid='payslipId' in row?row:balances.find(b=>b.membershipId===row.membershipId&&b.month===period);
  const finalized='payslipId' in row||row.finalized===true;
  const title=finalized?'PHIẾU LƯƠNG THÁNG':'PHIẾU LƯƠNG TẠM TÍNH';
  const details=['Kỳ lương '+period,'Phòng ban '+departmentName,'Mã nhân viên '+row.employeeCode,'Họ và tên '+row.employeeName,
   finalized?'Trạng thái Đã chốt':'Trạng thái Tạm tính · Chưa chốt'];
  return {
   title,filename:(finalized?'Phieu-luong-':'Phieu-luong-tam-tinh-')+period+'-'+row.employeeCode,details,
   columns:['Chỉ tiêu','Số liệu'],
   rows:[
    ['Phút công',row.minutes],
    ['Giờ công (xấp xỉ)',hours(row.minutes)],
    ...((row.basePay??paid?.basePay)!==undefined?[['Lương theo công (VNĐ)',reportMoney((row.basePay??paid?.basePay)!)]] as [string,string|number][]:[]),
    ['Phụ cấp / Khoản cộng (VNĐ)',reportMoney(row.additions)],
    ['Khấu trừ (VNĐ)',reportMoney(row.deductions)],
    ...(paid?[
     ['Đã ứng (VNĐ)',reportMoney(paid.advance)],
     ['Đã trả (VNĐ)',reportMoney(paid.paid)],
     ['Còn phải trả (VNĐ)',reportMoney(paid.remaining)],
    ] as [string,string|number][]:[]),
    ['Thực hưởng (VNĐ)',reportMoney(row.net)],
   ],
   totalRow:true,signatures:['Người lập phiếu','Người nhận'],
   notes:finalized?[]:[
    'Phiếu tạm tính có thể thay đổi sau khi duyệt công, xác nhận công giao tháng và chốt kỳ.',
    ...('blocked' in row&&row.blocked?['Còn '+row.blocked+' bản ghi công cần xử lý.']:[]),
   ],
  };
 }
 async function annualSlip():Promise<OfficeReport>{
  const query=new URLSearchParams({year,membershipId:annualSelection});
  const annual=await request<Annual>(base+'/payroll/year?'+query,token,undefined,'GET',true);
  const employee=annual.rows[0];
  const amounts=(row:SalaryAmounts)=>[
   row.minutes,reportMoney(row.basePay),reportMoney(row.additions),reportMoney(row.deductions),
   reportMoney(row.net),reportMoney(row.advance),reportMoney(row.paid),reportMoney(row.remaining),
  ];
  return {
   title:'PHIẾU LƯƠNG NĂM '+year,filename:'Phieu-luong-nam-'+year+'-'+employee.employeeCode,
   details:['Phòng ban '+departmentName,'Mã nhân viên '+employee.employeeCode,'Họ và tên '+employee.employeeName],
   columns:['Kỳ lương','Phút công','Lương theo công','Phụ cấp','Khấu trừ','Thực hưởng','Đã ứng','Đã trả','Còn phải trả'],
   rows:[...annual.rows.map(row=>[row.month,...amounts(row)]),['Tổng cộng',...amounts(annual.totals)]],
   notes:['Đơn vị tiền VNĐ. Tổng hợp '+annual.rows.length+' kỳ đã chốt trong năm được chọn.'],
   landscape:true,totalRow:true,signatures:['Người lập phiếu','Người nhận'],
  };
 }
 const headers=['Mã','Nhân viên','Giờ công',...(admin?['Tổng lương','Hoa hồng']:[]),'Phụ cấp','Khấu trừ','Thực hưởng'];
 const data=[headers,...rows.map(r=>[r.employeeCode,r.employeeName,r.minutes/60,...(admin?[Number(r.gross??0),Number(r.commission??0)]:[]),Number(r.additions),Number(r.deductions),Number(r.net)])];
 function monthlySummary():OfficeReport{
  const finalized=rows.length>0&&rows.every(row=>row.finalized);
  return {
   title:finalized?'BẢNG LƯƠNG THÁNG':'BẢNG LƯƠNG TẠM TÍNH',
   filename:'Bang-luong-'+(finalized?'':'tam-tinh-')+month,
   details:['Kỳ lương '+month,'Phòng ban '+departmentName],
   columns:[...headers,'Trạng thái'],
   rows:rows.map(row=>[row.employeeCode,row.employeeName,hours(row.minutes),...(admin?[reportMoney(row.gross??'0'),reportMoney(row.commission??'0')]:[]),
    reportMoney(row.additions),reportMoney(row.deductions),reportMoney(row.net),row.finalized?'Đã chốt':row.valid?'Tạm tính':'Cần kiểm tra']),
   landscape:true,
   notes:['Đơn vị tiền VNĐ.',...(finalized?[]:['Bảng lương tạm tính có thể thay đổi trước khi chốt kỳ.'])],
  };
 }
 const selected=balances.find(b=>b.payslipId===pay.payslipId);
 return <section className="panel"><h2>Tiền lương và công nợ</h2><label>Kỳ lương<input type="month" value={month} onChange={e=>M(e.target.value)} disabled={busy}/></label><button disabled={busy||loading} onClick={()=>V(v=>v+1)}>Làm mới / thử lại</button>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{loading?<p>Đang tải…</p>:<><p>Tổng lương thực hưởng: <strong>{money(rows.reduce((a,r)=>a+Number(r.net),0))} đ</strong></p><p>Công nợ tất cả kỳ: <strong>{money(balances.reduce((a,r)=>a+Number(r.remaining),0))} đ</strong></p>{formats.map(format=><button key={format} disabled={exporting||!rows.length} onClick={()=>void download(format,monthlySummary)}>Xuất bảng lương {format.toUpperCase()}</button>)} {admin&&<button disabled={busy||!rows.length||rows.some(r=>r.finalized||!r.valid)} onClick={()=>{if(confirm('Chốt kỳ lương '+month+'?'))void run(()=>request(base+'/payroll/finalize',token,{month}))}}>Chốt kỳ lương</button>}<div className="table-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}<th>Trạng thái</th><th>Phiếu cá nhân</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.membershipId}>{data[i+1].map((v,j)=><td key={j}>{typeof v==='number'?money(v):v}</td>)}<td>{r.finalized?'Đã chốt':r.valid?'Hợp lệ':'Cần kiểm tra ('+(r.blocked??0)+')'}</td><td>{formats.map(format=><button key={format} disabled={exporting}
 onClick={()=>void download(format,()=>monthlySlip(r,month))}>{r.finalized?'Phiếu tháng':'Phiếu tạm tính'} {format.toUpperCase()}</button>)}</td></tr>)}</tbody></table></div>{!rows.length&&<p>Chưa có bảng lương.</p>}{admin&&rows.some(r=>r.crossMonthPreview?.length)&&<section><h3>Phân bổ công giao tháng — xem trước</h3>{rows.flatMap(r=>(r.crossMonthPreview??[]).map(a=><AllocationConfirm key={a.attendanceId+':'+month+':'+JSON.stringify(a)} item={a} employee={r.employeeName} disabled={busy} save={(allocation,reason)=>run(()=>request('office/attendance/'+encodeURIComponent(a.attendanceId)+'/allocation',token,{allocation,reason}))}/>))}<p>Phân bổ đề xuất dựa trên tỷ lệ thời lượng đã làm tròn. Chỉ kết quả xác nhận còn hợp lệ được tính vào lương; ca chưa xác nhận hoặc cần xác nhận lại sẽ chặn chốt kỳ.</p><div className="table-scroll"><table><thead><tr><th>Nhân viên</th><th>Mã chấm công</th><th>Kỳ</th><th>Phút dự kiến</th><th>Đối chiếu tổng</th></tr></thead><tbody>{rows.flatMap(r=>(r.crossMonthPreview??[]).flatMap(a=>a.allocation.map(p=><tr key={a.attendanceId+':'+p.month}><td>{r.employeeCode} – {r.employeeName}</td><td>{a.attendanceId}</td><td>{p.month}</td><td>{p.minutes}</td><td>{a.allocation.reduce((s,x)=>s+x.minutes,0)===a.storedMinutes?'Khớp':'Chênh lệch — cần kiểm tra'}</td></tr>)))}</tbody></table></div></section>}
 {admin&&<FormLauncher label="Chính sách lương tháng" busy={busy}><form onSubmit={e=>{e.preventDefault();void run(()=>request('office/payroll/policy',token,{...policy,month}))}}>{error&&<p role="alert">{error}</p>}<h3>Chính sách lương tháng</h3><label>Nhân viên<select required value={policy.membershipId} onChange={e=>P(v=>({...v,membershipId:e.target.value}))}><option value="">Chọn nhân viên</option>{rows.filter(r=>!r.finalized).map(r=><option key={r.membershipId} value={r.membershipId}>{r.employeeName}</option>)}</select></label>{(['commission','additions','deductions'] as const).map((k,i)=><label key={k}>{['Hoa hồng/giờ','Phụ cấp','Khấu trừ'][i]}<input required type="number" min="0" step="0.01" value={policy[k]} onChange={e=>P(v=>({...v,[k]:e.target.value}))}/></label>)}<button disabled={busy}>Lưu chính sách</button></form></FormLauncher>}
 <section>
  <h3>Phiếu lương năm</h3>
  <label>Năm lương<input type="number" min="2000" max="2099" step="1" value={year}
   disabled={exporting} onChange={e=>{setYear(e.target.value);setAnnualMember('')}}/></label>
  <label>Nhân viên trên phiếu lương năm<select value={annualSelection} disabled={exporting} onChange={e=>setAnnualMember(e.target.value)}>
   <option value="">Chọn nhân viên</option>
   {membersInYear.map(row=><option key={row.membershipId} value={row.membershipId}>{row.employeeCode} · {row.employeeName}</option>)}
  </select></label>
  {!membersInYear.length&&<p>Chưa có kỳ lương đã chốt trong năm đã chọn.</p>}
  {formats.map(format=><button key={format} disabled={exporting||!annualSelection||!/^20\d{2}$/.test(year)}
   onClick={()=>void download(format,annualSlip)}>Xuất phiếu lương năm {format.toUpperCase()}</button>)}
 </section>
 <h3>Công nợ theo kỳ gốc</h3><div className="table-scroll"><table><thead><tr>{['Kỳ','Nhân viên','Lương','Đã ứng','Đã trả','Còn nợ'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{balances.map(b=><tr key={b.payslipId}><td>{b.month}</td><td>{b.employeeName}</td>{[b.net,b.advance,b.paid,b.remaining].map((v,i)=><td key={i}>{money(v)}</td>)}</tr>)}</tbody></table></div>
  {admin&&<FormLauncher label="Ghi nhận thanh toán thực tế" busy={busy} wide><form onSubmit={e=>{e.preventDefault();if(!confirm('Xác nhận đã thực hiện giao dịch thực tế?'))return;if(!reference.current)reference.current=crypto.randomUUID();void run(async()=>{await request('office/salary-payments',token,{...pay,reference:reference.current,...(accountId?{accountId}:{})});reference.current='';Q(v=>({...v,amount:'',note:''}))})}}>{error&&<p role="alert">{error}</p>}<h3>Ghi nhận thanh toán thực tế</h3><label>Quỹ chi lương<select disabled={busy} value={accountId} onChange={e=>{reference.current='';CI(e.target.value)}}><option value="">Không liên kết sổ quỹ (đã hạch toán riêng)</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.code} – {a.name} – {money(a.balance)} đ</option>)}</select></label><p>Chỉ chọn quỹ nếu khoản chi chưa được ghi nhận ở sổ quỹ.</p><label>Phiếu lương<select required value={pay.payslipId} onChange={e=>{reference.current='';Q(v=>({...v,payslipId:e.target.value,amount:''}))}}><option value="">Chọn phiếu</option>{balances.map(b=><option key={b.payslipId} value={b.payslipId}>{b.month} – {b.employeeName} – {money(b.remaining)} đ</option>)}</select></label><label>Loại<select value={pay.kind} onChange={e=>{reference.current='';Q(v=>({...v,kind:e.target.value}))}}><option value="PAYMENT">Trả lương</option><option value="ADVANCE">Ứng lương sau chốt</option></select></label><label>Số tiền<input required type="number" min="0.01" step="0.01" max={selected?.remaining} value={pay.amount} onChange={e=>{reference.current='';Q(v=>({...v,amount:e.target.value}))}}/></label><label>Ghi chú<input required value={pay.note} onChange={e=>{reference.current='';Q(v=>({...v,note:e.target.value}))}}/></label><button disabled={busy}>Ghi nhận</button>{admin&&selected&&<div><button type="button" disabled={busy} onClick={()=>void loadTransfer()}>Xem thông tin chuyển khoản</button><button type="button" disabled={busy} onClick={()=>{reference.current='';Q(v=>({...v,amount:selected.remaining}))}}>Điền toàn bộ số dư</button>{transfer&&<div><p>{transfer.bank.bankName} · {transfer.bank.account} · {transfer.bank.holder}</p><p>Nội dung: {transfer.content}</p>{qrError&&<p role="alert">{qrError}</p>}{qr&&<div><img src={qr} alt="VietQR chuyển lương" width={280} height={280}/><p>Kiểm tra tên người nhận và số tiền trong ứng dụng ngân hàng trước khi chuyển. QR không xác nhận đã thanh toán.</p></div>}<p>Số dư: {money(transfer.remaining)} đ. Chưa xác minh chủ tài khoản với ngân hàng.</p><button type="button" onClick={()=>void navigator.clipboard.writeText(transfer.bank.account).catch(()=>E('Không thể sao chép'))}>Sao chép số tài khoản</button><button type="button" onClick={()=>void navigator.clipboard.writeText(transfer.content).catch(()=>E('Không thể sao chép'))}>Sao chép nội dung</button></div>}</div>}</form></FormLauncher>}
 
 <h3>Lịch sử giao dịch</h3>{balances.map(b=><details key={b.payslipId}><summary>{b.month} – {b.employeeName}</summary>{formats.map(format=><button key={format} disabled={exporting} onClick={()=>void download(format,()=>monthlySlip(b,b.month))}>Phiếu lương đã chốt {format.toUpperCase()}</button>)}{b.payments.map(p=><div key={p.id}><p>{p.reference} · {p.kind} · {money(p.amount)} đ · {p.note}</p>{admin&&Number(p.amount)>0&&!p.reversalOf&&!b.payments.some(x=>x.reversalOf===p.id)&&<button disabled={busy} onClick={()=>Z({id:p.id,reference:crypto.randomUUID(),note:''})}>Đảo giao dịch</button>}</div>)}</details>)}{admin&&reverse&&<form onSubmit={e=>{e.preventDefault();if(confirm('Xác nhận điều chỉnh sổ lương và sổ quỹ liên kết (nếu có)? Chỉ dùng khi ghi nhận sai hoặc tiền đã thực sự hoàn lại. Không hoàn tiền qua ngân hàng.'))void run(async()=>{await request('office/salary-payments/'+encodeURIComponent(reverse.id)+'/reverse',token,{reference:reverse.reference,note:reverse.note,confirmCashCorrection:true});Z(null)})}}><h3>Đảo giao dịch</h3><label>Lý do<input required maxLength={1000} disabled={busy} value={reverse.note} onChange={e=>Z({...reverse,note:e.target.value})}/></label><button disabled={busy}>Xác nhận</button><button type="button" disabled={busy} onClick={()=>Z(null)}>Hủy</button></form>}</>}{admin&&<OfficeBatchPay key={departmentId} token={token} balances={balances} onDone={()=>V(v=>v+1)}/>}</section>
}

function AllocationConfirm({item,employee,disabled,save}:{item:CrossMonth;employee:string;disabled:boolean;save:(allocation:{month:string;minutes:number}[],reason:string)=>Promise<void>}){
 const [values,V]=useState(()=>item.allocation.map(p=>String(p.minutes))),[reason,R]=useState(item.reason??'');
 const allocation=item.allocation.map((p,i)=>({month:p.month,minutes:Number(values[i])}));
 const valid=values.every(v=>/^\d+$/.test(v)&&Number.isSafeInteger(Number(v)))&&allocation.reduce((s,p)=>s+p.minutes,0)===item.storedMinutes&&reason.trim().length>0;
 return <FormLauncher label={'Xác nhận phân bổ · '+employee} busy={disabled}><form onSubmit={e=>{e.preventDefault();if(valid&&!disabled&&confirm('Lưu xác nhận phân bổ? Kết quả hợp lệ sẽ được sử dụng khi tính lương từng kỳ.'))void save(allocation,reason.trim())}}><h4>{employee} — xác nhận phân bổ</h4><p role="status">{item.confirmationStatus==='CONFIRMED'?'Đã xác nhận':item.confirmationStatus==='STALE'?'Cần xác nhận lại':'Chưa xác nhận'}</p>{item.confirmedAt&&<p>Thời điểm xác nhận: {new Date(item.confirmedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</p>}{item.confirmationStatus==='STALE'&&<p role="alert">Dữ liệu đã thay đổi. Kiểm tra lại phút công trước khi lưu.</p>}{item.allocation.map((p,i)=><label key={p.month}>{p.month} (phút)<input required type="number" min="0" step="1" disabled={disabled} value={values[i]} onChange={e=>V(v=>v.map((x,j)=>j===i?e.target.value:x))}/></label>)}{!item.allocation.length&&<p>Ca không phát sinh phút công sau làm tròn. Xác nhận 0 phút để xử lý kỳ lương.</p>}<p>Tổng phân bổ: {allocation.reduce((s,p)=>s+p.minutes,0)} / {item.storedMinutes} phút</p><label>Lý do<textarea required maxLength={1000} disabled={disabled} value={reason} onChange={e=>R(e.target.value)}/></label><button disabled={disabled||!valid}>Lưu xác nhận phân bổ</button></form></FormLauncher>
}
