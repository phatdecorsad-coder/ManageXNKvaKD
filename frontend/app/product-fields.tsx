import {catalogPrice} from './catalog-price';

const fields=[
 ['sku','SKU'],['name','Tên hàng'],['category','Nhóm'],['hsCode','Mã HS'],['origin','Xuất xứ'],
 ['unit','ĐVT'],['minimumStock','Tồn tối thiểu'],['purchasePrice','Giá nhập (VND, chưa VAT)'],['salePrice','Giá bán (VND, chưa VAT)'],
] as const;

export function productInput(draft:Record<string,string>){
 const input={...draft};
 for(const field of ['purchasePrice','salePrice'])if(field in input)input[field]=catalogPrice(input[field]);
 return input;
}

export default function ProductFields({draft,change}:{draft:Record<string,string>;change:(key:string,value:string)=>void}){
 return <>{fields.map(([key,label])=><label key={key}>{label}<input required={key==='sku'||key==='name'}
  value={draft[key]??''} onChange={e=>change(key,e.target.value)}/></label>)}</>;
}
