'use client';
import {useState} from 'react';
import {csv,excel} from './export-data';
type Cell=string|number|null|undefined;
export default function ExportButtons({name,rows,scope}:{name:string;rows:Cell[][];scope:string}){const [busy,B]=useState(false),[error,E]=useState('');async function run(format:string){B(true);E('');try{if(format==='csv')csv(name,rows);else await excel(name,rows)}catch(e){E(e instanceof Error?e.message:'Lỗi xuất dữ liệu')}finally{B(false)}}return <div className="export-toolbar"><button type="button" disabled={busy||rows.length<2} onClick={()=>void run('csv')}>Xuất CSV</button> <button type="button" disabled={busy||rows.length<2} onClick={()=>void run('xlsx')}>Xuất Excel</button><small> Phạm vi: {scope}</small>{error&&<p role="alert">{error}</p>}</div>}
