'use client';
import {useEffect,useState} from 'react';

const eventName='phat-decors:action-feedback';
type Feedback={kind:'success'|'error';message:string};

export function notifyAction(kind:Feedback['kind'],message:string) {
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent<Feedback>(eventName,{detail:{kind,message}}));
}

export default function ActionFeedback(){
 const [feedback,setFeedback]=useState<Feedback|null>(null);
 useEffect(()=>{
  let timer:number|undefined;
  function show(value:Feedback){
   window.clearTimeout(timer);
   setFeedback(value);
   if(value.kind==='success')timer=window.setTimeout(()=>setFeedback(null),5000);
  }
  function onFeedback(event:Event){show((event as CustomEvent<Feedback>).detail)}
  function onInvalid(event:Event){
   const field=event.target;
   if(!(field instanceof HTMLInputElement||field instanceof HTMLSelectElement||field instanceof HTMLTextAreaElement)||!field.form)return;
   show({kind:'error',message:'Kiểm tra các trường bắt buộc hoặc giá trị đang được đánh dấu trong biểu mẫu.'});
  }
  window.addEventListener(eventName,onFeedback);
  document.addEventListener('invalid',onInvalid,true);
  return()=>{
   window.removeEventListener(eventName,onFeedback);
   document.removeEventListener('invalid',onInvalid,true);
   window.clearTimeout(timer);
  };
 },[]);
 return <div className="action-feedback-region" aria-live="polite" aria-atomic="true">
  {feedback&&<div className={'action-feedback '+feedback.kind}>
   <span className="feedback-mark" aria-hidden="true">{feedback.kind==='success'?'✓':'!'}</span>
   <div><strong>{feedback.kind==='success'?'Thành công':'Thất bại'}</strong><p>{feedback.message}</p></div>
   <button type="button" aria-label="Đóng thông báo thao tác" onClick={()=>setFeedback(null)}>×</button>
  </div>}
 </div>;
}
