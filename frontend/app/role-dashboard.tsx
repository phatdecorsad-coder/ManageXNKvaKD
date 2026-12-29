'use client';
import {useEffect,useState} from 'react';
import {products,request} from './api-client';
import styles from './role-dashboard.module.css';

const timeZone='Asia/Ho_Chi_Minh';
const clock=new Intl.DateTimeFormat('vi-VN',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const calendar=new Intl.DateTimeFormat('vi-VN',{timeZone,dateStyle:'full'});
const titles:Record<string,string>={WAREHOUSE:'Nhân viên kho',SALES:'Kinh doanh',TRADE:'Xuất nhập khẩu'};
const orderLinks={
 SALES:[['DOMESTIC','Bán hàng nội địa']],
 TRADE:[['IMPORT','Nhập khẩu'],['DOMESTIC_PURCHASE','Nhập nội địa'],['EXPORT','Xuất khẩu']],
} as const;

type Metric={destination:string;label:string;value:string|number|null};
type OrderFilter=keyof typeof orderLinks;

export default function RoleDashboard({token,roles,navigate}:{token:string;roles:readonly string[];navigate:(page:string)=>void}){
 const [now,setNow]=useState<Date|null>(null);
 const [metrics,setMetrics]=useState<Metric[]>([]);
 useEffect(()=>{
  setNow(new Date());
  const timer=window.setInterval(()=>setNow(new Date()),1000);
  return ()=>window.clearInterval(timer);
 },[]);
 useEffect(()=>{
  let active=true;
  setMetrics([]);
  function metric(destination:string,label:string,value:Promise<number>){
   return value.then(value=>({destination,label,value}),()=>({destination,label,value:null}));
  }
  const tasks=[metric('Hàng hóa','Mặt hàng trong danh mục',products(token,'',1,false).then(result=>result.total))];
  if(roles.includes('WAREHOUSE')){
   tasks.push(metric('Tồn kho','Kho hàng',request<unknown[]>('warehouses',token).then(rows=>rows.length)));
  }
  for(const role of roles)for(const [direction,destination] of orderLinks[role as OrderFilter]??[]){
   tasks.push(metric(destination,'Đơn gần đây · '+destination,request<unknown[]>('orders?direction='+direction+'&page=1',token).then(rows=>rows.length)));
  }
  Promise.all(tasks).then(rows=>{if(active)setMetrics(rows)});
  return ()=>{active=false};
 },[token,roles]);
 const shortcuts=['Quản lý văn phòng','Giấy tờ công ty',
  ...(roles.includes('WAREHOUSE')?['Nhập xuất kho']:[]),
  ...(roles.includes('SALES')?['Khách hàng']:[]),
  ...(roles.includes('TRADE')?['Nhà cung cấp','Vận chuyển','Chứng từ']:[]),
 ];
 return <div className="dashboard">
  <section className={styles.overview} aria-label="Tổng quan công việc">
   <div><h2>Tổng quan công việc</h2><p>{roles.map(r=>titles[r]).filter(Boolean).join(' · ')}</p></div>
   <div className={styles.clock}>
    <time dateTime={now?.toISOString()}>{now?clock.format(now):'—'}</time>
    {now&&<span>{calendar.format(now)} · Giờ Việt Nam</span>}
   </div>
  </section>
  <div className="metrics" aria-label="Chỉ số theo vai trò">{metrics.map(row=>
   <button type="button" className="panel dashboard-metric" key={row.destination} onClick={()=>navigate(row.destination)}>
    <span>{row.label}</span><strong>{row.value??'—'}</strong>
   </button>)}</div>
  <section className="panel"><h3>Truy cập nhanh</h3>
   <div className={styles.shortcuts}>{shortcuts.map(name=>
    <button key={name} type="button" onClick={()=>navigate(name)}>{name}</button>)}</div>
  </section>
 </div>;
}
