'use client';

import {useEffect,useRef,useState} from 'react';
import {request} from './api-client';
import styles from './community-chat.module.css';

type Person={id:string;name:string};
type Call={id:string;callerId:string;calleeId:string;mode:'audio'|'video';status:'ringing'|'accepted'|'ended';offer:RTCSessionDescriptionInit;answer?:RTCSessionDescriptionInit};

function waitForIce(connection:RTCPeerConnection){
 if(connection.iceGatheringState==='complete')return Promise.resolve();
 return new Promise<void>(resolve=>{
  const finish=()=>{window.clearTimeout(timer);connection.removeEventListener('icegatheringstatechange',check);resolve()};
  const check=()=>{if(connection.iceGatheringState==='complete')finish()};
  const timer=window.setTimeout(finish,4500);
  connection.addEventListener('icegatheringstatechange',check);
 });
}
function iceServers():RTCIceServer[]{
 const configured=process.env.NEXT_PUBLIC_CHAT_ICE_SERVERS;
 if(configured)try{const value=JSON.parse(configured);if(Array.isArray(value)&&value.length)return value}catch{}
 return [{urls:'stun:stun.l.google.com:19302'}];
}

export default function CommunityCall({token,peer,self,people,onIncoming}:{token:string;peer:Person|undefined;self:string;people:Person[];onIncoming:()=>void}){
 const [call,setCall]=useState<Call|null>(null),[pending,setPending]=useState<Call|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[remote,setRemote]=useState<MediaStream|null>(null),[local,setLocal]=useState<MediaStream|null>(null);
 const [connected,setConnected]=useState(false),[muted,setMuted]=useState(false),[cameraOff,setCameraOff]=useState(false);
 const pc=useRef<RTCPeerConnection|null>(null),tracks=useRef<MediaStream|null>(null),current=useRef<Call|null>(null);
 const mounted=useRef(false);
 const remoteVideo=useRef<HTMLVideoElement>(null),ownVideo=useRef<HTMLVideoElement>(null),remoteAudio=useRef<HTMLAudioElement>(null);
 function release(){
  pc.current?.close();pc.current=null;
  tracks.current?.getTracks().forEach(t=>t.stop());tracks.current=null;
 }
 function reset(){
  release();current.current=null;setCall(null);setPending(null);setRemote(null);setLocal(null);setConnected(false);setMuted(false);setCameraOff(false);
 }
 useEffect(()=>{
  mounted.current=true;
  return ()=>{
   mounted.current=false;
   const active=current.current;
   if(active)void request('community/calls/'+active.id,token,{action:'end'}).catch(()=>{});
   release();
  };
 },[token]);
 useEffect(()=>{
  let live=true;
  if(!self||call||busy)return;
  async function poll(){
   try{const result=await request<Call|Record<string,never>>('community/calls/incoming',token);
    if(live&&!current.current){setPending(result.id?result as Call:null);if(result.id)onIncoming()}
   }catch{}
  }
  void poll();const timer=window.setInterval(poll,2300);
  return()=>{live=false;window.clearInterval(timer)};
 },[token,self,call?.id,busy]);
 useEffect(()=>{
  if(!call)return;
  const activeId=call.id;
  let live=true,polling=false;
  async function poll(){
   if(polling)return;polling=true;
   try{
    const fresh=await request<Call>('community/calls/'+activeId,token);
    if(!live||current.current?.id!==activeId)return;
    if(fresh.status==='ended'){reset();return}
    const connection=pc.current;
    if(fresh.status==='accepted'&&fresh.answer&&fresh.callerId===self&&connection&&!connection.currentRemoteDescription)
     await connection.setRemoteDescription(fresh.answer);
    if(live&&current.current?.id===activeId)setCall(fresh);
   }catch(e){if(live)setError(e instanceof Error?e.message:'Không đồng bộ được cuộc gọi.')}
   finally{polling=false}
  }
  void poll();const timer=window.setInterval(poll,1700);
  return()=>{live=false;window.clearInterval(timer)};
 },[call?.id,self,token]);
 useEffect(()=>{
  if(remoteVideo.current)remoteVideo.current.srcObject=remote;
  if(remoteAudio.current)remoteAudio.current.srcObject=remote;
  if(ownVideo.current)ownVideo.current.srcObject=local;
 },[remote,local,call?.id,pending?.id]);

 async function prepare(mode:'audio'|'video'){
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new Error('Thiết bị chưa hỗ trợ cuộc gọi.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:mode==='video'});
  if(!mounted.current){stream.getTracks().forEach(t=>t.stop());throw new Error('Cuộc gọi đã đóng.')}
  tracks.current=stream;setLocal(stream);
  const connection=new RTCPeerConnection({iceServers:iceServers()});pc.current=connection;
  for(const track of stream.getTracks())connection.addTrack(track,stream);
  connection.ontrack=e=>{if(pc.current===connection)setRemote(e.streams[0]??new MediaStream([e.track]))};
  connection.onconnectionstatechange=()=>{
   if(pc.current!==connection)return;
   setConnected(connection.connectionState==='connected');
   if(connection.connectionState==='failed')setError('Không kết nối được cuộc gọi qua mạng hiện tại.');
  };
  return connection;
 }
 async function start(mode:'audio'|'video',incoming?:Call){
  if(busy||current.current||!incoming&&!peer)return;
  setBusy(true);setError('');
  try{
   const connection=await prepare(mode);
   let result:Call;
   if(incoming){
    await connection.setRemoteDescription(incoming.offer);
    await connection.setLocalDescription(await connection.createAnswer());
    await waitForIce(connection);
    if(!mounted.current)throw new Error('Cuộc gọi đã đóng.');
    result=await request<Call>('community/calls/'+incoming.id,token,{action:'accept',answer:connection.localDescription?.toJSON()});
   }else{
    await connection.setLocalDescription(await connection.createOffer());
    await waitForIce(connection);
    if(!mounted.current)throw new Error('Cuộc gọi đã đóng.');
    result=await request<Call>('community/calls',token,{peer:peer!.id,mode,offer:connection.localDescription?.toJSON()});
   }
   if(!mounted.current){void request('community/calls/'+result.id,token,{action:'end'}).catch(()=>{});return}
   current.current=result;setCall(result);setPending(null);
  }catch(e){reset();if(mounted.current)setError(e instanceof Error?e.message:'Không mở được camera hoặc micro.')}
  finally{if(mounted.current)setBusy(false)}
 }
 async function end(id:string){
  reset();
  try{await request('community/calls/'+id,token,{action:'end'})}catch{setError('Không gửi được trạng thái kết thúc cuộc gọi.')}
 }
 const active=call??pending;
 const who=active?people.find(p=>p.id===(active.callerId===self?active.calleeId:active.callerId))?.name??'Đồng nghiệp':'';
 return <>
  {peer&&<div className={styles.callButtons}>
   <button type="button" aria-label="Gọi thoại" disabled={busy||!!active} onClick={()=>void start('audio')}>☎</button>
   <button type="button" aria-label="Gọi video" disabled={busy||!!active} onClick={()=>void start('video')}>▣</button>
  </div>}
  {(active||error||busy)&&<div className={styles.callPanel} role="status">
   {error&&<div className={styles.callButtons}><p>{error}</p><button type="button" onClick={()=>setError('')}>Đóng thông báo</button></div>}
   {busy&&<p>Đang chuẩn bị cuộc gọi…</p>}
   {pending&&!call&&<div className={styles.callButtons}><p>{who} đang gọi {pending.mode==='video'?'video':'thoại'}</p>
    <button type="button" disabled={busy} onClick={()=>void start(pending.mode,pending)}>Chấp nhận</button>
    <button type="button" disabled={busy} onClick={()=>void end(pending.id)}>Từ chối</button>
   </div>}
   {call&&<>
    <p>{who} · {connected?'Đã kết nối':call.status==='ringing'?'Đang chờ trả lời':'Đang kết nối'}</p>
    {call.mode==='video'?<div className={styles.videos}><video ref={remoteVideo} autoPlay playsInline/><video ref={ownVideo} autoPlay playsInline muted/></div>:
     <audio ref={remoteAudio} autoPlay controls/>}
    <div className={styles.callButtons}>
     <button type="button" aria-pressed={muted} onClick={()=>{tracks.current?.getAudioTracks().forEach(t=>{t.enabled=muted});setMuted(!muted)}}>{muted?'Bật mic':'Tắt mic'}</button>
     {call.mode==='video'&&<button type="button" aria-pressed={cameraOff} onClick={()=>{tracks.current?.getVideoTracks().forEach(t=>{t.enabled=cameraOff});setCameraOff(!cameraOff)}}>{cameraOff?'Bật camera':'Tắt camera'}</button>}
     <button type="button" onClick={()=>void end(call.id)}>Kết thúc</button>
    </div>
   </>}
  </div>}
 </>;
}
