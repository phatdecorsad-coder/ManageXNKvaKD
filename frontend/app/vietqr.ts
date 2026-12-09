function tlv(id:string,value:string){if(!/^[\x20-\x7e]*$/.test(value)||value.length>99)throw new Error('Dữ liệu QR không hợp lệ');return id+String(value.length).padStart(2,'0')+value;}
export function crc16(value:string){let crc=0xffff;for(const byte of new TextEncoder().encode(value)){crc^=byte<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?(crc<<1)^0x1021:crc<<1)&0xffff;}return crc.toString(16).toUpperCase().padStart(4,'0');}
export function vietqr(bin:string,account:string,amount:string,content:string){
 if(!/^9704\d{2}$/.test(bin)||!/^\d{6,34}$/.test(account))throw new Error('Mã BIN hoặc tài khoản không hợp lệ');
 if(!/^\d{1,12}(\.0{1,2})?$/.test(amount)||Number(amount)<=0)throw new Error('VietQR yêu cầu số tiền VND nguyên dương');
 if(!/^[A-Za-z0-9 ]{1,25}$/.test(content))throw new Error('Nội dung chuyển khoản tối đa 25 ký tự ASCII');
 const merchant=tlv('00','A000000727')+tlv('01',tlv('00',bin)+tlv('01',account))+tlv('02','QRIBFTTA');
 const payload=tlv('00','01')+tlv('01','12')+tlv('38',merchant)+tlv('53','704')+tlv('54',String(Number(amount)))+tlv('58','VN')+tlv('62',tlv('08',content))+'6304';
 return payload+crc16(payload);
}

export function bankAccountQR(bin:string,account:string){
 if(!/^9704\d{2}$/.test(bin)||!/^\d{6,34}$/.test(account))throw new Error('Mã BIN hoặc tài khoản không hợp lệ');
 const merchant=tlv('00','A000000727')+tlv('01',tlv('00',bin)+tlv('01',account))+tlv('02','QRIBFTTA');
 const payload=tlv('00','01')+tlv('01','11')+tlv('38',merchant)+tlv('53','704')+tlv('58','VN')+'6304';
 return payload+crc16(payload);
}
