'use client';

import styles from './attendance-photo.module.css';

export type AttendancePosition={latitude:number;longitude:number;accuracy:number};

const timeZone='Asia/Ho_Chi_Minh';
const clock=new Intl.DateTimeFormat('vi-VN',{timeZone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('vi-VN',{timeZone,day:'2-digit',month:'2-digit',year:'numeric'});
const coordinates=({latitude,longitude,accuracy}:AttendancePosition)=>
 `${latitude.toFixed(6)}, ${longitude.toFixed(6)} · ±${Math.round(accuracy)} m`;

export function attendancePhoto(source:CanvasImageSource,width:number,height:number,position:AttendancePosition,capturedAt:number,out:boolean){
 const scale=Math.min(1,1280/Math.max(width,height));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(width*scale));
 canvas.height=Math.max(1,Math.round(height*scale));
 const context=canvas.getContext('2d');
 if(!context)throw new Error('Không thể xử lý ảnh');
 context.drawImage(source,0,0,canvas.width,canvas.height);

 const unit=Math.min(canvas.width,canvas.height)/650;
 context.save();
 context.scale(unit,unit);
 const x=14,y=canvas.height/unit-120;
 context.fillStyle='rgba(13,23,36,.88)';
 context.fillRect(x,y,320,106);
 context.fillStyle='#ff784b';
 context.fillRect(x,y,5,106);
 context.fillStyle='#fff';
 context.font='700 34px sans-serif';
 context.fillText(clock.format(capturedAt),x+16,y+37);
 context.font='600 17px sans-serif';
 context.fillText(date.format(capturedAt)+' · '+(out?'Chấm công ra':'Chấm công vào'),x+16,y+65);
 context.font='16px sans-serif';
 context.fillText(coordinates(position),x+16,y+90,290);
 context.restore();

 const data=canvas.toDataURL('image/jpeg',.8);
 if(data.length>2796200)throw new Error('Ảnh quá lớn');
 return data;
}

export default function AttendancePhotoPreview({photo,position,capturedAt}:{photo:string;position:AttendancePosition;capturedAt:number}){
 const {latitude,longitude}=position;
 const area=[longitude-.002,latitude-.002,longitude+.002,latitude+.002];
 const map=new URLSearchParams({bbox:area.join(','),layer:'mapnik',marker:`${latitude},${longitude}`});
 return <figure className={styles.preview}>
  <div className={styles.frame}><img src={photo} alt="Ảnh chấm công xem trước"/></div>
  <figcaption className={styles.details}>
   <div><strong>Giờ chụp {clock.format(capturedAt)}</strong><br/>{date.format(capturedAt)} · GMT+7<br/>{coordinates(position)}</div>
   <div className={styles.location}>
    <iframe title="Bản đồ vị trí chấm công" src={'https://www.openstreetmap.org/export/embed.html?'+map}
     referrerPolicy="strict-origin-when-cross-origin"/>
    <a href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`}
     target="_blank" rel="noopener noreferrer">Mở bản đồ ↗</a>
   </div>
  </figcaption>
 </figure>;
}
