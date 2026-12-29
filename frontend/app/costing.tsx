'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {request} from './api-client';
import {catalogPrice} from './catalog-price';
import ExportButtons from './export-buttons';
import CatalogDialog from './catalog-dialog';
import {labels} from './trade-direction';
import OrderFinancialEditor,{orderSummary,type OrderFinancials} from './order-financials';

type Order=OrderFinancials&{id:string;code:string;status:string;lines:{id:string;product:{sku:string;name:string}}[]};
type Cost={
 lineId:string;quantity:string;goods:string;logistics:string;suggestedCustomsValue:string;
 taxInput:Record<string,string>|null;
 tax:{duty:string;vat:string;costTax:string}|null;
 landed:{total:string;unitCost:string};
 unitCostOverride:string|null;
};
type Fee={id:string;date:string;description:string;amountVnd:string};
const taxFields=[['customsValue','Trị giá tính thuế VNĐ'],['dutyRate','Thuế suất NK (%)'],['otherTax','Thuế khác VNĐ'],['vatRate','VAT (%)'],['nonDeductibleVat','VAT không khấu trừ VNĐ']] as const;
const isRate=(key:string)=>key==='dutyRate'||key==='vatRate';
const columns=['Hàng hóa','SL','Tiền hàng','Logistics','Thuế NK','VAT NK','Thuế vào vốn','Tổng giá vốn','Giá vốn đơn vị','Hồ sơ thuế'];
const emptyFee={date:'',description:'',amountVnd:''};
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'});
const fmt=(v:string|null|undefined,digits=2)=>v==null?'Chưa nhập':Number(v).toLocaleString('vi-VN',{maximumFractionDigits:digits});
const message=(error:unknown)=>error instanceof Error?error.message:'Không thể xử lý yêu cầu.';

export default function Costing({token,roles,mode}:{token:string;roles:readonly string[];mode:string}){
 const [direction,setDirection]=useState('IMPORT'),[orders,setOrders]=useState<Order[]>([]);
 const [page,setPage]=useState(1),[id,setId]=useState(''),[revision,setRevision]=useState(0);
 const [costs,setCosts]=useState<Cost[]>([]),[fees,setFees]=useState<Fee[]>([]);
 const [feeOpen,setFeeOpen]=useState(false);
 const [fee,setFee]=useState(emptyFee),[feeId,setFeeId]=useState('');
 const [line,setLine]=useState<Cost|null>(null),[tax,setTax]=useState<Record<string,string>>({});
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [taxEditor,setTaxEditor]=useState(false);
 const [costEditor,setCostEditor]=useState<{row:Cost;value:string}|null>(null);
 const domestic=direction==='DOMESTIC'||direction==='DOMESTIC_PURCHASE';
 const logistics=mode==='Logistics',taxMode=mode==='Thuế NK';
 const order=orders.find(o=>o.id===id);
 const write=['ADMIN','ACCOUNTANT'].some(r=>roles.includes(r));
 const canDelete=roles.includes('ADMIN');
 const canEdit=write&&(order?.status==='DRAFT'||order?.status==='TRANSIT');

 useEffect(()=>{
  let current=true;
  request<Order[]>('orders?includeArchived=1&direction='+direction+'&page='+page,token)
   .then(rows=>{if(current)setOrders(rows)}).catch(e=>{if(current)setError(message(e))});
  return()=>{current=false};
 },[token,direction,page,revision]);

 useEffect(()=>{
  if(!id||(taxMode&&domestic))return;
  let current=true;
  if(logistics){
   request<Fee[]>('logistics/'+id,token).then(rows=>{if(current)setFees(rows)})
    .catch(e=>{if(current)setError(message(e))});
  }else{
   request<Cost[]>('costing/'+id,token).then(rows=>{if(current)setCosts(rows)})
    .catch(e=>{if(current)setError(message(e))});
  }
  return()=>{current=false};
 },[id,token,logistics,revision,taxMode,domestic]);

 function selectOrder(next:string){
  setId(next);setCostEditor(null);setTaxEditor(false);setLine(null);setFeeOpen(false);setFeeId('');setFee(emptyFee);
  setCosts([]);setFees([]);setError('');setNotice('');
 }
 async function saveUnitCost(event:FormEvent){
  event.preventDefault();
  if(!costEditor||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   await request('costing/lines/'+costEditor.row.lineId+'/unit-cost',token,{unitCost:costEditor.value},'PUT',true);
   setCostEditor(null);setNotice('Đã lưu giá vốn đơn vị.');setRevision(value=>value+1);
  }catch(error){setError(message(error))}
  finally{setBusy(false)}
 }
 function editTax(cost:Cost){
  setLine(cost);setError('');setNotice('');
  setTax(Object.fromEntries(taxFields.map(([key])=>[key,
   isRate(key)?(Number(cost.taxInput?.[key]??0)*100).toFixed(4):cost.taxInput?.[key]??(key==='customsValue'?'':'0'),
  ])));
 }
 function editFee(row:Fee){
  setFeeId(row.id);setFeeOpen(true);
  setFee({date:dateFormat.format(new Date(row.date)),description:row.description,amountVnd:row.amountVnd});
  setError('');setNotice('');
 }
 async function mutate(action:()=>Promise<void>,success:string){
  setBusy(true);setError('');setNotice('');
  try{await action();setRevision(v=>v+1);setNotice(success)}
  catch(e){setError(message(e))}
  finally{setBusy(false)}
 }
 function remove(path:string,label:string,confirmation?:string){
  const warning=confirmation??(canDelete?' Giá vốn dự kiến sẽ thay đổi. Giá vốn đã ghi trên phiếu kho vẫn được giữ.':'');
  if(busy||!window.confirm('Xóa '+label+'?'+warning))return;
  void mutate(async()=>{
   await request(path,token,undefined,'DELETE',true);
   if(path==='logistics/'+feeId){setFeeId('');setFee(emptyFee)}
   if(path==='import-tax/'+line?.lineId)setLine(null);
  },'Đã xóa '+label+'.');
 }
 function saveFee(e:FormEvent){
  e.preventDefault();
  void mutate(async()=>{
   const input={orderId:id,date:fee.date+'T00:00:00+07:00',description:fee.description,amountVnd:catalogPrice(fee.amountVnd)};
   await request(feeId?'logistics/'+feeId:'logistics',token,input,feeId?'PUT':'POST',true);
   setFeeOpen(false);setFeeId('');setFee(emptyFee);
  },feeId?'Đã cập nhật chi phí logistics.':'Đã thêm chi phí logistics.');
 }
 function saveTax(e:FormEvent){
  e.preventDefault();
  if(!line)return;
  void mutate(async()=>{
   const input={customsValue:catalogPrice(tax.customsValue),otherTax:catalogPrice(tax.otherTax),
    nonDeductibleVat:catalogPrice(tax.nonDeductibleVat),dutyRate:(Number(tax.dutyRate)/100).toFixed(6),
    vatRate:(Number(tax.vatRate)/100).toFixed(6)};
   await request('import-tax/'+line.lineId,token,input,'PUT',true);
   setLine(null);
  },'Đã lưu thuế và tính lại giá vốn dự kiến.');
 }
 const name=(lineId:string)=>{
  const product=order?.lines.find(l=>l.id===lineId)?.product;
  return product?product.sku+' · '+product.name:lineId;
 };
 const costRows=costs.map(row=>[name(row.lineId),row.quantity,row.goods,row.logistics,row.tax?.duty,row.tax?.vat,row.tax?.costTax,row.landed.total,row.landed.unitCost,row.tax?'Đã nhập':'Chưa nhập']);
 return <div className="panel">
  <ExportButtons name={mode+'-'+(order?.code??'')} scope="Đơn hàng đã chọn" rows={logistics?
   [['Ngày','Nội dung','Chi phí VNĐ'],...fees.map(f=>[f.date,f.description,f.amountVnd])]:taxMode&&domestic?[['Nội dung','Số tiền (VNĐ)','Ghi chú'],...(order?orderSummary(order):[])]:[columns,...costRows]}/>
  {error&&!line&&!costEditor&&!feeOpen&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {(logistics||taxMode)&&<label>Loại đơn<select aria-label="Loại đơn" value={direction} disabled={busy} onChange={e=>{setDirection(e.target.value);setOrders([]);selectOrder('');setPage(1)}}>
   {Object.entries(labels).filter(([key])=>logistics||key!=='EXPORT').map(([key,label])=><option key={key} value={key}>{label}</option>)}
  </select></label>}
  <label>Đơn hàng<select aria-label="Đơn hàng" value={id} disabled={busy} onChange={e=>selectOrder(e.target.value)}>
   <option value="">Chọn đơn</option>{orders.map(o=><option key={o.id} value={o.id}>{o.code}</option>)}
  </select></label>
  <button disabled={busy||page===1} onClick={()=>{selectOrder('');setPage(v=>v-1)}}>Trước</button>{' '}
  <button disabled={busy||orders.length<50} onClick={()=>{selectOrder('');setPage(v=>v+1)}}>Sau</button>
  {id&&!(taxMode&&domestic)&&write&&!canEdit&&<p>Chi phí chỉ được thay đổi với đơn nháp hoặc đang vận chuyển, trước khi khóa giá vốn.</p>}
  {id&&logistics&&<>
   {domestic&&<p>Ghi chi phí logistics thực tế tại đây. Nếu chi phí đã nằm trong khoản cộng của đơn mua, hãy đối chiếu để tránh tính trùng vào giá vốn.</p>}
   {canEdit&&<button type="button" className="module-primary" disabled={busy} onClick={()=>{setFeeId('');setFee(emptyFee);setError('');setFeeOpen(true)}}>Thêm chi phí</button>}
   {canEdit&&feeOpen&&<CatalogDialog title={feeId?'Sửa chi phí logistics':'Thêm chi phí logistics'} busy={busy} onClose={()=>setFeeOpen(false)}>
    <form onSubmit={saveFee}>{error&&<p role="alert">{error}</p>}
    <label>Ngày<input required type="date" value={fee.date} onChange={e=>setFee({...fee,date:e.target.value})}/></label>
    <label>Nội dung<input required maxLength={1000} value={fee.description} onChange={e=>setFee({...fee,description:e.target.value})}/></label>
    <label>Chi phí VNĐ (không gồm VAT được khấu trừ)<input required inputMode="decimal" placeholder="Ví dụ 500.000" value={fee.amountVnd} onChange={e=>setFee({...fee,amountVnd:e.target.value})}/></label>
    <button disabled={busy}>Lưu chi phí</button>
    <button type="button" disabled={busy} onClick={()=>setFeeOpen(false)}>Hủy</button>
   </form></CatalogDialog>}
   <table><thead><tr><th>Ngày</th><th>Nội dung</th><th>Chi phí VNĐ</th>{(canEdit||canDelete)&&<th>Thao tác</th>}</tr></thead>
    <tbody>{fees.map(f=><tr key={f.id}>
     <td>{new Date(f.date).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td>
     <td>{f.description}</td><td>{fmt(f.amountVnd)}</td>
     {(canEdit||canDelete)&&<td>
      {canEdit&&<button type="button" disabled={busy} onClick={()=>editFee(f)}>Sửa chi phí</button>}{' '}
      <button type="button" disabled={busy} onClick={()=>remove('logistics/'+f.id,'chi phí logistics '+f.description)}>Xóa chi phí</button>
     </td>}
    </tr>)}</tbody>
   </table>
  </>}
  {taxMode&&domestic&&order&&<section>
   <h2>Thuế và khoản cộng của đơn {order.code}</h2>
   <dl>{orderSummary(order).map(([label,value,note],index)=><div key={index}><dt>{label}</dt><dd>{fmt(value)} đ{note?' · '+note:''}</dd></div>)}</dl>
   {write&&order.status!=='CANCELLED'&&<button type="button" onClick={()=>setTaxEditor(true)}>Sửa thuế và khoản cộng</button>}
   {taxEditor&&<OrderFinancialEditor key={order.id} order={order} token={token} isImport={false} onClose={()=>setTaxEditor(false)} onSaved={()=>{setTaxEditor(false);setNotice('Đã cập nhật thuế và khoản cộng.');setRevision(v=>v+1)}}/>}
  </section>}
  {id&&!logistics&&!(taxMode&&domestic)&&<>
   <div className="table-scroll"><table><thead><tr>
    {columns.map(t=><th key={t}>{t}</th>)}{((taxMode&&(canEdit||canDelete))||(mode==='Giá vốn'&&canDelete))&&<th>Thao tác</th>}
   </tr></thead><tbody>
    {costs.map(row=><tr key={row.lineId}><td>{name(row.lineId)}</td>
     {[row.quantity,row.goods,row.logistics,row.tax?.duty,row.tax?.vat,row.tax?.costTax,row.landed.total,row.landed.unitCost].map((v,i)=><td key={i}>{fmt(v,i===0||i===7?4:2)}</td>)}
     <td>{row.tax?'Đã nhập':'Chưa nhập'}</td>
     {mode==='Giá vốn'&&canDelete&&<td>
      <button type="button" disabled={busy} onClick={()=>{setError('');setCostEditor({row,value:row.landed.unitCost})}}>Sửa giá vốn</button>{' '}
      {row.unitCostOverride!=null&&<button type="button" disabled={busy} onClick={()=>remove('costing/lines/'+row.lineId+'/unit-cost','giá vốn đã nhập của '+name(row.lineId),' Hệ thống sẽ dùng lại giá vốn tính tự động.')}>Xóa giá vốn đã nhập</button>}
     </td>}
     {(canEdit||canDelete)&&taxMode&&<td>
      {canEdit&&<button type="button" disabled={busy} onClick={()=>editTax(row)}>{row.tax?'Sửa thuế':'Nhập thuế'}</button>}{' '}
      {row.tax&&<button type="button" disabled={busy} onClick={()=>remove('import-tax/'+row.lineId,'thuế nhập khẩu của '+name(row.lineId))}>Xóa thuế</button>}
     </td>}
    </tr>)}
   </tbody></table></div>
   {costEditor&&<CatalogDialog title={'Sửa giá vốn · '+name(costEditor.row.lineId)} busy={busy} onClose={()=>{setCostEditor(null);setError('')}}>
    <form onSubmit={saveUnitCost}>
     {error&&<p role="alert">{error}</p>}
     <label>Giá vốn đơn vị (VNĐ)<input required type="number" min="0" step="0.0001" value={costEditor.value}
      onChange={event=>setCostEditor({...costEditor,value:event.target.value})}/></label>
     <p>Giá vốn này cũng áp dụng cho các phiếu nhập cùng dòng hàng nếu kỳ kế toán còn mở và chưa có giao dịch kho phụ thuộc.</p>
     <button disabled={busy}>Lưu giá vốn</button>
    </form>
   </CatalogDialog>}
   {line&&taxMode&&<CatalogDialog title={'Thuế nhập khẩu · '+name(line.lineId)} busy={busy} onClose={()=>setLine(null)}>
   <form onSubmit={saveTax}>{error&&<p role="alert">{error}</p>}
    {taxFields.map(([key,label])=><label key={key}>{label}
     <input required type={isRate(key)?'number':'text'} inputMode="decimal" min={isRate(key)?'0':undefined}
      max={key==='vatRate'?'100':undefined} step={isRate(key)?'0.0001':undefined} value={tax[key]??''}
      onChange={e=>setTax(v=>({...v,[key]:e.target.value}))}/>
    </label>)}
    <p>Nhập trị giá theo tờ khai. Dùng tiền hàng làm tham chiếu nếu trùng với trị giá tính thuế.</p>
    <button type="button" disabled={busy} onClick={()=>setTax(v=>({...v,customsValue:line.suggestedCustomsValue}))}>
     Lấy tiền hàng ({fmt(line.suggestedCustomsValue)} đ)
    </button>
    {tax.customsValue.trim()&&/^0+(?:[.,]0{1,2})?$/.test(tax.customsValue.trim())&&
     <p>Trị giá bằng 0 làm thuế nhập khẩu bằng 0. VAT nhập khẩu cũng bằng 0 nếu thuế khác bằng 0.</p>}
    <button disabled={busy}>Lưu thuế</button>
    <button type="button" disabled={busy} onClick={()=>setLine(null)}>Hủy</button>
   </form></CatalogDialog>}
   <p>Giá vốn dự kiến gồm tiền hàng sau giảm giá, logistics phân bổ, thuế nhập khẩu, thuế khác và VAT không được khấu trừ. Dòng chưa nhập thuế chỉ tính tiền hàng và logistics. Hệ thống giữ nguyên đơn giá mua trên đơn.</p>
  </>}
 </div>
}
