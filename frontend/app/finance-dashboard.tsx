'use client';

import {useEffect,useState,type CSSProperties} from 'react';
import {request} from './api-client';
import styles from './finance-dashboard.module.css';

type Mode='month'|'quarter'|'year'|'custom';
type Source={source:string;amount:string};
type Day={day:string;balance:string;received:string;spent:string};
type Month={month:string;start:string;end:string;inflow:string;outflow:string;net:string;inflowSources:Source[];outflowSources:Source[]};
const modes: [Mode,string][]=[['month','Tháng này'],['quarter','Quý này'],['year','Năm nay'],['custom','Tùy chỉnh']];
const colors=['#117f78','#da773c','#5c66a8','#316e9c','#af5674','#927b33','#6c7b94'];
const labels:Record<string,string>={PAYMENT:'Thanh toán đơn hàng',OPENING_PAYMENT:'Thanh toán công nợ đầu kỳ',EXPENSE:'Chi phí vận hành',SALARY:'Lương và điều chỉnh lương',MANUAL:'Phiếu thu, chi thủ công',IN:'Phiếu thu',OUT:'Phiếu chi'};
const money=(value:number)=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2}).format(value)+' đ';
const compact=(value:number)=>new Intl.NumberFormat('vi-VN',{notation:'compact',maximumFractionDigits:1}).format(value);
const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
function offset(month:string,delta:number){
 const [year,m]=month.split('-').map(Number);
 return new Date(Date.UTC(year,m-1+delta,1)).toISOString().slice(0,7);
}
const monthLabel=(month:string)=>month.slice(5)+'/'+month.slice(0,4);
const total=(rows:Month[],key:'inflow'|'outflow')=>rows.reduce((sum,row)=>sum+Number(row[key]),0);

function sources(rows:Month[],key:'inflowSources'|'outflowSources'){
 const grouped=new Map<string,number>();
 for(const row of rows)for(const entry of row[key]??[])grouped.set(entry.source,(grouped.get(entry.source)??0)+Number(entry.amount));
 return [...grouped].sort((a,b)=>b[1]-a[1]).map(([code,value])=>({label:labels[code]??code,value}));
}

function Ring({items}:{items:{label:string;value:number}[]}){
 const total=items.reduce((sum,item)=>sum+item.value,0);
 let start=0;
 const stops=items.map((item,index)=>{
  const end=start+100*item.value/total;
  const segment=colors[index%colors.length]+' '+start+'% '+end+'%';
  start=end;
  return segment;
 });
 return <div className={styles.ringLayout}>
  <div className={styles.ring} style={{background:total>0?'conic-gradient('+stops.join(',')+')':undefined}}>
   <div><small>Tổng giá trị</small><strong>{compact(total)}</strong></div>
  </div>
  {items.length?<ul className={styles.legend}>{items.map((item,index)=><li key={item.label}>
   <i style={{background:colors[index%colors.length]}}/><span>{item.label}</span><b>{money(item.value)}</b>
  </li>)}</ul>:<p className={styles.empty}>Chưa có giao dịch trong kỳ.</p>}
 </div>;
}

type Point={label:string;value:number};
function Trend({points,color}:{points:Point[];color:string}){
 const [active,setActive]=useState<number|null>(null);
 if(!points.length)return <p className={styles.empty}>Chưa có dữ liệu</p>;
 const selected=active!==null?points[active]:points.at(-1);
 const min=Math.min(0,...points.map(p=>p.value)),max=Math.max(min+1,...points.map(p=>p.value));
 const coordinates=points.map((point,index)=>({x:4+92*(points.length===1?0.5:index/(points.length-1)),y:7+86*(1-(point.value-min)/(max-min))}));
 return <>
  <div className={styles.chartNumber}><strong>{money(selected?.value??0)}</strong><span>{selected?.label}</span></div>
  <div className={styles.trend} style={{'--line':color} as CSSProperties}>
   <svg className={styles.plot} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <polyline points={coordinates.map(({x,y})=>x+','+y).join(' ')} vectorEffect="non-scaling-stroke"/>
   </svg>
   {coordinates.map(({x,y},index)=><button type="button" key={points[index].label}
    style={{left:x+'%',top:y+'%'}} title={points[index].label+' · '+money(points[index].value)}
    aria-label={points[index].label+' · '+money(points[index].value)} onClick={()=>setActive(index)} onFocus={()=>setActive(index)}/>)}
  </div>
  <div className={styles.axis}><span>{points[0].label}</span><span>{points.at(-1)?.label}</span></div>
 </>;
}

export default function FinanceDashboard({token,navigate}:{token:string;navigate:(page:string)=>void}){
 const today=currentMonth();
 const [mode,setMode]=useState<Mode>('month'),[from,setFrom]=useState(today),[to,setTo]=useState(today);
 const [revision,setRevision]=useState(0),[data,setData]=useState<Month[]>([]),[daily,setDaily]=useState<Day[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [highlight,setHighlight]=useState<string|null>(null);
 const first=mode==='custom'?from:mode==='quarter'?offset(today,-((Number(today.slice(5))-1)%3)):mode==='year'?today.slice(0,4)+'-01':today;
 const last=mode==='custom'?to:today;
 const valid=/^20\d{2}-(0[1-9]|1[0-2])$/.test(first)&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(last)&&first<=last&&last<=today&&last<=offset(first,11);
 const historyStart=valid?[first,offset(last,-5)].sort()[0]:'';
 const historyFirst=historyStart<'2000-01'?'2000-01':historyStart;
 const startYear=valid?Number(historyFirst.slice(0,4)):0;
 const endYear=valid?Number(last.slice(0,4)):0;
 useEffect(()=>{
  setData([]);setDaily([]);setError('');setHighlight(null);
  if(!valid){setLoading(false);return}
  let current=true;
  setLoading(true);
  const years=Array.from({length:endYear-startYear+1},(_,index)=>startYear+index);
  Promise.all([
   Promise.all(years.map(year=>request<{months:Month[]}>('cash/summary?year='+year,token))),
   first===last?request<{days:Day[]}>('cash/daily?month='+first,token):Promise.resolve({days:[]}),
  ])
   .then(([results,trend])=>{if(current){setData(results.flatMap(result=>result.months));setDaily(trend.days)}})
   .catch(reason=>{if(current)setError(reason instanceof Error?reason.message:'Không thể tải số liệu tài chính')})
   .finally(()=>{if(current)setLoading(false)});
  return()=>{current=false};
 },[token,first,last,valid,startYear,endYear,revision]);
 const selected=data.filter(row=>row.month>=first&&row.month<=last);
 const history=data.filter(row=>row.month>=historyFirst&&row.month<=last);
 const receipt=total(selected,'inflow'),expense=total(selected,'outflow');
 const metrics:{label:string;value:number;detail:string;icon:string;tone:string}[]=[
  {label:'Số dư cuối kỳ',value:Number(selected.at(-1)?.end??0),detail:'Tiền mặt và ngân hàng',icon:'◫',tone:'balance'},
  {label:'Tổng tiền thu',value:receipt,detail:'Theo giao dịch đã ghi sổ',icon:'↙',tone:'receive'},
  {label:'Tổng tiền chi',value:expense,detail:'Theo giao dịch đã ghi sổ',icon:'↗',tone:'expense'},
  {label:'Dòng tiền thuần',value:receipt-expense,detail:'Tiền thu trừ tiền chi',icon:'≋',tone:'net'},
 ];
 const max=Math.max(1,...history.flatMap(row=>[Number(row.inflow),Number(row.outflow)]));
 const bar=history.find(row=>row.month===highlight)??history.at(-1);
 const dailyPoints=(key:'balance'|'received'|'spent')=>daily.map(row=>({label:row.day.slice(8)+'/'+row.day.slice(5,7),value:Number(row[key])}));
 const balanceTrend=daily.length?dailyPoints('balance'):history.map(row=>({label:monthLabel(row.month),value:Number(row.end)}));
 const running=(key:'inflow'|'outflow')=>daily.length?dailyPoints(key==='inflow'?'received':'spent'):
  selected.map((row,index)=>({label:monthLabel(row.month),value:total(selected.slice(0,index+1),key)}));
 return <section className={styles.dashboard} aria-label="Tổng quan tài chính">
  <div className={styles.intro}>
   <div><h2>Tổng quan tài chính</h2><p>Số liệu từ sổ quỹ · {valid?monthLabel(first)+(last!==first?' – '+monthLabel(last):''):'Chọn kỳ xem báo cáo'}</p></div>
   <div className={styles.filters}>
    <div className={styles.tabs} aria-label="Kỳ tài chính">{modes.map(([key,label])=><button key={key} type="button" aria-pressed={mode===key} onClick={()=>setMode(key)}>{label}</button>)}</div>
    <button className={styles.refresh} type="button" onClick={()=>setRevision(value=>value+1)}>Làm mới</button>
   </div>
  </div>
  {mode==='custom'&&<div className={styles.range}><label>Từ tháng<input type="month" min="2000-01" max={today} value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label>Đến tháng<input type="month" min="2000-01" max={today} value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
  {!valid&&<p role="alert">Chọn khoảng tối đa 12 tháng, kết thúc không muộn hơn tháng hiện tại.</p>}
  {error&&<p role="alert">{error}</p>}
  {loading&&<p role="status">Đang tải số liệu tài chính…</p>}
  <div className={styles.metrics}>{metrics.map(m=><button type="button" key={m.label} className={styles.metric} data-tone={m.tone} onClick={()=>navigate('Quỹ tiền và ngân hàng')}>
   <div><span>{m.label}</span><b aria-hidden="true">{m.icon}</b></div><strong>{selected.length?money(m.value):'—'}</strong><small>{m.detail}</small>
  </button>)}</div>
  {!!selected.length&&<>
   <h3 className={styles.sectionTitle}>Thu và chi</h3>
   <div className={styles.grid}>
    <article className={styles.card}><h4>Thu chi theo tháng</h4>
     <div className={styles.key}><span>● Tiền thu</span><span>● Tiền chi</span></div>
     <div className={styles.bars}>{history.map(row=><button type="button" key={row.month} onFocus={()=>setHighlight(row.month)} onClick={()=>setHighlight(row.month)}
      aria-label={monthLabel(row.month)+', thu '+money(Number(row.inflow))+', chi '+money(Number(row.outflow))} aria-pressed={bar?.month===row.month}>
      <span className={styles.barPair}><i style={{height:100*Number(row.inflow)/max+'%'}}/><i style={{height:100*Number(row.outflow)/max+'%'}}/></span><small>{row.month.slice(5)}</small>
     </button>)}</div>
     {bar&&<p className={styles.barCaption}>{monthLabel(bar.month)} · Thu {money(Number(bar.inflow))} · Chi {money(Number(bar.outflow))}</p>}
    </article>
    <article className={styles.card}><h4>Chi theo nguồn hạch toán</h4><Ring items={sources(selected,'outflowSources')}/></article>
    <article className={styles.card}><h4>Thu theo nguồn hạch toán</h4><Ring items={sources(selected,'inflowSources')}/></article>
   </div>
   <h3 className={styles.sectionTitle}>Xu hướng dòng tiền</h3>
   <div className={styles.grid}>
    <article className={styles.card}><h4>Số dư theo thời gian</h4><Trend key={first+last} points={balanceTrend} color="#316e9c"/></article>
    <article className={styles.card}><h4>Chi lũy kế trong kỳ</h4><Trend key={first+last} points={running('outflow')} color="#c35f38"/></article>
    <article className={styles.card}><h4>Thu lũy kế trong kỳ</h4><Trend key={first+last} points={running('inflow')} color="#117f78"/></article>
   </div>
   <p className={styles.footnote}>Tổng thu và chi loại trừ chuyển quỹ nội bộ. Số dư gồm số dư đầu kỳ, mở quỹ và các phát sinh đã ghi sổ.</p>
  </>}
 </section>;
}
