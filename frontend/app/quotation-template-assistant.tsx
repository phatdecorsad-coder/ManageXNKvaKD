'use client';
import {useState} from 'react';
import {request} from './api-client';
import {save} from './export-data';

type Format='docx'|'xlsx';
type Template={format:Format;file:File};
const templateLimit=50*1024*1024;
type Analysis={
 slots:{key:string;locator:string;marker?:string;hint?:string;suggested:string}[];
 options:{key:string;label:string}[];
 aiStatus:'ready'|'used'|'unavailable'|'failed';
 pdfEnabled:boolean;
};
function upload(template:Template,fields:Record<string,unknown>={}){
 const metadata=new TextEncoder().encode(JSON.stringify({format:template.format,...fields}));
 const prefix=new DataView(new ArrayBuffer(4));
 prefix.setUint32(0,metadata.byteLength);
 return new Blob([prefix.buffer,metadata,template.file],{type:'application/octet-stream'});
}

export default function QuotationTemplateAssistant({id,token,code}:{id:string;token:string;code:string}){
 const [template,setTemplate]=useState<Template|null>(null);
 const [analysis,setAnalysis]=useState<Analysis|null>(null);
 const [mapping,setMapping]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const path='orders/'+encodeURIComponent(id)+'/quotation-template/';
 async function inspect(file:File){
  setTemplate(null);setAnalysis(null);setMapping({});setError('');setBusy(true);
  try{
   const format=file.name.split('.').pop()?.toLowerCase();
   if((format!=='docx'&&format!=='xlsx')||file.size>templateLimit)throw new Error('Chọn mẫu DOCX hoặc XLSX tối đa 50 MiB.');
   const input:Template={format,file};
   const result=await request<Analysis>(path+'analyze',token,upload(input),'POST',true);
   setTemplate(input);setAnalysis(result);
   setMapping(Object.fromEntries(result.slots.filter(slot=>slot.suggested).map(slot=>[slot.key,slot.suggested])));
  }catch(error){setError(error instanceof Error?error.message:'Không nhận diện được mẫu.');}
  finally{setBusy(false);}
 }
 async function useAI(){
  if(!template)return;
  setBusy(true);setError('');
  try{
   const result=await request<Analysis>(path+'analyze',token,upload(template,{useAI:true}),'POST',true);
   setAnalysis(result);
   setMapping(current=>({...Object.fromEntries(result.slots.filter(slot=>slot.suggested).map(slot=>[slot.key,slot.suggested])),...current}));
  }catch(error){setError(error instanceof Error?error.message:'Không nhận diện được mẫu.');}
  finally{setBusy(false);}
 }
 async function exportFile(output:Format|'pdf'){
  if(!template)return;
  setBusy(true);setError('');
  try{
   const file=await request<Blob>(path+'generate',token,upload(template,{mappings:mapping,output}),'POST',true,'blob');
   save('Bao-gia-'+code.replace(/[^\p{L}\p{N}._-]/gu,'_')+'.'+output,file);
  }catch(error){setError(error instanceof Error?error.message:'Không thể xuất báo giá.');}
  finally{setBusy(false);}
 }
 const canExport=!!analysis&&analysis.slots.every(slot=>Object.hasOwn(mapping,slot.key));
 return <details className="panel">
  <summary>Trợ lý mẫu báo giá</summary>
  <p>Tải mẫu Word hoặc Excel tối đa 50 MiB. Đặt mã như {'{{customer}}'}, {'{{payable}}'} hoặc {'{{item1Name}}'} vào một ô Excel hoặc đoạn Word. Trợ lý cũng đọc vùng dấu chấm bôi vàng. Tệp xuất dùng dữ liệu báo giá đã lưu.</p>
  <label>Tệp mẫu báo giá<input type="file" accept=".docx,.xlsx" disabled={busy} onChange={event=>{
   const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void inspect(file);
  }}/></label>
  {error&&<p role="alert">{error}</p>}
  {analysis&&template&&<>
   {analysis.aiStatus==='unavailable'?<p>Đang dùng nhận diện theo mã và nhãn. Dịch vụ AI chưa được cấu hình.</p>:<>
    <p>Khi yêu cầu AI gợi ý, hệ thống gửi mã trường và đoạn nhãn cạnh trường tới dịch vụ AI.</p>
    <button type="button" disabled={busy} onClick={()=>void useAI()}>Gợi ý trường bằng AI</button>
    {analysis.aiStatus==='failed'&&<p role="status">Dịch vụ AI chưa phản hồi. Có thể chọn trường thủ công.</p>}
   </>}
   <div className="table-scroll"><table>
    <thead><tr><th>Vị trí trong mẫu</th><th>Dữ liệu điền</th></tr></thead>
    <tbody>{analysis.slots.map(slot=><tr key={slot.key}>
     <td>{slot.marker||slot.hint||slot.locator}<br/><small>{slot.locator}</small></td>
     <td><select aria-label={'Dữ liệu cho '+slot.locator} disabled={busy} value={mapping[slot.key]??'__choose'} onChange={event=>{
      const value=event.currentTarget.value;setMapping(current=>({...current,[slot.key]:value}));
     }}>
      <option value="__choose" disabled>Chọn trường</option>
      <option value="">Để trống</option>
      {analysis.options.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}
     </select></td>
    </tr>)}</tbody>
   </table></div>
   <p>Kiểm tra các trường ghép trước khi tải. Muốn xuất cả DOCX và XLSX, tải mẫu riêng của từng định dạng.</p>
   <button type="button" disabled={busy||!canExport} onClick={()=>void exportFile(template.format)}>Tải {template.format.toUpperCase()} theo mẫu</button>
   {analysis.pdfEnabled?<button type="button" disabled={busy||!canExport} onClick={()=>void exportFile('pdf')}>Tải PDF chuyển từ mẫu</button>:
    <p>Dịch vụ chuyển PDF từ mẫu tải lên chưa được cấu hình.</p>}
  </>}
 </details>;
}
