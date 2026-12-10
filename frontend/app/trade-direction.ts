export type Direction='IMPORT'|'EXPORT'|'DOMESTIC'|'DOMESTIC_PURCHASE';
export const isPurchase=(direction:Direction)=>direction==='IMPORT'||direction==='DOMESTIC_PURCHASE';
export const labels:Record<Direction,string>={
 IMPORT:'Nhập khẩu',EXPORT:'Xuất khẩu',DOMESTIC:'Bán hàng nội địa',DOMESTIC_PURCHASE:'Nhập nội địa',
};
