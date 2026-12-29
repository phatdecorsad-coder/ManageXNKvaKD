import {notifyAction} from './action-feedback';
import type {Direction} from './trade-direction';

const base = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/,'');
const silentActions=new Set(['office/attendance/check','office/notifications/read']);
function completionMessage(path:string,method:string){
 if(path==='office/attendance/check-in')return 'Đã ghi nhận giờ vào ca.';
 if(/^office\/attendance\/[^/]+\/check-out$/.test(path))return 'Đã ghi nhận giờ ra ca.';
 if(path==='office/attendance/supplement')return 'Đã gửi chấm công bổ sung.';
 if(path==='auth/login')return 'Bạn đã đăng nhập vào hệ thống.';
 if(method==='DELETE')return 'Yêu cầu xóa đã được xử lý.';
 return 'Hệ thống đã xử lý yêu cầu.';
}
export async function request<T>(path:string,token?:string,body?:unknown,method?:string,showValidationError=false,responseType?:'blob'):Promise<T>{
 const route=path.replace(/^\//,'');
 const verb=(method??(body===undefined?'GET':'POST')).toUpperCase();
 const announce=['POST','PUT','PATCH','DELETE'].includes(verb)&&!route.startsWith('community/')&&!silentActions.has(route.split('?')[0]);
 try{
  if(!base)throw new Error('Chưa cấu hình địa chỉ API');
  const binary=body instanceof Blob;
  const response=await fetch(base+'/api/'+route,{method:verb,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':binary?'application/octet-stream':'application/json'})},body:body===undefined?undefined:binary?body:JSON.stringify(body),cache:'no-store'})
   .catch(()=>{throw new Error('Không kết nối được với hệ thống. Hãy kiểm tra mạng và thử lại.')});
  if(!response.ok){
   if([400,404,409,413,422,503].includes(response.status)&&(announce||showValidationError||verb==='DELETE')){
    const detail=await response.json().catch(()=>null);
    if(typeof detail?.message==='string'&&detail.message.trim())throw new Error(detail.message);
   }
   throw new Error(response.status===401?'Phiên đăng nhập không hợp lệ hoặc đã hết hạn':response.status===403?'Bạn không có quyền truy cập':'Không thể xử lý yêu cầu ('+response.status+')');
  }
  const result: T=response.status===204?undefined as T:responseType==='blob'?await response.blob() as T:await response.json();
  if(announce)notifyAction('success',completionMessage(route,verb));
  return result;
 }catch(error){
  if(announce)notifyAction('error',error instanceof Error?error.message:'Không thể xử lý yêu cầu.');
  throw error;
 }
}
export const login=(email:string,password:string)=>request<{token:string;role:string;roles?:string[];mustChangePassword?:boolean}>('auth/login',undefined,{email,password});
export const products=(token:string,search='',page=1,includeImages=true,orderDirection?:Direction,includeStock=false)=>request<{items:{id:string;sku:string;name:string;category:string|null;unit:string|null;imageUrl?:string|null;orderPriceVnd?:string|null;stockQuantity?:string}[];total:number;page:number;size:number}>('products?search='+encodeURIComponent(search)+'&page='+page+'&images='+(includeImages?'1':'0')+(orderDirection?'&orderDirection='+orderDirection:'')+(includeStock?'&stock=1':''),token);
export const monthly=(token:string,month:string)=>request<Record<string,unknown>>('reports/monthly?month='+encodeURIComponent(month),token);
