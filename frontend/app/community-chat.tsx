'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {request} from './api-client';
import CommunityCall from './community-call';
import styles from './community-chat.module.css';

type Person={id:string;name:string;online:boolean};
type Message={id:string;senderId:string;recipientId:string|null;body:string;kind:string;createdAt:string;readAt:string|null;
 fileName:string|null;mime:string|null;fileSize:number|null;reactions:{emoji:string;userId:string}[]};
type Messages={rows:Message[];hasMore:boolean};
const reactions=['❤️','👍','🔥','😂','🎉','😮'];
const stickers=['🎉','❤️','🙌','👏','😍','🚀','✅','🔥'];
const quick=['👍 Cảm ơn!','Đã nhận ✅','Tuyệt vời! 😍','Đang xem… 👀'];
const time=new Intl.DateTimeFormat('vi-VN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ho_Chi_Minh'});
const date=new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeZone:'Asia/Ho_Chi_Minh'});
const initials=(name:string)=>name.trim().split(/\s+/).slice(-2).map(word=>word[0]).join('').toUpperCase();

function Attachment({message,token}:{message:Message;token:string}){
 const [src,setSrc]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const objectUrl=useRef(''),live=useRef(false),audio=useRef<HTMLAudioElement>(null);
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(objectUrl.current)URL.revokeObjectURL(objectUrl.current)}},[]);
 const image=message.mime?.startsWith('image/');
 const voice=message.kind==='voice';
 const mb=(message.fileSize??0)/1048576;
 async function open(download:boolean){
  if(busy)return;
  setBusy(true);setError('');
  try{
   let url=objectUrl.current;
   if(!url){
    const blob=await request<Blob>('community/messages/'+message.id+'/file',token,undefined,'GET',true,'blob');
    if(!live.current)return;
    url=URL.createObjectURL(blob);objectUrl.current=url;setSrc(url);
   }
   if(download){const link=document.createElement('a');link.href=url;link.download=message.fileName??'tep-dinh-kem';link.click()}
  }catch(e){if(live.current)setError(e instanceof Error?e.message:'Không tải được tệp.')}
  finally{if(live.current)setBusy(false)}
 }
 useEffect(()=>{
  if(!image)return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void open(false)}});
  const el=document.getElementById('attachment-'+message.id);
  if(el)observer.observe(el);
  return()=>observer.disconnect();
 },[image,message.id]);
 return <div className={styles.attachment} id={'attachment-'+message.id}>
  {image&&src&&<img src={src} alt={message.fileName??'Ảnh đính kèm'}/>}
  {voice?<>
   {src?<div className={styles.voice}><audio ref={audio} controls autoPlay src={src}/><select aria-label="Tốc độ phát" defaultValue="1" onChange={e=>{if(audio.current)audio.current.playbackRate=Number(e.target.value)}}>
    <option value="1">1×</option><option value="1.5">1,5×</option><option value="2">2×</option>
   </select></div>:<button type="button" disabled={busy} onClick={()=>void open(false)}>{busy?'Đang tải…':'▶ Phát tin nhắn thoại'}</button>}
  </>:<div className={styles.fileLabel}><span>{message.fileName}<small>{mb>=1?mb.toFixed(1)+' MB':Math.max(1,Math.round(mb*1024))+' KB'}</small></span>
   <button type="button" disabled={busy} aria-label={'Tải '+message.fileName} onClick={()=>void open(true)}>↓</button>
  </div>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}

export default function CommunityChat({token}:{token:string}){
 const [self,setSelf]=useState(''),[people,setPeople]=useState<Person[]>([]),[peer,setPeer]=useState('');
 const [rows,setRows]=useState<Message[]>([]),[older,setOlder]=useState<Message[]>([]),[more,setMore]=useState(false);
 const [search,setSearch]=useState(''),[draft,setDraft]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [drawer,setDrawer]=useState(false),[picker,setPicker]=useState<'emoji'|'sticker'|null>(null),[recording,setRecording]=useState(false);
 const [reactionMenu,setReactionMenu]=useState('');
 const file=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null),selected=useRef('');
 const recorder=useRef<MediaRecorder|null>(null),mic=useRef<MediaStream|null>(null),abort=useRef(false),mounted=useRef(false),recordTimer=useRef<number>(0);
 const keepScroll=useRef(true),lastRead=useRef(''),loadingOlder=useRef(false),sendLock=useRef(false);
 const suffix=peer?'?peer='+encodeURIComponent(peer):'';
 const nameOf=(id:string)=>people.find(p=>p.id===id)?.name??'Thành viên';
 const person=people.find(p=>p.id===peer);
 useEffect(()=>{
  mounted.current=true;let live=true;
  async function refresh(){
   try{const data=await request<{self:string;people:Person[]}>('community/presence',token,{});
    if(live){setSelf(data.self);setPeople(data.people)}
   }catch(e){if(live)setError(e instanceof Error?e.message:'Không tải được thành viên.')}
  }
  void refresh();const tick=window.setInterval(refresh,15000);
  return()=>{mounted.current=false;live=false;window.clearInterval(tick);window.clearTimeout(recordTimer.current);
   abort.current=true;if(recorder.current?.state==='recording')recorder.current.stop();mic.current?.getTracks().forEach(t=>t.stop())};
 },[token]);
 useEffect(()=>{
  let live=true,polling=false;
  async function load(){
   if(polling)return;polling=true;
   try{
    const data=await request<Messages>('community/messages'+suffix,token);
    if(!live)return;
    setRows(data.rows);if(!fallbackMore.current)setMore(data.hasMore);
    const last=data.rows.filter(m=>m.senderId===peer&&!m.readAt).at(-1);
    if(last&&last.id!==lastRead.current&&document.visibilityState==='visible'){
     lastRead.current=last.id;void request('community/read',token,{peer,lastId:last.id}).catch(()=>{lastRead.current=''});
    }
   }catch(e){if(live)setError(e instanceof Error?e.message:'Không tải được tin nhắn.')}
   finally{polling=false}
  }
  void load();const tick=window.setInterval(load,2300);
  return()=>{live=false;window.clearInterval(tick)};
 },[token,peer,suffix]);
 const timeline=[...older.filter(o=>!rows.some(m=>m.id===o.id)),...rows];
 const fallbackMore=useRef(false);
 useEffect(()=>{if(keepScroll.current&&list.current)list.current.scrollTop=list.current.scrollHeight},[timeline.length,timeline.at(-1)?.id]);
 function choose(id:string){
  if(recording||busy)return;
  if(id===selected.current){setDrawer(false);return}
  selected.current=id;setRows([]);setOlder([]);setMore(false);fallbackMore.current=false;setPeer(id);setDraft('');setPicker(null);setError('');setDrawer(false);keepScroll.current=true;lastRead.current='';
 }
 function apply(message:Message,target:string){
  if(selected.current!==target)return;
  keepScroll.current=true;setRows(previous=>previous.some(m=>m.id===message.id)?previous:[...previous,message]);
 }
 async function send(body:string,kind='text'){
  if(!body.trim()||sendLock.current)return;
  sendLock.current=true;setBusy(true);setError('');
  const target=peer;
  try{apply(await request<Message>('community/messages',token,{peer:target,body,kind}),target);if(kind==='text')setDraft('');setPicker(null)}
  catch(e){setError(e instanceof Error?e.message:'Không gửi được tin nhắn.')}
  finally{sendLock.current=false;setBusy(false)}
 }
 async function upload(blob:Blob,name:string,voice=false,target=peer){
  if(blob.size>8*1024*1024){setError('Tệp tối đa 8 MB.');return}
  if(sendLock.current)return;
  sendLock.current=true;setBusy(true);setError('');
  const query=new URLSearchParams({peer:target,name,mime:blob.type.split(';')[0]||'application/octet-stream',...(voice?{voice:'1'}:{})});
  try{apply(await request<Message>('community/upload?'+query,token,blob,'POST',true),target)}
  catch(e){setError(e instanceof Error?e.message:'Không gửi được tệp.')}
  finally{sendLock.current=false;setBusy(false)}
 }
 async function record(){
  if(recorder.current?.state==='recording'){recorder.current.stop();return}
  if(busy)return;
  try{
   setBusy(true);setError('');
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Trình duyệt chưa hỗ trợ ghi âm.');
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return}
   mic.current=stream;abort.current=false;
   const chunks:Blob[]=[];const target=peer;
   const media=new MediaRecorder(stream);recorder.current=media;
   media.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   media.onstop=()=>{
    window.clearTimeout(recordTimer.current);stream.getTracks().forEach(t=>t.stop());mic.current=null;recorder.current=null;
    if(!mounted.current)return;setRecording(false);
    const type=media.mimeType.split(';')[0]||'audio/webm';
    const voice=new Blob(chunks,{type});
    if(!abort.current&&voice.size)void upload(voice,'Tin-nhan-thoai.'+(type==='audio/mp4'?'m4a':type==='audio/ogg'?'ogg':'webm'),true,target);
   };
   media.start();setRecording(true);recordTimer.current=window.setTimeout(()=>{if(media.state==='recording')media.stop()},120000);
  }catch(e){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setError(e instanceof Error?e.message:'Không thể ghi âm.')}
  finally{if(mounted.current)setBusy(false)}
 }
 async function previous(){
  const cursor=timeline[0]?.id;
  if(!cursor||loadingOlder.current)return;
  loadingOlder.current=true;
  const target=peer,element=list.current,oldHeight=element?.scrollHeight??0;
  try{
   const data=await request<Messages>('community/messages?'+new URLSearchParams({peer:target,before:cursor}),token);
   if(selected.current!==target)return;
   keepScroll.current=false;fallbackMore.current=true;
   setOlder(v=>[...data.rows,...v]);setMore(data.hasMore);
   requestAnimationFrame(()=>{if(element)element.scrollTop+=element.scrollHeight-oldHeight});
  }catch(e){setError(e instanceof Error?e.message:'Không tải được tin cũ.')}
  finally{loadingOlder.current=false}
 }
 async function react(message:Message,emoji:string){
  const mine=message.reactions.find(r=>r.userId===self)?.emoji;
  try{
   await request('community/messages/'+message.id+'/reaction',token,{emoji:mine===emoji?'':emoji});
   const update=(list:Message[])=>list.map(m=>m.id===message.id?{...m,reactions:[...m.reactions.filter(r=>r.userId!==self),...(mine===emoji?[]:[{userId:self,emoji}])]}:m);
   setRows(update);setOlder(update);setReactionMenu('');
  }catch(e){setError(e instanceof Error?e.message:'Không lưu được phản ứng.')}
 }
 async function remove(id:string){
  if(!window.confirm('Xóa tin nhắn này?'))return;
  try{await request('community/messages/'+id,token,undefined,'DELETE');setRows(v=>v.filter(m=>m.id!==id));setOlder(v=>v.filter(m=>m.id!==id));setReactionMenu('')}
  catch(e){setError(e instanceof Error?e.message:'Không xóa được tin nhắn.')}
 }
 function submit(e:FormEvent){e.preventDefault();if(!recording)void send(draft)}
 return <div className={styles.chat} data-drawer={drawer}>
  <aside className={styles.people} aria-label="Cuộc trò chuyện">
   <div className={styles.peopleTitle}><h2>Cuộc trò chuyện</h2><button type="button" className={styles.mobile} onClick={()=>setDrawer(false)}>Đóng</button></div>
   <input type="search" aria-label="Tìm đồng nghiệp" placeholder="Tìm đồng nghiệp" value={search} onChange={e=>setSearch(e.target.value)}/>
   <button type="button" className={styles.person} aria-current={!peer?'true':undefined} onClick={()=>choose('')}><span className={styles.avatar}>PD</span><span>Phòng cộng đồng<small>Tất cả tài khoản</small></span></button>
   {people.filter(p=>p.id!==self&&p.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))).map(p=>
    <button type="button" className={styles.person} aria-current={p.id===peer?'true':undefined} key={p.id} onClick={()=>choose(p.id)}>
     <span className={styles.avatar}>{initials(p.name)}{p.online&&<i/>}</span><span>{p.name}<small>{p.online?'Đang hoạt động':'Nhắn riêng'}</small></span>
    </button>)}
  </aside>
  <section className={styles.conversation} aria-label={person?.name??'Phòng cộng đồng'}>
   <header className={styles.top}>
    <button type="button" className={styles.mobile} onClick={()=>setDrawer(true)} aria-label="Mở danh sách trò chuyện">‹</button>
    <span className={styles.avatar}>{person?initials(person.name):'PD'}{person?.online&&<i/>}</span>
    <div><h2>{person?.name??'Phòng cộng đồng'}</h2><small>{person?(person.online?'Đang hoạt động':'Tin nhắn riêng'):'Kênh trao đổi nội bộ'}</small></div>
    <CommunityCall token={token} peer={person} self={self} people={people} onIncoming={()=>setDrawer(false)}/>
   </header>
   <div ref={list} className={styles.timeline} onScroll={e=>{const t=e.currentTarget;keepScroll.current=t.scrollHeight-t.scrollTop-t.clientHeight<80}}>
    {more&&<button type="button" className={styles.older} onClick={()=>void previous()}>Xem tin nhắn cũ hơn</button>}
    {!timeline.length&&<p className={styles.empty}>Chưa có tin nhắn. Hãy bắt đầu cuộc trò chuyện.</p>}
    {timeline.map((m,i)=>{
     const mine=m.senderId===self,day=date.format(new Date(m.createdAt)),prev=timeline[i-1];
     return <div className={styles.messageGroup} key={m.id}>
      {(!prev||day!==date.format(new Date(prev.createdAt)))&&<div className={styles.date}><time>{day}</time></div>}
      <div className={styles.row} data-mine={mine}>
       {!mine&&<span className={styles.smallAvatar}>{initials(nameOf(m.senderId))}</span>}
       <div className={styles.bubble} data-kind={m.kind}>
        {!mine&&<strong className={styles.sender}>{nameOf(m.senderId)}</strong>}
        {m.fileName?<Attachment key={m.id} message={m} token={token}/>:<p>{m.body}</p>}
        <div className={styles.messageMeta}><time dateTime={m.createdAt}>{time.format(new Date(m.createdAt))}</time>{mine&&m.recipientId&&<span aria-label={m.readAt?'Đã đọc':'Đã gửi'}>{m.readAt?'✓✓':'✓'}</span>}
         <button type="button" aria-label="Tuỳ chọn tin nhắn" aria-expanded={reactionMenu===m.id} onClick={()=>setReactionMenu(reactionMenu===m.id?'':m.id)}>···</button>
        </div>
        {m.reactions.length>0&&<div className={styles.reactions}>{[...new Set(m.reactions.map(r=>r.emoji))].map(emoji=>
         <button type="button" key={emoji} aria-pressed={m.reactions.some(r=>r.emoji===emoji&&r.userId===self)} onClick={()=>void react(m,emoji)}>{emoji} {m.reactions.filter(r=>r.emoji===emoji).length}</button>)}</div>}
        {reactionMenu===m.id&&<div className={styles.reactions}>{reactions.map(emoji=><button type="button" key={emoji} onClick={()=>void react(m,emoji)}>{emoji}</button>)}
         {mine&&<button type="button" onClick={()=>void remove(m.id)}>Xóa tin</button>}
        </div>}
       </div>
      </div>
     </div>;
    })}
   </div>
   <footer className={styles.composer}>
    {error&&<p role="alert">{error}</p>}
    {recording&&<p role="status">Đang ghi âm · bấm Dừng để gửi. <button type="button" onClick={()=>{abort.current=true;recorder.current?.stop()}}>Hủy ghi âm</button></p>}
    {picker&&<div className={styles.quick}>{(picker==='emoji'?reactions:stickers).map(e=><button type="button" key={e} disabled={busy||recording}
     onClick={()=>picker==='emoji'?setDraft(v=>v+e):void send(e,'sticker')}>{e}</button>)}</div>}
    <div className={styles.quick}>{quick.map(q=><button type="button" key={q} disabled={busy||recording} onClick={()=>void send(q)}>{q}</button>)}</div>
    <form onSubmit={submit} className={styles.form}>
     <input hidden ref={file} type="file" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f,f.name)}}/>
     <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f,f.name)}}/>
     <button type="button" disabled={busy||recording} aria-label="Đính kèm tệp" onClick={()=>file.current?.click()}>＋</button>
     <button type="button" disabled={busy||recording} aria-label="Chụp hoặc chọn ảnh" onClick={()=>camera.current?.click()}>▧</button>
     <button type="button" disabled={busy} aria-label={recording?'Dừng và gửi ghi âm':'Ghi âm tin nhắn'} onClick={()=>void record()}>{recording?'■':'♩'}</button>
     <textarea rows={1} aria-label="Tin nhắn" placeholder="Nhập tin nhắn…" maxLength={4000} value={draft} onChange={e=>setDraft(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!recording)void send(draft)}}}/>
     <button type="button" aria-label="Emoji" aria-pressed={picker==='emoji'} onClick={()=>setPicker(picker==='emoji'?null:'emoji')}>☺</button>
     <button type="button" aria-label="Sticker" aria-pressed={picker==='sticker'} onClick={()=>setPicker(picker==='sticker'?null:'sticker')}>✧</button>
     <button type="submit" className={styles.send} disabled={!draft.trim()||busy||recording} aria-label="Gửi tin nhắn">➤</button>
    </form>
   </footer>
  </section>
 </div>;
}
