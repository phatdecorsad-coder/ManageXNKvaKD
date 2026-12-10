const base = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/,'');
export async function request<T>(path:string, token?:string, body?:unknown, method?:string,showValidationError=false):Promise<T>{
 if(!base) throw new Error('Chưa cấu hình địa chỉ API');
 const response=await fetch(base+'/api/'+path.replace(/^\//,''),{method:method??(body===undefined?'GET':'POST'),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 if(!response.ok&&((method==='DELETE'&&[404,409].includes(response.status))||(showValidationError&&[400,404,409].includes(response.status)))){
  const detail=await response.json().catch(()=>null);
  if(typeof detail?.message==='string'&&detail.message.trim())throw new Error(detail.message);
 }
 if(!response.ok) throw new Error(response.status===401?'Phiên đăng nhập không hợp lệ hoặc đã hết hạn':response.status===403?'Bạn không có quyền truy cập':'Không thể xử lý yêu cầu ('+response.status+')');
 return response.json() as Promise<T>;
}
export const login=(email:string,password:string)=>request<{token:string;role:string;mustChangePassword?:boolean}>('auth/login',undefined,{email,password});
export const products=(token:string,search='',page=1,includeImages=true,orderDirection?:'IMPORT'|'EXPORT'|'DOMESTIC_PURCHASE')=>request<{items:{id:string;sku:string;name:string;category:string|null;unit:string|null;imageUrl?:string|null;orderPriceVnd?:string|null}[];total:number;page:number;size:number}>('products?search='+encodeURIComponent(search)+'&page='+page+'&images='+(includeImages?'1':'0')+(orderDirection?'&orderDirection='+orderDirection:''),token);
export const monthly=(token:string,month:string)=>request<Record<string,unknown>>('reports/monthly?month='+encodeURIComponent(month),token);
