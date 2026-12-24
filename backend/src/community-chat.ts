import {BadRequestException,ForbiddenException,PayloadTooLargeException} from '@nestjs/common';
import {Prisma,PrismaClient} from '@prisma/client';

const maxBytes=8*1024*1024;
const reactions=['❤️','👍','🔥','😂','🎉','😮'];
const stickers=['🎉','❤️','🙌','👏','😍','🚀','✅','🔥'];
const mimeTypes=new Set(['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/octet-stream',
 'audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
const messageSelect={id:true,senderId:true,recipientId:true,body:true,kind:true,createdAt:true,readAt:true,fileName:true,mime:true,fileSize:true,
 reactions:{select:{userId:true,emoji:true}}} satisfies Prisma.CommunityMessageSelect;

export class CommunityChat {
 constructor(private db:PrismaClient){}
 private async peer(userId:string,id?:string){
  if(!id)return null;
  if(id===userId||id.length>80||!await this.db.user.findFirst({where:{id,active:true},select:{id:true}}))
   throw new BadRequestException('Tài khoản trò chuyện không khả dụng.');
  return id;
 }
 async people(userId:string){
  const now=new Date();
  await this.db.communityPresence.upsert({where:{userId},create:{userId,seenAt:now},update:{seenAt:now}});
  const [users,active]=await Promise.all([
   this.db.user.findMany({where:{active:true},select:{id:true,email:true,officeMemberships:{take:1,
    orderBy:[{approved:'desc'},{departmentId:'asc'}],select:{employeeName:true}}},orderBy:{email:'asc'}}),
   this.db.communityPresence.findMany({where:{seenAt:{gte:new Date(+now-45000)}},select:{userId:true}}),
  ]);
  const online=new Set(active.map(row=>row.userId));
  return {self:userId,people:users.map(u=>({id:u.id,name:u.officeMemberships[0]?.employeeName??u.email,online:online.has(u.id)}))};
 }
 async messages(userId:string,peerId?:string,before?:string){
  const peer=await this.peer(userId,peerId);
  const where:Prisma.CommunityMessageWhereInput=peer?{OR:[{senderId:userId,recipientId:peer},{senderId:peer,recipientId:userId}]}:{recipientId:null};
  if(before){
   const cursor=await this.db.communityMessage.findFirst({where:{AND:[where,{id:before}]},select:{id:true,createdAt:true}});
   if(!cursor)throw new BadRequestException('Không còn trang tin nhắn này.');
   where.AND=[{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]}];
  }
  const rows=await this.db.communityMessage.findMany({where,select:messageSelect,orderBy:[{createdAt:'desc'},{id:'desc'}],take:41});
  return {rows:rows.slice(0,40).reverse(),hasMore:rows.length>40};
 }
 async read(userId:string,peerId:string,lastId:string){
  const last=await this.db.communityMessage.findFirst({where:{id:lastId,senderId:peerId,recipientId:userId},select:{createdAt:true}});
  if(last)await this.db.communityMessage.updateMany({where:{senderId:peerId,recipientId:userId,readAt:null,createdAt:{lte:last.createdAt}},data:{readAt:new Date()}});
  return {ok:true};
 }
 async send(userId:string,input:Record<string,unknown>){
  const recipientId=await this.peer(userId,typeof input.peer==='string'?input.peer:undefined);
  const body=typeof input.body==='string'?input.body.trim():'';
  const kind=input.kind==='sticker'?'sticker':'text';
  if(!body||body.length>4000||kind==='sticker'&&!stickers.includes(body))throw new BadRequestException('Tin nhắn không hợp lệ.');
  return this.db.communityMessage.create({data:{senderId:userId,recipientId,body,kind},select:messageSelect});
 }
 async upload(userId:string,stream:AsyncIterable<Buffer>,length:string|undefined,peerId:string|undefined,name:string,mime:string,voice:boolean){
  const recipientId=await this.peer(userId,peerId);
  if(!name?.trim()||name.length>200||!mimeTypes.has(mime)||voice&&!mime.startsWith('audio/'))throw new BadRequestException('Tệp không được hỗ trợ.');
  if(length&&Number(length)>maxBytes)throw new PayloadTooLargeException('Tệp tối đa 8 MB.');
  const buffers:Buffer[]=[];let size=0;
  for await(const chunk of stream){const part=Buffer.from(chunk);size+=part.length;if(size>maxBytes)throw new PayloadTooLargeException('Tệp tối đa 8 MB.');buffers.push(part);}
  if(!size)throw new BadRequestException('Tệp rỗng.');
  return this.db.communityMessage.create({data:{senderId:userId,recipientId,body:'',kind:voice?'voice':'file',
   fileName:name.replace(/[\r\n]/g,' ').trim(),mime,fileSize:size,attachment:{create:{data:Buffer.concat(buffers)}}},select:messageSelect});
 }
 private async accessible(userId:string,id:string){
  const row=await this.db.communityMessage.findFirst({where:{id,OR:[{recipientId:null},{senderId:userId},{recipientId:userId}]},
   select:{id:true,senderId:true,kind:true,fileName:true,mime:true}});
  if(!row)throw new ForbiddenException();
  return row;
 }
 async attachment(userId:string,id:string){
  const message=await this.accessible(userId,id);
  const file=await this.db.communityAttachment.findUnique({where:{messageId:id}});
  if(!file)throw new BadRequestException('Tệp không còn tồn tại.');
  return {...message,data:Buffer.from(file.data)};
 }
 async react(userId:string,id:string,emoji:unknown){
  await this.accessible(userId,id);
  if(emoji===''){await this.db.communityReaction.deleteMany({where:{userId,messageId:id}});return {ok:true}}
  if(typeof emoji!=='string'||!reactions.includes(emoji))throw new BadRequestException('Phản ứng không hợp lệ.');
  await this.db.communityReaction.upsert({where:{messageId_userId:{messageId:id,userId}},create:{messageId:id,userId,emoji},update:{emoji}});
  return {ok:true};
 }
 async remove(userId:string,id:string){
  const row=await this.accessible(userId,id);
  if(row.senderId!==userId)throw new ForbiddenException();
  await this.db.communityMessage.deleteMany({where:{id,senderId:userId}});
  return {ok:true};
 }
 private description(value:unknown,type:'offer'|'answer'){
  const item=value as {type?:unknown;sdp?:unknown}|undefined;
  if(item?.type!==type||typeof item.sdp!=='string'||!item.sdp||item.sdp.length>60000)throw new BadRequestException('Thông tin cuộc gọi không hợp lệ.');
  return {type,sdp:item.sdp};
 }
 async call(userId:string,input:Record<string,unknown>){
  const calleeId=await this.peer(userId,typeof input.peer==='string'?input.peer:undefined);
  if(!calleeId||input.mode!=='audio'&&input.mode!=='video')throw new BadRequestException('Chọn người nhận cuộc gọi.');
  return this.db.communityCall.create({data:{callerId:userId,calleeId,mode:input.mode,status:'ringing',offer:this.description(input.offer,'offer')}});
 }
 async incoming(userId:string){
  return this.db.communityCall.findFirst({where:{calleeId:userId,status:'ringing',createdAt:{gte:new Date(Date.now()-60000)}},orderBy:{createdAt:'desc'}});
 }
 async callState(userId:string,id:string){
  const row=await this.db.communityCall.findFirst({where:{id,OR:[{callerId:userId},{calleeId:userId}]}});
  if(!row)throw new ForbiddenException();
  return row.status==='ringing'&&+row.createdAt<Date.now()-60000?{...row,status:'ended'}:row;
 }
 async changeCall(userId:string,id:string,input:Record<string,unknown>){
  const row=await this.callState(userId,id);
  if(input.action==='end'){
   await this.db.communityCall.updateMany({where:{id,status:{in:['ringing','accepted']}},data:{status:'ended'}});
  }else if(input.action==='accept'&&row.calleeId===userId&&row.status==='ringing'){
   const result=await this.db.communityCall.updateMany({where:{id,status:'ringing'},data:{status:'accepted',answer:this.description(input.answer,'answer')}});
   if(!result.count)throw new BadRequestException('Cuộc gọi đã kết thúc.');
  }else throw new ForbiddenException();
  return this.callState(userId,id);
 }
}
