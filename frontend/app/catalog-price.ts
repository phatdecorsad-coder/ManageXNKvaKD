export function catalogPrice(input:string){
 const text=input.trim();
 if(!text)return '';
 if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text))return text.replace(/\./g,'').replace(',','.');
 if(/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text))return text.replace(/,/g,'');
 if(/^\d+([.,]\d{1,2})?$/.test(text))return text.replace(',','.');
 throw new Error('Giá không hợp lệ. Ví dụ: 1.000.000 hoặc 1000000.');
}
