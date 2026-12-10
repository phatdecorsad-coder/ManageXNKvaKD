'use client';
import {hasRole, type RoleSelection} from './roles';
import {applyPrintStyle,printFont,printFontCss,printWhenReady} from './print-style';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import CatalogDialog from './catalog-dialog';
import {request} from './api-client';

const labels={index:'STT',item:'Tên thiết bị, mã hàng',origin:'Xuất xứ',quantity:'SL',unit:'ĐVT',warranty:'Bảo hành'};
type Column=keyof typeof labels;
type Template={title:string;notes:string;leftSignature:string;rightSignature:string;columns:Column[];fontSize:number;showLogo:boolean};
type Details={recipient:string;taxCode:string;serial:string;warranty:string};
type StockSlip={
 direction:'IN'|'OUT';date:string;warehouse:{name:string;code:string};orderCode:string|null;
 partner:{name:string;address:string|null}|null;
 rows:{id:string;reference:string;product:{sku:string;name:string;origin:string|null;unit:string|null};quantity:string;details:Details|null}[];
};
type Company={name?:string;address?:string;taxCode?:string;phone?:string;email?:string;website?:string;logo?:string};
const detailLabels={recipient:'Người giao / nhận',taxCode:'Mã số thuế đối tác',serial:'Số sê-ri',warranty:'Bảo hành'};
const blankDetails={recipient:'',taxCode:'',serial:'',warranty:''};
const defaults=(direction:'IN'|'OUT'):Template=>({
 title:direction==='IN'?'PHIẾU NHẬP KHO':'PHIẾU XUẤT KHO - KIÊM BẢO HÀNH',
 notes:direction==='IN'?'Đối chiếu hàng hóa thực nhận với chứng từ và ký xác nhận.':'Giữ phiếu để đối chiếu khi giao nhận hoặc yêu cầu bảo hành. Điều kiện bảo hành áp dụng theo từng thiết bị.',
 leftSignature:direction==='IN'?'Người giao hàng':'Xác nhận khách hàng',rightSignature:'Đại diện PHAT DECORS',
 columns:['index','item','origin','quantity','unit','warranty'],fontSize:11,showLogo:true,
});
const paperCss=`
 .slip-paper{background:white;color:#161616;padding:18px;font:11pt/1.35 ${printFont};color-scheme:light;overflow-wrap:anywhere}
 .slip-paper p{margin:2px 0;color:#161616}
 .slip-paper .slip-letterhead{display:flex;align-items:center;gap:18px;margin-bottom:18px}
 .slip-paper .slip-letterhead img{width:88px;height:67px;object-fit:contain;flex:none}
 .slip-paper .slip-letterhead strong{display:block;font-size:1.13em;color:inherit;margin:0}
 .slip-paper h2{text-align:center;margin:8px 0 14px;color:inherit;font-size:1.38em}
 .slip-paper .slip-details{display:grid;grid-template-columns:2fr 1fr;gap:18px}
 .slip-paper table{width:100%;table-layout:fixed;border-collapse:collapse;margin:16px 0 0;color:inherit}
 .slip-paper th,.slip-paper td{border:1px solid #222;padding:5px 6px;vertical-align:middle}
 .slip-paper th{text-align:center;background:white;color:inherit}
 .slip-paper tbody td{text-align:center}
 .slip-paper tbody .slip-item{text-align:left;width:48%}
 .slip-paper .slip-notes{margin:27px 0 10px;white-space:pre-wrap}
 .slip-paper .slip-signatures{display:flex;justify-content:space-around;text-align:center;gap:16px;margin-top:12px;min-height:74px;break-inside:avoid}
 .slip-paper thead{display:table-header-group}
 .slip-paper tr{break-inside:avoid}
 @media print{@page{size:A4;margin:13mm 12mm}.slip-paper{padding:0}}
`;
const dateFmt=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'});
const quantityFmt=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:4});

export default function StockSlip({ids,token,role,onClose}:{ids:string[];token:string;role:RoleSelection;onClose:()=>void}){
 const [data,setData]=useState<StockSlip|null>(null),[company,setCompany]=useState<Company>({});
 const [design,setDesign]=useState<Template|null>(null),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [detailId,setDetailId]=useState(''),[draft,setDraft]=useState<Details>(blankDetails);
 const paper=useRef<HTMLElement>(null);
 const query=ids.join(',');
 useEffect(()=>{
  let active=true;
  const info=request<{value:Company}>('settings/company',token).catch(e=>{if(e instanceof SyntaxError)return null;throw e});
  Promise.all([request<StockSlip>('stock-slips?ids='+encodeURIComponent(query),token,undefined,'GET',true),info])
   .then(async ([slip,settings])=>{
    const {template}=await request<{template:Template|null}>('stock-slip-templates/'+slip.direction,token);
    if(active){setData(slip);setCompany(settings?.value??{});setDesign(template??defaults(slip.direction));
     setDetailId(slip.rows[0].id);setDraft(slip.rows[0].details??blankDetails)}
   }).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[query,token]);
 function changeTemplate<K extends keyof Template>(key:K,value:Template[K]){
  setDesign(current=>current?{...current,[key]:value}:current);
  setNotice('');
 }
 async function saveTemplate(e:FormEvent){
  e.preventDefault();
  if(!data||!design||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   const {template}=await request<{template:Template}>('stock-slip-templates/'+data.direction,token,design,'PUT',true);
   setDesign(template);setNotice('Đã lưu thiết kế mẫu phiếu.');
  }catch(e){setError(e instanceof Error?e.message:'Không lưu được mẫu phiếu.')}
  finally{setBusy(false)}
 }
 async function saveDetails(e:FormEvent){
  e.preventDefault();
  if(!detailId||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   const {details}=await request<{details:Details}>('stock-movements/'+encodeURIComponent(detailId)+'/slip-details',token,draft,'PUT',true);
   setData(previous=>previous?{...previous,rows:previous.rows.map(row=>row.id===detailId?{...row,details}:row)}:previous);
   setNotice('Đã lưu thông tin in của dòng.');
  }catch(e){setError(e instanceof Error?e.message:'Không lưu được thông tin in.')}
  finally{setBusy(false)}
 }
 function print(){
  if(!paper.current||!design||!data)return;
  const w=window.open('','_blank');
  if(!w){setError('Hãy cho phép mở cửa sổ in.');return;}
  const doc=w.document;
  doc.title=design.title+' · '+(data.orderCode??data.rows[0].reference);
  applyPrintStyle(doc,'body{margin:0}'+paperCss);
  const source=paper.current;
  const copy=doc.importNode(source,true);
  const sourceImages=source.querySelectorAll('img');
  copy.querySelectorAll('img').forEach((image,i)=>{image.src=sourceImages[i].src;});
  doc.body.appendChild(copy);
  void printWhenReady(w);
 }
 const companyName=company.name||'CÔNG TY TNHH TMDV PHAT DECORS';
 const logo=company.logo&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(company.logo)?company.logo:'/phat-decors-logo.png';
 const unique=(key:'recipient'|'taxCode')=>data?[...new Set(data.rows.map(row=>row.details?.[key]??'').filter(Boolean))].join(', '):'';
 return <CatalogDialog title="Phiếu kho · Xem trước" busy={busy} onClose={onClose}>
  <style>{printFontCss('')+paperCss}</style>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!data||!design?(!error&&<p>Đang tải dữ liệu phiếu…</p>):<>
   <button type="button" onClick={print} disabled={busy}>In / Lưu PDF</button>
   {hasRole(role,'ADMIN')&&<details><summary>Thiết kế mẫu {data.direction==='IN'?'nhập':'xuất'} kho</summary>
    <form onSubmit={saveTemplate}>
     <label>Tiêu đề<input required maxLength={160} value={design.title} onChange={e=>changeTemplate('title',e.target.value)}/></label>
     <label>Lưu ý<textarea maxLength={2500} value={design.notes} onChange={e=>changeTemplate('notes',e.target.value)}/></label>
     <label>Chữ ký bên trái<input maxLength={100} value={design.leftSignature} onChange={e=>changeTemplate('leftSignature',e.target.value)}/></label>
     <label>Chữ ký bên phải<input maxLength={100} value={design.rightSignature} onChange={e=>changeTemplate('rightSignature',e.target.value)}/></label>
     <label>Cỡ chữ<input type="number" min="9" max="14" required value={design.fontSize} onChange={e=>changeTemplate('fontSize',Number(e.target.value))}/></label>
     <label><input type="checkbox" checked={design.showLogo} onChange={e=>changeTemplate('showLogo',e.target.checked)}/> Hiện logo</label>
     <fieldset style={{gridColumn:'1 / -1'}}>
      <legend>Cột và thứ tự</legend>
      <ol>{design.columns.map((key,i)=><li key={key}>
       {labels[key]} <button type="button" aria-label={'Đưa '+labels[key]+' lên'} disabled={i===0||busy} onClick={()=>{
        const columns=[...design.columns];[columns[i-1],columns[i]]=[columns[i],columns[i-1]];changeTemplate('columns',columns);
       }}>↑</button>
       {key!=='item'&&key!=='quantity'&&<button type="button" disabled={busy} onClick={()=>changeTemplate('columns',design.columns.filter(c=>c!==key))}>Ẩn</button>}
      </li>)}</ol>
      {(Object.keys(labels) as Column[]).filter(key=>!design.columns.includes(key)).map(key=><button type="button" key={key} disabled={busy} onClick={()=>changeTemplate('columns',[...design.columns,key])}>Hiện {labels[key]}</button>)}
     </fieldset>
     <button disabled={busy}>Lưu mẫu phiếu</button>
     <button type="button" disabled={busy} onClick={()=>setDesign(defaults(data.direction))}>Dùng mẫu mặc định</button>
    </form>
   </details>}
   {hasRole(role,'ADMIN','WAREHOUSE')&&<details><summary>Bổ sung thông tin in</summary>
    <form onSubmit={saveDetails}>
     <label>Dòng ghi sổ<select disabled={busy} value={detailId} onChange={e=>{
      const selected=data.rows.find(row=>row.id===e.target.value);
      if(selected){setDetailId(selected.id);setDraft(selected.details??blankDetails)}
     }}>{data.rows.map(row=><option key={row.id} value={row.id}>{row.reference} · {row.product.sku}</option>)}</select></label>
     {(Object.keys(detailLabels) as (keyof Details)[]).map(key=><label key={key}>{detailLabels[key]}
      <input maxLength={key==='serial'?500:key==='taxCode'?40:160} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>
     </label>)}
     <button disabled={busy}>Lưu thông tin in</button>
    </form>
   </details>}
   <section className="slip-paper" ref={paper} style={{fontSize:design.fontSize+'pt'}} aria-label="Nội dung phiếu kho">
    <div className="slip-letterhead">
     {design.showLogo&&<img src={logo} alt="Logo doanh nghiệp"/>}
     <div><strong>{companyName}</strong>
      {company.address&&<p>Địa chỉ: {company.address}</p>}{company.taxCode&&<p>Mã số thuế: {company.taxCode}</p>}
      {(company.phone||company.website||company.email)&&<p>{[company.phone&&'Hotline: '+company.phone,company.website&&'Website: '+company.website,company.email&&'Email: '+company.email].filter(Boolean).join(' · ')}</p>}
     </div>
    </div>
    <h2>{design.title}</h2>
    <div className="slip-details"><div>
     <p><b>{data.direction==='IN'?'Nhà cung cấp':'Khách hàng'}:</b> {data.partner?.name??'—'}</p>
     <p><b>Người giao / nhận:</b> {unique('recipient')||'—'}</p>
     <p><b>Địa chỉ:</b> {data.partner?.address??'—'}</p>
     <p><b>Mã số thuế:</b> {unique('taxCode')||'—'}</p>
    </div><div>
     <p><b>Ngày:</b> {dateFmt.format(new Date(data.date))}</p>
     <p><b>Đơn hàng:</b> {data.orderCode??'—'}</p>
     <p><b>Kho:</b> {data.warehouse.code} · {data.warehouse.name}</p>
     <p><b>Mã phiếu:</b> {data.rows.map(row=>row.reference).join(', ')}</p>
    </div></div>
    <table><thead><tr>{design.columns.map(key=><th scope="col" key={key}>{labels[key]}</th>)}</tr></thead>
     <tbody>{data.rows.map((row,i)=>{
      const cells={index:i+1,item:<>{row.product.name}<br/>{row.product.sku}{row.details?.serial&&<><br/>Sê-ri: {row.details.serial}</>}</>,
       origin:row.product.origin??'—',quantity:quantityFmt.format(Number(row.quantity)),unit:row.product.unit??'—',warranty:row.details?.warranty||'—'};
      return <tr key={row.id}>{design.columns.map(key=><td className={key==='item'?'slip-item':undefined} key={key}>{cells[key]}</td>)}</tr>;
     })}</tbody>
    </table>
    {design.notes&&<div className="slip-notes"><b>Lưu ý</b><p>{design.notes}</p></div>}
    <div className="slip-signatures">{[design.leftSignature,design.rightSignature].map((label,i)=><div key={i}>
     {label&&<><b>{label}</b><p>(Ký, ghi rõ họ tên)</p></>}
    </div>)}</div>
   </section>
  </>}
 </CatalogDialog>;
}
