'use client';
import {useState} from 'react';
const groups=[['Tổng quan','Dashboard'],['Danh mục','Hàng hóa','Nhà cung cấp','Khách hàng'],['Thương mại','Nhập khẩu','Xuất khẩu','Bán hàng nội địa','Logistics','Thuế NK','Giá vốn','Vận chuyển','Chứng từ'],['Kho hàng','Nhập xuất kho','Tồn kho'],['Tài chính','Phải trả','Phải thu','Chi phí vận hành','Lợi nhuận'],['Hệ thống','Cài đặt','Hướng dẫn']];
export default function Home(){
 const [page,setPage]=useState('Dashboard'),[dark,setDark]=useState(false),[open,setOpen]=useState(false);
 return <div className={'shell'+(dark?' dark':'')}>
 <aside className={open?'sidebar open':'sidebar'}><div className="brand">PHAT <b>DECORS</b><small>SMART LIVING · SMART ENERGY</small></div>{groups.map(([group,...items])=><section key={group}><h3>{group}</h3>{items.map(item=><button key={item} className={page===item?'active':''} onClick={()=>{setPage(item);setOpen(false)}}>{item}</button>)}</section>)}</aside>
 <main><header><button className="menu" onClick={()=>setOpen(!open)} aria-label="Menu">☰</button><span>Quản trị doanh nghiệp</span><button onClick={()=>setDark(!dark)}>{dark?'Giao diện sáng':'Giao diện tối'}</button></header>
 <article><div className="heading"><div><p className="eyebrow">PHAT DECORS / {page}</p><h1>{page==='Dashboard'?'Tổng quan kinh doanh':page}</h1></div><span className="status">Chưa kết nối API</span></div>
 {page==='Dashboard'?<><div className="metrics">{['Doanh thu thuần','Giá vốn hàng bán','Chi phí vận hành','Lợi nhuận trước thuế','Phải thu','Phải trả','Giá trị tồn kho','Lô hàng đang vận chuyển'].map(t=><div className="panel" key={t}><p>{t}</p><strong>—</strong><small>Chưa có dữ liệu kết nối</small></div>)}</div><div className="panel"><h2>Báo cáo kinh doanh</h2><p>Biểu đồ sẽ hiển thị sau khi API báo cáo được kết nối.</p></div></>:<div className="panel"><h2>{page}</h2><p>Phân hệ đang phát triển. Chưa có thao tác ghi dữ liệu.</p></div>}
 </article></main></div>
}
