'use client';
import ExportButtons from './export-buttons';
import {useState,useEffect,useRef,type FormEvent} from 'react';
import OrderFinancialEditor, {formatOrderMoney, orderSummary, type OrderFinancials} from './order-financials';
import QuotationDialog from './quotation-dialog';
import {printOrder} from './print-order';
import {request,products} from './api-client';
import CatalogDialog from './catalog-dialog';
import ProductFields,{productInput} from './product-fields';
import {isPurchase,type Direction} from './trade-direction';
type Partner={id:string;code:string;name:string};
type Line={productId:string;quantity:string;unitPrice:string;discountVnd:string;catalogVnd?:string|null};
type Order=OrderFinancials & {id:string;code:string;currency:string;exchangeRate:string;incoterm?:string|null;dueAt?:string|null;recognizedAt?:string|null;status:string;archived?:boolean;partner:Partner;lines:Line[]};
const blank=():Line=>({productId:'',quantity:'1',unitPrice:'',discountVnd:'0'});
const orderStates=[['','Tất cả đơn'],['DRAFT','Nháp'],['TRANSIT','Đang vận chuyển'],['COMPLETED','Hoàn tất'],['CANCELLED','Đã hủy']] as const;
const recognizedDay=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Ho_Chi_Minh'});
export default function Orders({token,roles,direction,onStock}:{token:string;roles:readonly string[];direction:Direction;onStock?:(id:string)=>void}){
 const [rows,setRows]=useState<Order[]>([]),[partners,setPartners]=useState<Partner[]>([]),[items,setItems]=useState<Awaited<ReturnType<typeof products>>['items']>([]),[selected,setSelected]=useState<Record<string,string>>({}),[search,setSearch]=useState(''),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false),[open,setOpen]=useState(false),[code,setCode]=useState(''),[partnerId,setPartnerId]=useState(''),[currency,setCurrency]=useState('VND'),[rate,setRate]=useState('1'),[incoterm,setIncoterm]=useState(''),[due,setDue]=useState(''),[lines,setLines]=useState<Line[]>([blank()]);
 const inbound=isPurchase(direction),local=direction==='DOMESTIC'||direction==='DOMESTIC_PURCHASE';
 const [orderSearch,setOrderSearch]=useState(''),[status,setStatus]=useState(''),[dateFrom,setDateFrom]=useState(''),[dateTo,setDateTo]=useState('');
 const [archived,setArchived]=useState(false);
 const term=orderSearch.trim().toLocaleLowerCase('vi-VN');
 const visible=rows.filter(order=>{
  const day=order.recognizedAt?recognizedDay.format(new Date(order.recognizedAt)):'';
  return (!status||order.status===status)&&(!term||[order.code,order.partner.name,order.partner.code].some(v=>v.toLocaleLowerCase('vi-VN').includes(term)))&&
   (!dateFrom||day>=dateFrom)&&(!dateTo||Boolean(day)&&day<=dateTo);
 });
 const [newProduct,setNewProduct]=useState<Record<string,string>|null>(null);
 const [productError,setProductError]=useState('');
 async function addProduct(e:FormEvent){
  e.preventDefault();if(!newProduct||busy)return;
  setBusy(true);setProductError('');
  try{
   const item=await request<{id:string;sku:string;name:string;purchasePrice:string|null;unit:string|null;category:string|null}>(
    'purchase-products',token,productInput(newProduct),'POST',true);
   setItems(previous=>[{...item,orderPriceVnd:item.purchasePrice},...previous]);
   setSelected(previous=>({...previous,[item.id]:item.sku+' · '+item.name}));
   const catalogVnd=item.purchasePrice;
   const entry={...blank(),productId:item.id,catalogVnd,unitPrice:catalogVnd==null?'':converted(catalogVnd,rate)};
   setLines(previous=>{
    const empty=previous.findIndex(line=>!line.productId);
    return empty<0?[...previous,entry]:previous.map((line,i)=>i===empty?entry:line);
   });
   setNewProduct(null);
  }catch(e){setProductError(e instanceof Error?e.message:'Không thể tạo hàng hóa.')}
  finally{setBusy(false)}
 }
 const [quotationId,setQuotationId]=useState('');
 const [financialOrder,setFinancialOrder]=useState<Order|null>(null);
 const canEditFinancials=roles.includes('ADMIN')||roles.includes('ACCOUNTANT');
 const today=new Date(Date.now()+25200000).toISOString().slice(0,10);
 const [completionError,setCompletionError]=useState('');
 const [completion,setCompletion]=useState(''),[recognition,setRecognition]=useState(''),[editingId,setEditingId]=useState('');
 async function complete(e:FormEvent){e.preventDefault();setBusy(true);setCompletionError('');try{await request('orders/'+completion+'/complete',token,{recognizedAt:recognition+'T00:00:00+07:00'},'POST',true);setCompletion('');setRevision(v=>v+1)}catch(e){setCompletionError(e instanceof Error?e.message:'Không thể hoàn tất')}finally{setBusy(false)}}
 const [reopenOrder,setReopenOrder]=useState<Order|null>(null),[reopenReason,setReopenReason]=useState(''),[reopenError,setReopenError]=useState('');
 async function reopen(e:FormEvent){
  e.preventDefault();if(busy||!reopenOrder)return;
  setBusy(true);setReopenError('');
  try{
   await request('orders/'+reopenOrder.id+'/reopen',token,{reason:reopenReason},'POST',true);
   setReopenOrder(null);setRevision(v=>v+1);
  }catch(e){setReopenError(e instanceof Error?e.message:'Không thể mở lại đơn.')}
  finally{setBusy(false)}
 }
 const canWrite=roles.includes('ADMIN')||(roles.includes('SALES')&&direction==='DOMESTIC')||(roles.includes('TRADE')&&direction!=='DOMESTIC');
 async function deleteDraft(order:Order){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const preview=roles.includes('ADMIN')?await request<{dependencies:string[];archive:boolean}>('orders/'+order.id+'/deletion-preview',token):null;
   const warning=preview?.dependencies.length?'\nĐang liên kết: '+preview.dependencies.join('; ')+'.':'';
   const action=preview?.archive?'Đưa đơn ra khỏi danh sách? Chứng từ và số liệu đã ghi nhận vẫn được giữ để kiểm tra, điều chỉnh.':'Xóa vĩnh viễn đơn nháp?';
   if(!window.confirm(order.code+' · '+action+warning))return;
   await request('orders/'+order.id,token,undefined,'DELETE');
   setRows(current=>current.filter(row=>row.id!==order.id));
   if(editingId===order.id){setEditingId('');setOpen(false)}
   if(completion===order.id)setCompletion('');
   if(financialOrder?.id===order.id)setFinancialOrder(null);
   if(rows.length===1&&page>1)setPage(page-1);
   setRevision(value=>value+1);
  }catch(error){
   setError(error instanceof Error?error.message:'Không thể xóa đơn nháp');
  }finally{setBusy(false)}
 }
 useEffect(()=>{let live=true;request<Order[]>('orders?direction='+direction+'&page='+page+(archived?'&includeArchived=only':''),token).then(v=>{if(live)setRows(v)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token,direction,page,revision,archived]);
 useEffect(()=>{if(!open)return;let live=true;request<Partner[]>('partners/'+(inbound?'supplier':'customer'),token).then(v=>{if(live)setPartners(v)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token,direction,open]);
 useEffect(()=>{if(!open)return;let live=true;products(token,search,1,false,direction).then(v=>{if(live)setItems(v.items)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token,search,open,direction]);
 function startCreate(){setFinancialOrder(null);setEditingId('');setCode('');setPartnerId('');setCurrency('VND');setRate('1');setIncoterm('');setDue('');setLines([blank()]);setSelected({});setSearch('');setOpen(true)}
 function startEdit(o:Order){setFinancialOrder(null);setEditingId(o.id);setCode(o.code);setPartnerId(o.partner.id);setCurrency(o.currency);setRate(o.exchangeRate);setIncoterm(o.incoterm??'');setDue(o.dueAt?o.dueAt.slice(0,10):'');setLines(o.lines.map(l=>({productId:l.productId,quantity:String(l.quantity),unitPrice:String(l.unitPrice),discountVnd:String(l.discountVnd)})));setSelected(Object.fromEntries(o.lines.map(l=>[l.productId,l.productId])));setSearch('');setOpen(true);window.scrollTo({top:0,behavior:'smooth'})}
 const rateRef=useRef(rate);
 rateRef.current=rate;
 const priceLabel=inbound?'Giá nhập':'Giá bán';
 const converted=(value:string,exchangeRate:string)=>{
  const factor=Number(exchangeRate);
  if(!Number.isFinite(factor)||factor<=0)return '';
  return factor===1?value:(Number(value)/factor).toFixed(4);
 };
 function change(i:number,k:keyof Line,v:string){
  setLines(old=>old.map((line,j)=>{
   if(i!==j)return line;
   if(k==='productId'){
    const catalogVnd=items.find(p=>p.id===v)?.orderPriceVnd??null;
    return {...line,productId:v,catalogVnd,unitPrice:catalogVnd==null?'':converted(catalogVnd,rate)};
   }
   return {...line,[k]:v,...(k==='unitPrice'?{catalogVnd:undefined}:{})};
  }));
 }
 async function reloadCatalogPrice(target:Line){
  const productId=target.productId;
  if(busy||!productId)return;
  setBusy(true);setError('');
  try{
   const {orderPriceVnd}=await request<{orderPriceVnd:string|null}>('products/'+encodeURIComponent(productId)+'/order-price?direction='+direction,token,undefined,'GET',true);
   if(orderPriceVnd===null){setError('Hàng hóa chưa có '+priceLabel.toLowerCase()+' trong danh mục.');return}
   // Ignore a late response if the user edited, replaced or removed this line.
   setLines(old=>old.map(line=>line===target?{...line,catalogVnd:orderPriceVnd,unitPrice:converted(orderPriceVnd,rateRef.current)}:line));
  }catch(e){setError(e instanceof Error?e.message:'Không thể lấy đơn giá.')}
  finally{setBusy(false)}
 }
 function updateRate(value:string){
  setRate(value);
  setLines(old=>old.map(line=>line.catalogVnd==null?line:{...line,unitPrice:converted(line.catalogVnd,value)}));
 }
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{await request(editingId?'orders/'+editingId:'orders',token,{code,partnerId,direction,currency,exchangeRate:rate,incoterm:incoterm||null,dueAt:due?due+'T00:00:00+07:00':null,lines:lines.map(({catalogVnd,...line})=>line)},editingId?'PUT':'POST');setOpen(false);setEditingId('');setCode('');setLines([blank()]);setPage(1);setRevision(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Không thể lưu')}finally{setBusy(false)}}
 function print(o:Order){try{printOrder(o,direction==='IMPORT'?'ĐƠN NHẬP KHẨU':direction==='DOMESTIC_PURCHASE'?'ĐƠN NHẬP NỘI ĐỊA':direction==='EXPORT'?'PHIẾU XUẤT KHẨU':'ĐƠN BÁN HÀNG')}catch(e){setError(e instanceof Error?e.message:'Lỗi in')}}
 const amount=(l:Line,r:string)=>Number(l.quantity)*Number(l.unitPrice)*Number(r)-Number(l.discountVnd);
 const money=(n:number)=>n.toLocaleString('vi-VN',{maximumFractionDigits:2})+' đ';
 const exportRows = [
  ['Mã đơn','Đối tác','Trạng thái','Tiền tệ','Tỷ giá','Nội dung','ID sản phẩm','SL','Đơn giá','Giảm giá VNĐ','Số tiền VNĐ','Ghi chú'],
  ...visible.flatMap(o => {
   const common = [o.code,o.partner.name,o.status,o.currency,o.exchangeRate];
   return [
    ...o.lines.map((l,i) => [...common,'Tiền hàng',l.productId,l.quantity,l.unitPrice,l.discountVnd,o.totals.lineAmounts[i],'']),
    ...orderSummary(o).map(([label,value,note]) => [...common,label,'','','','',value,note]),
   ];
  }),
 ];
 return <div className="panel orders-layout">{reopenOrder&&<CatalogDialog title={'Mở lại đơn '+reopenOrder.code} busy={busy} onClose={()=>setReopenOrder(null)}>
 <form onSubmit={reopen}>
  <p>Đơn sẽ về trạng thái nháp để đối chiếu. Phiếu kho được giữ nguyên. Đơn sẽ được ghi nhận vào báo cáo và công nợ sau khi hoàn tất lại.</p>
  {reopenError&&<p role="alert">{reopenError}</p>}
  <label>Lý do mở lại<textarea required maxLength={500} value={reopenReason} onChange={e=>setReopenReason(e.target.value)}/></label>
  <button disabled={busy||!reopenReason.trim()}>Xác nhận mở lại</button>
  <button type="button" disabled={busy} onClick={()=>setReopenOrder(null)}>Hủy</button>
 </form></CatalogDialog>}{newProduct&&<CatalogDialog title="Thêm hàng hóa" busy={busy} onClose={()=>setNewProduct(null)}>
 <form onSubmit={addProduct}>{productError&&<p role="alert">{productError}</p>}
 <ProductFields draft={newProduct} change={(key,value)=>setNewProduct(v=>v?{...v,[key]:value}:v)}/>
 <button disabled={busy}>Lưu hàng hóa và chọn vào đơn</button></form></CatalogDialog>}{quotationId&&<QuotationDialog key={quotationId} id={quotationId} token={token} admin={roles.includes('ADMIN')} onClose={()=>setQuotationId('')}/>}{canEditFinancials&&financialOrder&&<OrderFinancialEditor key={financialOrder.id} order={financialOrder} token={token} isImport={direction==='IMPORT'} onClose={()=>setFinancialOrder(null)} onSaved={()=>{setFinancialOrder(null);setRevision(v=>v+1)}}/>}
 {error&&!open&&<p role="alert">{error}</p>}
 <div className="module-toolbar">
  {canWrite&&<button type="button" className="module-primary" onClick={()=>open&&!editingId?setOpen(false):startCreate()}>+ Lập đơn hàng</button>}
  {roles.includes('ADMIN')&&<button type="button" aria-pressed={archived} onClick={()=>{setArchived(value=>!value);setPage(1);setStatus('');setError('');}}>{archived?'Danh sách đơn đang dùng':'Đơn đã gỡ khỏi danh sách'}</button>}
  <ExportButtons name={direction+'-trang-'+page} scope="Đơn đã lọc trên trang hiện tại" rows={exportRows}/>
  <input aria-label="Tìm đơn trên trang hiện tại" className="module-search" type="search" placeholder="Tìm mã đơn, tên hoặc mã đối tác…" value={orderSearch}
   onChange={e=>setOrderSearch(e.target.value)}/>
 </div>
 <div className="module-overview" aria-label="Tổng quan đơn hàng trên trang hiện tại">
  <div className="module-stat"><span>Số đơn trên trang</span><strong>{rows.length} đơn</strong></div>
  <div className="module-stat"><span>Tổng thanh toán trên trang</span><strong>{money(rows.reduce((sum,order)=>sum+Number(order.totals.payableTotal),0))}</strong></div>
  <div className="module-stat"><span>Đang vận chuyển</span><strong>{rows.filter(order=>order.status==='TRANSIT').length} đơn</strong></div>
  <div className="module-stat"><span>Hoàn tất</span><strong>{rows.filter(order=>order.status==='COMPLETED').length} đơn</strong></div>
 </div>
{open&&<CatalogDialog title={editingId?'Chỉnh sửa đơn nháp':'Lập đơn hàng mới'} busy={busy} wide onClose={()=>{setOpen(false);setEditingId('');setError('')}}>
 <form onSubmit={save}>{error&&<p role="alert">{error}</p>}<label>Mã đơn<input required value={code} onChange={e=>setCode(e.target.value)}/></label><label>Đối tác<select required value={partnerId} onChange={e=>setPartnerId(e.target.value)}><option value="">Chọn đối tác</option>{partners.map(p=><option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label><label>Ngoại tệ<select aria-label="Ngoại tệ" value={currency} disabled={local} onChange={e=>{setCurrency(e.target.value);if(e.target.value==='VND')updateRate('1')}}>{['VND','USD','CNY','EUR','JPY','KRW'].map(c=><option key={c}>{c}</option>)}</select></label><label>Tỷ giá<input required type="number" min="0.000001" step="0.000001" disabled={currency==='VND'} value={rate} onChange={e=>updateRate(e.target.value)}/></label>{!local&&<label>Incoterms<select value={incoterm} onChange={e=>setIncoterm(e.target.value)}><option value="">Chưa chọn</option>{['EXW','FCA','CPT','CIP','DAP','DPU','DDP','FAS','FOB','CFR','CIF'].map(c=><option key={c}>{c}</option>)}</select></label>}<label>Hạn thanh toán<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label><label>Tìm sản phẩm<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="SKU hoặc tên hàng"/></label>{inbound&&canWrite&&
 <button type="button" disabled={busy||lines.length>=500&&lines.every(line=>line.productId)} onClick={()=>{setProductError('');setNewProduct({sku:'',name:''})}}>+ Tạo hàng hóa trong danh mục</button>}{lines.map((l,i)=><fieldset key={i} className="dialog-order-line"><legend>Dòng {i+1}</legend><select required aria-label={'Hàng hóa dòng '+(i+1)} value={l.productId} onChange={e=>{const id=e.target.value;const p=items.find(x=>x.id===id);if(p)setSelected(v=>({...v,[id]:p.sku+' · '+p.name}));change(i,'productId',id)}}><option value="">Chọn hàng hóa</option>{l.productId&&!items.some(p=>p.id===l.productId)&&<option value={l.productId}>{selected[l.productId]}</option>}{items.map(p=><option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select>{([['quantity','Số lượng'],['unitPrice','Đơn giá ('+currency+')'],['discountVnd','Giảm giá VNĐ']] as const).map(([k,label])=><label key={k}>{label}<input required type="number" min={k==='quantity'?'0.0001':'0'} step={k==='discountVnd'?'0.01':'0.0001'} value={l[k]} onChange={e=>change(i,k,e.target.value)}/></label>)}{l.productId&&<div className="order-line-price">
 {l.catalogVnd!=null?<small>{priceLabel} từ Hàng hóa: {formatOrderMoney(l.catalogVnd)}</small>:
  <small>{l.unitPrice?'Đơn giá riêng của dòng này. Giá trong Hàng hóa không đổi.':l.catalogVnd===null?'Chưa có '+priceLabel.toLowerCase()+' trong Hàng hóa. Vui lòng nhập đơn giá.':'Nhập đơn giá hoặc lấy lại '+priceLabel.toLowerCase()+' từ Hàng hóa.'}</small>}
 <button type="button" disabled={busy} onClick={()=>void reloadCatalogPrice(l)}>Lấy lại {priceLabel.toLowerCase()}</button>
 </div>}<p>Thành tiền dự kiến: {l.unitPrice&&rate?money(amount(l,rate)):'—'}</p><button type="button" disabled={lines.length===1} onClick={()=>setLines(v=>v.filter((_,j)=>j!==i))}>Bỏ dòng</button></fieldset>)}<button type="button" disabled={lines.length>=500} onClick={()=>setLines(v=>[...v,blank()])}>+ Thêm dòng</button><p>Tổng tiền hàng dự kiến: {rate&&lines.every(l=>l.unitPrice)?money(lines.reduce((s,l)=>s+amount(l,rate),0)):'—'}</p><button disabled={busy}>{editingId?'Lưu thay đổi':'Lưu đơn nháp'}</button> <button type="button" disabled={busy} onClick={()=>{setOpen(false);setEditingId('')}}>Hủy</button></form></CatalogDialog>}
 <div className="module-filters">
  <div className="module-tabs" role="group" aria-label="Trạng thái đơn">
   {orderStates.map(([key,label])=><button key={key} type="button" aria-pressed={status===key} onClick={()=>setStatus(key)}>{label}</button>)}
  </div>
  <div className="module-date-filters">
   <label>Từ ngày ghi nhận<input type="date" value={dateFrom} max={dateTo||undefined} onChange={e=>setDateFrom(e.target.value)}/></label>
   <label>Đến ngày ghi nhận<input type="date" value={dateTo} min={dateFrom||undefined} onChange={e=>setDateTo(e.target.value)}/></label>
   {(dateFrom||dateTo)&&<button type="button" onClick={()=>{setDateFrom('');setDateTo('')}}>Bỏ lọc ngày</button>}
  </div>
 </div>
 <div className="table-scroll"><table className="workspace-table"><thead><tr><th>Mã đơn</th><th>Đối tác</th><th>Ngoại tệ</th>{local&&<th>Thuế đơn hàng (VNĐ)</th>}<th>Tổng thanh toán (VNĐ)</th><th>Trạng thái</th><th>Ngày ghi nhận</th><th>Thao tác</th></tr></thead><tbody>{visible.map(o=><tr key={o.id}><td>{o.code}</td><td>{o.partner.name}</td><td>{o.currency}</td>{local&&<td>{formatOrderMoney(o.totals.orderTaxAmount)}</td>}<td><details><summary>{formatOrderMoney(o.totals.payableTotal)}</summary><dl>{orderSummary(o).map(([label,value,note],i)=><div key={i}><dt>{label}</dt><dd>{formatOrderMoney(value)}{note&&' · '+note}</dd></div>)}</dl></details></td><td><span className="module-pill" data-state={o.status}>{orderStates.find(([key])=>key===o.status)?.[1]??o.status}</span></td><td>{o.recognizedAt?new Date(o.recognizedAt).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—'}</td><td><details className="order-action-menu"><summary aria-label={'Thao tác với đơn '+o.code}>Thao tác <span aria-hidden="true">▾</span></summary><div className="order-action-items">{roles.includes('ADMIN')&&o.status==='COMPLETED'&&<button type="button" disabled={busy} onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setReopenOrder(o);setReopenReason('');setReopenError('')}}>Mở lại đơn đã chốt</button>}{canWrite&&o.status==='DRAFT'&&<button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');startEdit(o)}}>Sửa đơn nháp</button>}{(roles.includes('ADMIN')||(canWrite&&o.status==='DRAFT'))&&<button type="button" disabled={busy} onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');void deleteDraft(o)}}>{o.status==='DRAFT'?'Xóa đơn nháp':'Xóa đơn'}</button>}{canEditFinancials&&o.status!=='CANCELLED'&&<button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setOpen(false);setFinancialOrder(o);window.scrollTo({top:0,behavior:'smooth'})}}>Thuế và khoản cộng</button>}{canWrite&&['DRAFT','TRANSIT'].includes(o.status)&&<button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setCompletion(o.id);setRecognition(today);setCompletionError('');setError('')}}>Hoàn tất</button>}{roles.includes('ADMIN')&&onStock&&['DRAFT','TRANSIT'].includes(o.status)&&<button type="button" onClick={()=>onStock(o.id)}>
 {inbound?'Ghi phiếu nhập kho':'Ghi phiếu xuất kho'}
 </button>}<button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');print(o)}}>In đơn / PDF</button>{!inbound&&o.status!=='CANCELLED'&&<button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setQuotationId(o.id)}}>In báo giá</button>}</div></details></td></tr>)}</tbody></table>{!visible.length&&<p className="workspace-empty">Không có đơn phù hợp trên trang này.</p>}</div>
 <div className="module-pagination"><span>Hiển thị {visible.length} / {rows.length} đơn trên trang {page}</span><div>
  <button type="button" disabled={page===1} onClick={()=>setPage(v=>v-1)}>Trước</button>
  <button type="button" disabled={rows.length<50} onClick={()=>setPage(v=>v+1)}>Sau</button>
 </div></div>{completion&&<CatalogDialog title={"Hoàn tất đơn "+(rows.find(o=>o.id===completion)?.code??"")} busy={busy} onClose={()=>setCompletion('')}><form onSubmit={complete}><p>Hoàn tất đơn {rows.find(o=>o.id===completion)?.code}. Chỉ xác nhận sau khi ghi sổ đủ hàng tại Nhập xuất kho.</p>{completionError&&<p role="alert" style={{whiteSpace:'pre-line'}}>{completionError}</p>}<label>Ngày ghi nhận<input required type="date" max={today} value={recognition} onChange={e=>{setRecognition(e.target.value);setCompletionError('')}}/></label><button disabled={busy}>Xác nhận hoàn tất</button> <button type="button" disabled={busy} onClick={()=>setCompletion('')}>Hủy</button></form></CatalogDialog>}<p>Trang {page} · Đơn nháp chưa ghi nhận doanh thu hoặc công nợ. Tồn kho thay đổi theo phiếu đã ghi sổ.</p></div>
}
