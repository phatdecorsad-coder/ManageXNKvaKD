'use client';
import ModuleSearch from './module-search';
import {useState,useEffect,useRef,type FormEvent} from 'react';
import {login,products,request} from './api-client';
import {csv,excel} from './export-data';
import CatalogDialog from './catalog-dialog';
import ProductFields,{productInput} from './product-fields';
import {labels as tradeLabels,type Direction} from './trade-direction';
import ProductImport from './product-import';
import Partners from './partners';
import Orders from './orders';
import Costing from './costing';
import Shipping from './shipping';
import Inventory from './inventory';
import Debts from './debts';
import Expenses from './expenses';
import Profit from './profit';
import Dashboard from './dashboard';
import CommunityChat from './community-chat';
import Cash from './cash';
import Periods from './periods';
import System from './system';
import Office,{officeHref,officeModuleLabel} from './office';
import {EmployeeAttendanceLink,OwnProfilePage} from './employee-profile';
import CompanyLinks from './company-links';
import AccountAuth from './account-auth';
import OfficeNotifications from './office-notifications';
const groups=[['Tổng quan','Dashboard','Chat cộng đồng'],['Danh mục','Hàng hóa','Nhà cung cấp','Khách hàng'],['Thương mại','Nhập khẩu','Nhập nội địa','Xuất khẩu','Bán hàng nội địa','Logistics','Thuế NK','Giá vốn','Vận chuyển','Chứng từ'],['Kho hàng','Nhập xuất kho','Tồn kho'],['Tài chính','Phải trả','Phải thu','Chi phí vận hành','Lợi nhuận','Quỹ tiền và ngân hàng','Khóa kỳ kế toán'],['Văn phòng','Quản lý văn phòng','Giấy tờ công ty'],['Hệ thống','Cài đặt','Tài khoản','Nhật ký','Đổi mật khẩu','Hướng dẫn']];
const icons:Record<string,string>={'Dashboard':'▦','Hàng hóa':'▣','Nhà cung cấp':'◇','Khách hàng':'◎','Nhập khẩu':'↓','Nhập nội địa':'↓','Xuất khẩu':'↑','Bán hàng nội địa':'▤','Logistics':'↔','Thuế NK':'%','Giá vốn':'₫','Vận chuyển':'⇢','Chứng từ':'▧','Nhập xuất kho':'⇄','Tồn kho':'▥','Phải trả':'−','Phải thu':'+','Chi phí vận hành':'₫','Lợi nhuận':'↗','Cài đặt':'⚙','Tài khoản':'◎','Nhật ký':'≡','Đổi mật khẩu':'◇','Hướng dẫn':'?'};
const catalogColumns=[['image','Ảnh',84],['sku','SKU',150],['name','Tên hàng',320],['category','Nhóm',150],['hsCode','Mã HS',120],['origin','Xuất xứ',120],['unit','ĐVT',85],['minimumStock','Tồn tối thiểu',120],['stockQuantity','Số lượng tồn thực tế',150],['purchasePrice','Giá nhập',145],['salePrice','Giá bán',145],['margin','Lợi nhuận gộp dự kiến',170]] as const;
const roleLabels:Record<string,string>={ADMIN:'Quản trị viên',DIRECTOR:'Giám đốc',ACCOUNTANT:'Kế toán',WAREHOUSE:'Nhân viên kho',SALES:'Kinh doanh',TRADE:'Xuất nhập khẩu'};
export default function Home(){
 const [page,setPage]=useState('Dashboard'),[dark,setDark]=useState(true),[open,setOpen]=useState(false);
 useEffect(()=>{if(window.localStorage.getItem('pdc-theme')==='light')setDark(false)},[]);
 function toggleTheme(){
  const next=!dark;
  setDark(next);window.localStorage.setItem('pdc-theme',next?'dark':'light');
 }
 const navbar = useRef<HTMLElement>(null);
 const officePage = page==='Quản lý văn phòng';
 const [officeSection,setOfficeSection]=useState('');
 const [stockOrder,setStockOrder]=useState<{id:string;direction:Direction}|undefined>();
 const tradeDirection=(Object.keys(tradeLabels) as Direction[]).find(direction=>tradeLabels[direction]===page);
 const [attendanceLink,setAttendanceLink]=useState<{memberId:string;departmentId:string}|null>(null);
 useEffect(()=>{
  const query=new URLSearchParams(window.location.search);
  function restoreOffice(){
   const section=new URLSearchParams(window.location.search).get('office');
   setOfficeSection(section??'');
   if(section!==null)setPage('Quản lý văn phòng');
   else if(!window.location.search)setPage('Dashboard');
  }
  if(query.has('office'))restoreOffice();
  window.addEventListener('popstate',restoreOffice);
  const memberId=query.get('attendance'),departmentId=query.get('department');
  if(memberId&&departmentId&&memberId.length<=120&&departmentId.length<=120){
   setAttendanceLink({memberId,departmentId});setPage('Bảng chấm công nhân viên');
  }
  return()=>window.removeEventListener('popstate',restoreOffice);
 },[]);
 const [session,setSession]=useState<{token:string;role:string;roles?:string[];mustChangePassword?:boolean}|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[search,setSearch]=useState(''),[index,setIndex]=useState(1),[data,setData]=useState<Awaited<ReturnType<typeof products>>|null>(null);
 const signedIn = !!session && !session.mustChangePassword;
 useEffect(()=>{
  const header=navbar.current;
  if(!officePage||!header) return;
  const main=header.parentElement;
  const update=()=>main?.style.setProperty('--workspace-navbar-height',header.getBoundingClientRect().height+'px');
  update();
  const observer=new ResizeObserver(update);
  observer.observe(header);
  return ()=>{observer.disconnect();main?.style.removeProperty('--workspace-navbar-height');};
 },[officePage, signedIn]);
 const [visibleCols,setVisibleCols]=useState<string[]>(['image','sku','name','category','unit','stockQuantity','purchasePrice','salePrice','margin']);
 const roles=session?.roles??(session?[session.role]:[]);
 const roleNames=roles.map(r=>roleLabels[r]??r).join(" · ");
 const canReadStock=['ADMIN','DIRECTOR','ACCOUNTANT','WAREHOUSE','TRADE'].some(r=>roles.includes(r));
 const availableColumns=catalogColumns.filter(([key])=>
  (key!=='stockQuantity'||canReadStock)&&
  (!['purchasePrice','margin'].includes(key)||['ADMIN','DIRECTOR','ACCOUNTANT'].some(r=>roles.includes(r))));
 const columns=availableColumns.filter(([key])=>visibleCols.includes(key));
 const columnWidth=columns.reduce((sum,column)=>sum+column[2],0)+145;
 const [showPassword,setShowPassword]=useState(false);
 const [avatar,setAvatar]=useState(''),[profileRev,setProfileRev]=useState(0);
 useEffect(()=>{
  if(!session||session.mustChangePassword){setAvatar('');return;}
  let active=true;
  request<{profile:{avatar?:string}}>('office/me',session.token)
   .then(({profile})=>{if(active)setAvatar(profile.avatar??'')}).catch(()=>{if(active)setAvatar('')});
  return()=>{active=false};
 },[session,profileRev]);
 const [watermark,setWatermark]=useState('');
 const [logo,setLogo]=useState(''),[brandRev,setBrandRev]=useState(0);
 useEffect(()=>{let live=true;if(!session||session.mustChangePassword){setLogo('');return;}request<{value?:{logo?:string}}|null>('settings/company',session.token).then(v=>{if(live)setLogo(v?.value?.logo??'')}).catch(()=>{if(live)setLogo('')});return()=>{live=false}},[session,brandRev]);
 useEffect(()=>{
  if(!session||session.mustChangePassword){setWatermark('');return;}
  let live=true;
  request<{image:string}>('settings/sidebar-watermark',session.token).then(({image})=>{
   if(live)setWatermark(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)?image:'');
  }).catch(()=>{if(live)setWatermark('')});
  return()=>{live=false};
 },[session,brandRev]);
 const [editing,setEditing]=useState<string|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),[saving,setSaving]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{if(!session||session.mustChangePassword)return;let active=true;setError('');setData(null);const task=page==='Hàng hóa'?products(session.token,search,index,true,undefined,canReadStock).then(v=>{if(active)setData(v)}):Promise.resolve();task.catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[session,page,search,index,refresh,canReadStock]);
 async function updateImage(id:string,file:File|null){if(!session)return;setSaving(true);setError('');try{let image:string|null=null;if(file){if(!['image/jpeg','image/png'].includes(file.type)||file.size>10485760)throw new Error('Chọn PNG/JPEG tối đa 10 MB');const bitmap=await createImageBitmap(file);try{const canvas=document.createElement('canvas'),ratio=Math.min(1,640/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Không thể xử lý ảnh');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);image=canvas.toDataURL('image/jpeg',0.75);if(image.length>350000)throw new Error('Ảnh sau nén vượt giới hạn');}finally{bitmap.close()}}await request('products/'+id+'/image',session.token,{image},'PUT');setRefresh(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Lỗi cập nhật ảnh')}finally{setSaving(false)}}
 async function exportCatalog(format:'csv'|'xlsx'){if(!session)return;setBusy(true);setError('');try{const first=await products(session.token,search,1,false);const items=[...first.items];for(let p=2;p<=Math.ceil(first.total/first.size);p++){if(p>200)throw new Error('Vượt giới hạn xuất 10.000 sản phẩm');items.push(...(await products(session.token,search,p,false)).items);}const keys=['sku','name','category','hsCode','origin','unit','minimumStock'];const rows=[['SKU','Tên hàng','Nhóm','Mã HS','Xuất xứ','ĐVT','Tồn tối thiểu'],...items.map(item=>keys.map(k=>String((item as unknown as Record<string,unknown>)[k]??'')))];if(format==='csv')csv('PHAT-DECORS-Hang-hoa',rows);else await excel('PHAT-DECORS-Hang-hoa',rows);}catch(e){setError(e instanceof Error?e.message:'Lỗi xuất dữ liệu')}finally{setBusy(false)}}
 async function saveProduct(e:FormEvent){e.preventDefault();if(!session||saving)return;setSaving(true);setError('');try{const input=productInput(draft);
 await request('products'+(editing?'/'+editing:''),session.token,input,editing?'PUT':'POST',true);setEditing(null);setDraft({});setRefresh(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Không thể lưu')}finally{setSaving(false)}}
 async function signIn(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{setSession(await login(email,password));setPassword('');setShowPassword(false)}catch(e){setError(e instanceof Error?e.message:'Đăng nhập thất bại')}finally{setBusy(false)}}
 function openOffice(section:string){
  const url=officeHref(section);
  if(window.location.search!==url)window.history.pushState(null,'',url);
  setPage('Quản lý văn phòng');setOfficeSection(section);setOpen(false);
  window.scrollTo(0,0);
 }
 function navigate(item:string){
  if(item==='Quản lý văn phòng'){openOffice('');return;}
  if(new URLSearchParams(window.location.search).has('office'))window.history.pushState(null,'',window.location.pathname);
  setPage(item);setStockOrder(undefined);setOpen(false);setDraft({});setEditing(null);
  setOfficeSection('');
 }
 function goToAttendance(){openOffice('attendance');}
 if(!session||session.mustChangePassword)return <AccountAuth session={session} onSession={setSession}/>;

 return <div className={'shell'+(dark?' dark':'')}>
 {open&&<button className="mobile-overlay" aria-label="Đóng menu" onClick={()=>setOpen(false)}/>}
 <aside aria-label="Điều hướng chính" id="main-navigation" className={open?'sidebar open':'sidebar'}
  style={watermark?({'--sidebar-image':`url("${watermark}")`} as React.CSSProperties):undefined}><div className="brand">{logo&&/^data:image\/(png|jpeg);base64,/.test(logo)&&<img src={logo} alt="Logo doanh nghiệp" style={{display:"block",width:"100%",maxHeight:90,objectFit:"contain",background:"#fff",borderRadius:6,marginBottom:0}}/>}{!(logo&&/^data:image\/(png|jpeg);base64,/.test(logo))&&<><span className="company-wordmark">PHAT DECORS</span><small>SMART LIVING · SMART ENERGY</small></>}</div>{groups.map(([group,...items])=><section key={group}><h3>{group}</h3>{items.map(item=><button key={item} aria-current={page===item?'page':undefined} className={page===item?'active':''} onClick={()=>navigate(item)}><span className="nav-icon" aria-hidden="true">{icons[item]??'·'}</span>{item}</button>)}</section>)}</aside>
 <main className={officePage?"workspace-office":undefined}><header ref={navbar} className="workspace-navbar"><button className="menu" onClick={()=>setOpen(!open)} aria-label="Menu" aria-expanded={open}>☰</button><button type="button" className="navbar-brand" aria-label="Về tổng quan" onClick={()=>navigate('Dashboard')}><span className="company-wordmark">PHAT DECORS</span></button>
 <ModuleSearch groups={groups} onNavigate={item=>{navigate(item);window.scrollTo(0,0)}}/>
 <div className="navbar-account"><OfficeNotifications key={session.token} token={session.token}/>
 <button type="button" className="navbar-icon" onClick={toggleTheme} aria-label={dark?'Giao diện sáng':'Giao diện tối'} title={dark?'Giao diện sáng':'Giao diện tối'}>
  <span aria-hidden="true">{dark?'☀':'☾'}</span>
 </button>
 <button type="button" className="navbar-icon" aria-label="Đăng xuất" title="Đăng xuất" onClick={()=>{setSession(null);setData(null);setError('');setPage('Dashboard');setOfficeSection('');if(new URLSearchParams(window.location.search).has('office'))window.history.replaceState(null,'',window.location.pathname);setOpen(false);setDraft({});setEditing(null);setSearch('');setIndex(1)}}>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M11 5H5v14h6M10 12h10m-4-4 4 4-4 4"/></svg>
 </button>
 <button type="button" className="account-profile-trigger" aria-label="Hồ sơ cá nhân" onClick={()=>navigate('Hồ sơ cá nhân')}>
  {avatar?<img src={avatar} alt=""/>:<span className="account-profile-initial" aria-hidden="true">PD</span>}
  <span><strong>Hồ sơ cá nhân</strong><small title={roleNames}>{roleNames}</small></span>
 </button></div></header>
 <article><div className="heading"><div><p className="eyebrow"><span className="company-wordmark">PHAT DECORS</span> / {page}</p><h1>{page==='Dashboard'?'Tổng quan kinh doanh':officePage?officeModuleLabel(officeSection):page}</h1>
 {tradeDirection&&<p className="module-description">Quản lý đơn {page.toLocaleLowerCase('vi-VN')} và theo dõi tình trạng ghi nhận.</p>}
 </div><div className="heading-actions">{page==='Hàng hóa'&&roles.includes('ADMIN')&&<button type="button" className="module-primary" onClick={()=>{setEditing(null);setDraft({sku:'',name:''})}}>+ Thêm hàng hóa</button>}<span className="status" title={roleNames}>{roleNames}</span></div></div>{error&&<p role="alert">{error}</p>}{page==='Chat cộng đồng'?<CommunityChat key={session.token} token={session.token}/>:page==='Dashboard'?<Dashboard token={session.token} roles={roles} navigate={navigate}/>:page==='Hàng hóa'?<div className="panel catalog-panel catalog-layout">{roles.includes('ADMIN')&&<>{'sku' in draft&&<CatalogDialog title={editing?'Sửa hàng hóa':'Thêm hàng hóa'} busy={saving} onClose={()=>{setDraft({});setEditing(null);setError('')}}><form onSubmit={saveProduct}>{error&&<p role="alert">{error}</p>}<ProductFields draft={draft} change={(key,value)=>setDraft(v=>({...v,[key]:value}))}/><button disabled={saving}>{saving?'Đang lưu…':'Lưu hàng hóa'}</button> <button type="button" disabled={saving} onClick={()=>{setDraft({});setEditing(null);setError('')}}>Hủy</button></form></CatalogDialog>}</>}<div className="module-toolbar"><button type="button" disabled={busy} onClick={()=>void exportCatalog('csv')}>Xuất CSV danh mục</button><button type="button" disabled={busy} onClick={()=>void exportCatalog('xlsx')}>Xuất Excel danh mục</button>{roles.includes('ADMIN')&&<ProductImport token={session.token} onDone={()=>setRefresh(v=>v+1)}/>}</div><div className="module-toolbar"><input className="module-search" aria-label="Tìm hàng hóa" placeholder="Tìm SKU, tên hàng" value={search} onChange={e=>{setSearch(e.target.value);setIndex(1)}}/><div className="catalog-column-picker" aria-label="Cột hiển thị">{availableColumns.map(([k,label])=><button type="button" key={k} aria-pressed={visibleCols.includes(k)} onClick={()=>setVisibleCols(v=>v.includes(k)?v.filter(x=>x!==k):[...v,k])}>{visibleCols.includes(k)?'✓ ':''}{label}</button>)}</div></div><div className="table-scroll catalog-scroll" tabIndex={0} aria-label="Danh sách hàng hóa"><table className="catalog-table product-table workspace-table"><colgroup>{columns.map(([k,,w])=><col key={k} style={{width:100*w/columnWidth+'%'}}/>)}<col style={{width:100*145/columnWidth+'%'}}/></colgroup><thead><tr>{columns.map(([k,label])=><th key={k} title={k==='stockQuantity'?'Tổng tồn theo sổ của tất cả các kho, tính từ phiếu đã ghi sổ':undefined}>{label}</th>)}<th>Thao tác</th></tr></thead><tbody>{data?.items.map(p=><tr key={p.id}>{columns.map(([k,label])=>{const v=(p as unknown as Record<string,unknown>)[k];return <td key={k} data-label={label} className={'catalog-'+(k==='sku'?'code':k)}>{k==='image'?(p.imageUrl&&/^data:image\/(jpeg|png);base64,/.test(p.imageUrl)?<ProductImagePreview src={p.imageUrl} name={p.name} sku={p.sku}/>:'—'):v==null||v===''?'—':k==='stockQuantity'?Number(v).toLocaleString('vi-VN',{maximumFractionDigits:4}):['purchasePrice','salePrice','margin'].includes(k)?Number(v).toLocaleString('vi-VN')+' đ':String(v)}</td>})}<td data-label="Thao tác" className="catalog-actions">{roles.includes('ADMIN')?<><select aria-label={'Thao tác hàng hóa '+p.sku} value="" disabled={saving} onChange={e=>{const action=e.currentTarget.value;const cell=e.currentTarget.closest('td');if(action==='edit'){setEditing(p.id);const fields=p as unknown as Record<string,unknown>;setDraft(Object.fromEntries(['sku','name','category','hsCode','origin','unit','minimumStock','purchasePrice','salePrice'].map(k=>[k,String(fields[k]??'')])))}else if(action==='image'){cell?.querySelector<HTMLInputElement>('input[type=file]')?.click()}else if(action==='delete'&&window.confirm('Xóa ảnh sản phẩm?')){void updateImage(p.id,null)}}}><option value="">Thao tác</option><option value="edit">Sửa hàng hóa</option><option value="image">{p.imageUrl?'Thay đổi ảnh':'Thêm ảnh'}</option>{p.imageUrl&&<option value="delete">Xóa ảnh</option>}</select><input hidden style={{display:'none'}} type="file" accept="image/png,image/jpeg" disabled={saving} onChange={e=>{const f=e.target.files?.[0];if(f)void updateImage(p.id,f);e.target.value=''}}/></>:'—'}</td></tr>)}</tbody></table></div><div className="module-pagination"><span>{data?.total??'—'} sản phẩm · Trang {index}{data?' / '+Math.max(1,Math.ceil(data.total/data.size)):''}</span><div><button type="button" disabled={index===1} onClick={()=>setIndex(index-1)}>Trước</button> <button type="button" disabled={!data||index*data.size>=data.total} onClick={()=>setIndex(index+1)}>Sau</button></div></div></div>:page==='Nhà cung cấp'||page==='Khách hàng'?<Partners key={page} token={session.token} roles={roles} kind={page==='Nhà cung cấp'?'supplier':'customer'}/>:tradeDirection?<Orders key={page} token={session.token} roles={roles} direction={tradeDirection}
  onStock={id=>{setStockOrder({id,direction:tradeDirection});setPage('Nhập xuất kho')}}/>:['Logistics','Thuế NK','Giá vốn'].includes(page)?<Costing key={page} token={session.token} roles={roles} mode={page}/>:['Vận chuyển','Chứng từ'].includes(page)?<Shipping key={page} token={session.token} roles={roles} mode={page}/>:['Nhập xuất kho','Tồn kho'].includes(page)?<Inventory key={page} token={session.token} roles={roles} mode={page} stockOrder={stockOrder}/>:['Phải thu','Phải trả'].includes(page)?<Debts key={page} token={session.token} roles={roles} mode={page}/>:page==='Chi phí vận hành'?<Expenses token={session.token} roles={roles}/>:page==='Quỹ tiền và ngân hàng'?<Cash token={session.token} roles={roles}/>:page==='Khóa kỳ kế toán'?<Periods token={session.token} roles={roles}/>:page==='Lợi nhuận'?<Profit token={session.token} roles={roles}/>:page==='Quản lý văn phòng'?<Office section={officeSection} onNavigate={openOffice} token={session.token} roles={roles}/>:page==='Bảng chấm công nhân viên'&&attendanceLink?<EmployeeAttendanceLink token={session.token} {...attendanceLink}/>:page==='Hồ sơ cá nhân'?<OwnProfilePage admin={roles.includes('ADMIN')} token={session.token} onSaved={()=>setProfileRev(v=>v+1)}/>:page==='Giấy tờ công ty'?<CompanyLinks key={session.token} token={session.token} admin={roles.includes('ADMIN')}/>:<System key={page} token={session.token} roles={roles} mode={page} onCompanySaved={()=>setBrandRev(v=>v+1)}/>}
 </article></main>
 <nav className="bottom-navigation" aria-label="Điều hướng điện thoại và máy tính bảng">
  <button type="button" aria-current={page==='Dashboard'?'page':undefined} onClick={()=>navigate('Dashboard')}>
   <span aria-hidden="true">▦</span>Tổng quan
  </button>
  <button type="button" aria-expanded={open} aria-controls="main-navigation" onClick={()=>setOpen(value=>!value)}>
   <span aria-hidden="true">☰</span>Menu
  </button>
  <button type="button" className="bottom-camera" aria-label="Mở chấm công" onClick={goToAttendance}>
   <span className="camera-icon" aria-hidden="true"><span/></span>Chấm công
  </button>
  <button type="button" aria-current={page==='Quản lý văn phòng'&&!officeSection?'page':undefined} onClick={()=>navigate('Quản lý văn phòng')}>
   <span aria-hidden="true">▤</span>Văn phòng
  </button>
  <button type="button" aria-current={page==='Hồ sơ cá nhân'?'page':undefined} onClick={()=>navigate('Hồ sơ cá nhân')}>
   <span aria-hidden="true">◎</span>Hồ sơ
  </button>
 </nav>
 </div>
}

function ProductImagePreview({src,name,sku}:{src:string;name:string;sku:string}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [hover,H]=useState<{left:number;top:number}|null>(null);
 useEffect(()=>{const clear=()=>H(null);window.addEventListener('scroll',clear,true);window.addEventListener('resize',clear);return()=>{window.removeEventListener('scroll',clear,true);window.removeEventListener('resize',clear)}},[]);
 return <><button type="button" aria-label={'Phóng to ảnh '+name} className="catalog-thumbnail" onPointerEnter={e=>{if(e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect();const w=Math.min(300,window.innerWidth-24);H({left:Math.max(12,Math.min(window.innerWidth-w-12,r.right+12)),top:Math.max(12,Math.min(window.innerHeight-w-12,r.top))})}} onPointerLeave={()=>H(null)} onClick={()=>{H(null);dialog.current?.showModal()}}><img src={src} alt={name} width={56} height={56} loading="lazy"/></button>{hover&&<div aria-hidden="true" style={{position:'fixed',left:hover.left,top:hover.top,width:'min(300px,calc(100vw - 24px))',height:'min(300px,calc(100vw - 24px))',zIndex:1000,pointerEvents:'none',background:'white',border:'1px solid #dce3eb',borderRadius:12,padding:10,boxShadow:'0 12px 40px #0003'}}><img src={src} alt="" style={{width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',objectFit:'contain'}}/></div>}<dialog ref={dialog} aria-label={'Ảnh sản phẩm '+name} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}} style={{width:'min(760px,94vw)',maxHeight:'90dvh',padding:0,border:'1px solid var(--border)',borderRadius:16,background:'var(--panel)',color:'var(--ink)',overflow:'auto'}}><div style={{padding:16}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'start',gap:12}}><div><strong>{name}</strong><p>SKU: {sku}</p></div><button type="button" aria-label="Đóng ảnh" onClick={()=>dialog.current?.close()}>✕</button></div><img src={src} alt={name} style={{display:'block',width:'100%',height:'min(65dvh,560px)',maxWidth:'none',maxHeight:'none',objectFit:'contain',background:'white',borderRadius:10}}/></div></dialog></>
}
