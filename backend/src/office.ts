import {hasRole} from './access';
import {assignMemberships} from './office-membership';
import {randomUUID} from 'node:crypto';
import {cashPost} from './cash';
import {periodGuard,monthOf} from './period';
import {detectTemplate,fillTemplate} from './office-template';
import {BadRequestException,ForbiddenException,UnauthorizedException} from '@nestjs/common';
import {PrismaClient,Prisma} from '@prisma/client';
import {readSession} from './auth';
import {attendanceMinutes,requiresApproval,attendanceMonthAllocation,validateAttendanceAllocation,roundedTime} from './office-time';
function field(v:unknown,max=120){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new BadRequestException('Thông tin không hợp lệ');return v.trim()}
function profileAvatar(value:unknown){
 if(value==='')return '';
 const image=field(value,350000),match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
 if(!match)throw new BadRequestException('Ảnh phải là JPEG hoặc PNG.');
 const bytes=Buffer.from(match[2],'base64');
 const signature=match[1]==='png'?Buffer.from([137,80,78,71,13,10,26,10]):Buffer.from([255,216,255]);
 if(bytes.length>262144||!bytes.subarray(0,signature.length).equals(signature))throw new BadRequestException('Ảnh không hợp lệ hoặc vượt 256 KB.');
 return image;
}
function profileLink(value:unknown){
 try{
  const url=new URL(field(value,500));
  if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;
 }catch{}
 throw new BadRequestException('Liên kết hồ sơ phải là địa chỉ HTTPS hợp lệ.');
}
function dayKey(d:Date){return new Date(+d+7*3600000).toISOString().slice(0,10)}
function validDay(v:unknown){const s=field(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(+new Date(s))||new Date(s).toISOString().slice(0,10)!==s)throw new BadRequestException('Ngày không hợp lệ');return s}
function bounds(day:string){const start=new Date(day+'T00:00:00+07:00');return {start,end:new Date(+start+86400000)}}
type WorkPlan={regularMinutes:number;overtimeMinutes:number;overtimeRate:string|null};
function readWorkPlan(value:Prisma.JsonValue|null){return value as WorkPlan|null}
function plannedOvertime(value:Prisma.JsonValue|null){return (readWorkPlan(value)?.overtimeMinutes??0)>0}
function mixedMinutes(minutes:number,plan:WorkPlan){return Math.max(0,Math.min(plan.overtimeMinutes,minutes-plan.regularMinutes))}
function payrollMonths(start:Date,end:Date){
 return {
  gte:monthOf(new Date(Math.min(+start,roundedTime(start,'IN')*60000))),
  lte:monthOf(new Date(Math.max(+end,roundedTime(end,'OUT')*60000-1))),
 };
}
function attendancePeriod(month:string){
 const start=bounds(validDay(month+'-01')).start;
 return {start,end:new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1)-25200000)};
}

async function fence(tx:Prisma.TransactionClient){await tx.setting.upsert({where:{key:'office-schedule-fence'},create:{key:'office-schedule-fence',value:false},update:{value:false}})}
export class OfficeService{
 constructor(private db:PrismaClient){}
 private async actor(token:string){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();return u}
 async companyLinks(token:string){
  const user=await this.actor(token);
  const rows=await this.db.setting.findMany({where:{key:{startsWith:'office-company-link:'}},orderBy:{key:'asc'}});
  return rows.flatMap(({key,value})=>{
   const link=value as {title:string;url:string;avatar?:string;viewerIds:string[]};
   if(!Array.isArray(link?.viewerIds)||!(user.role==='ADMIN'||link.viewerIds.includes(user.id)))return [];
   return [{id:key.slice('office-company-link:'.length),title:link.title,url:link.url,avatar:link.avatar,
    ...(user.role==='ADMIN'?{viewerIds:link.viewerIds}:{})}];
  }).sort((a,b)=>a.title.localeCompare(b.title,'vi'));
 }
 async changeCompanyLink(token:string,id:string|null,body?:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  if(id&&!/^[a-f0-9-]{36}$/.test(id))throw new BadRequestException('Liên kết không hợp lệ.');
  const linkId=id??randomUUID(),key='office-company-link:'+linkId;
  return this.db.$transaction(async tx=>{
   const previous=id?await tx.setting.findUnique({where:{key}}):null;
   if(id&&!previous)throw new BadRequestException('Liên kết không còn tồn tại.');
   if(!body){
    await tx.setting.delete({where:{key}});
   }else{
    const title=field(body.title),raw=field(body.url,2048);
    let url:URL;
    try{url=new URL(raw)}catch{throw new BadRequestException('Nhập địa chỉ web đầy đủ.')}
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw new BadRequestException('Chỉ hỗ trợ đường dẫn HTTP hoặc HTTPS.');
    if(!Array.isArray(body.viewerIds)||body.viewerIds.length>2000)throw new BadRequestException('Danh sách tài khoản không hợp lệ.');
    const viewerIds=[...new Set(body.viewerIds.map(v=>field(v)))];
    if(await tx.user.count({where:{id:{in:viewerIds}}})!==viewerIds.length)throw new BadRequestException('Có tài khoản không còn tồn tại.');
    const old=previous?.value as {avatar?:string}|undefined;
    const avatar=body.avatar===undefined?old?.avatar??'':profileAvatar(body.avatar);
    const value={title,url:url.href,avatar,viewerIds};
    if(id)await tx.setting.update({where:{key},data:{value}});
    else await tx.setting.create({data:{key,value}});
   }
   await tx.audit.create({data:{userId:user.id,action:body?(id?'UPDATE':'CREATE'):'DELETE',entity:'OfficeCompanyLink',entityId:linkId}});
   return {id:linkId};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async departments(token:string){const u=await this.actor(token);return this.db.officeDepartment.findMany({where:u.role==='ADMIN'?{}:{active:true,members:{some:{userId:u.id,approved:true}}},orderBy:{code:'asc'}})}
 async employeeDirectory(token:string){
  const admin=await this.actor(token);
  if(admin.role!=='ADMIN')throw new ForbiddenException();
  return this.db.$transaction(async tx=>{
   const departments=await tx.officeDepartment.findMany({
    select:{id:true,code:true,name:true,active:true,members:{
     select:{id:true,userId:true,employeeCode:true,employeeName:true,manager:true,approved:true,hourlyRate:true,
      user:{select:{email:true,active:true}}},orderBy:[{employeeCode:'asc'},{id:'asc'}],
    }},orderBy:{code:'asc'},
   });
   const prefix='office-profile:';
   const keys=[...new Set(departments.flatMap(department=>department.members.map(member=>prefix+member.userId)))];
   const profiles:Record<string,{avatar?:string;bio?:string}>={};
   for(let i=0;i<keys.length;i+=500){
    const rows=await tx.setting.findMany({where:{key:{in:keys.slice(i,i+500)}},select:{key:true,value:true}});
    for(const {key,value} of rows){
     const item=value as {avatar?:unknown;bio?:unknown}|null;
     const avatar=typeof item?.avatar==='string'&&/^data:image\/(png|jpeg);base64,/.test(item.avatar)?item.avatar:undefined;
     const bio=typeof item?.bio==='string'?item.bio:undefined;
     profiles[key.slice(prefix.length)]={avatar,bio};
    }
   }
   return {departments,profiles};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:20000});
 }
 async saveDepartment(token:string,b:Record<string,unknown>){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();const code=field(b.code,40),name=field(b.name);if(typeof b.active!=='boolean')throw new BadRequestException();const active=b.active;return this.db.$transaction(async tx=>{const d=await tx.officeDepartment.upsert({where:{code},create:{code,name,active},update:{name,active}});await tx.audit.create({data:{userId:u.id,action:'SAVE',entity:'OfficeDepartment',entityId:d.id}});return d})}
 async members(token:string,departmentId:string){const u=await this.actor(token);const d=await this.db.officeDepartment.findUnique({where:{id:departmentId}});if(!d)throw new ForbiddenException();const own=await this.db.officeMembership.findUnique({where:{userId_departmentId:{userId:u.id,departmentId}}});if(u.role!=='ADMIN'&&(!d.active||!own?.approved))throw new ForbiddenException();const rows=await this.db.officeMembership.findMany({where:{departmentId,...(u.role==='ADMIN'||own?.manager?{}:{userId:u.id})},orderBy:{employeeCode:'asc'},include:{user:{select:{email:true,active:true}}}});return rows.map(({hourlyRate,...row})=>u.role==='ADMIN'?{...row,hourlyRate,isSelf:row.userId===u.id}:{...row,isSelf:row.userId===u.id})}
 async saveMember(token:string,b:Record<string,unknown>){
  const admin=await this.actor(token);
  if(admin.role!=='ADMIN')throw new ForbiddenException();
  const userId=field(b.userId);
  return this.db.$transaction(async tx=>(await assignMemberships(tx,admin.id,userId,[b],false))[0]);
 }
 async accountMemberships(token:string,userId:string,input?:Record<string,unknown>){
  const admin=await this.actor(token);
  if(admin.role!=='ADMIN')throw new ForbiddenException();
  if(!input)return this.db.officeMembership.findMany({
   where:{userId},include:{department:{select:{id:true,name:true,active:true}}},orderBy:{department:{name:'asc'}},
  });
  return this.db.$transaction(tx=>assignMemberships(tx,admin.id,userId,input.memberships,true),
   {isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000});
 }

 private async scope(tx:Prisma.TransactionClient,u:{id:string;role:string},departmentId:string,write=false){
 const d=await tx.officeDepartment.findUnique({where:{id:departmentId}});const own=await tx.officeMembership.findUnique({where:{userId_departmentId:{userId:u.id,departmentId}}});
 if(!d||!d.active||(u.role!=='ADMIN'&&(!own?.approved||(write&&!own.manager))))throw new ForbiddenException();return own;
 }
 async locations(token:string,departmentId:string){const u=await this.actor(token);await this.scope(this.db,u,departmentId);return this.db.officeLocation.findMany({where:{departmentId},orderBy:{code:'asc'}})}
 async saveLocation(token:string,b:Record<string,unknown>){const u=await this.actor(token),departmentId=field(b.departmentId),code=field(b.code,40),name=field(b.name),address=field(b.address,500);if(typeof b.active!=='boolean')throw new BadRequestException();const active=b.active;let mapsUrl:string|null=null;if(b.mapsUrl){try{const url=new URL(field(b.mapsUrl,1000));if(url.protocol!=='https:'||!['maps.google.com','www.google.com','maps.app.goo.gl'].includes(url.hostname))throw Error();mapsUrl=url.href}catch{throw new BadRequestException('Google Maps URL không hợp lệ')}}const supplied=['latitude','longitude','radiusMeters'].some(key=>Object.hasOwn(b,key));const config={latitude:null as number|null,longitude:null as number|null,radiusMeters:null as number|null};if(supplied&&[b.latitude,b.longitude,b.radiusMeters].some(v=>v!==''&&v!=null)){const values=[b.latitude,b.longitude,b.radiusMeters].map(v=>typeof v==='number'||(typeof v==='string'&&v.trim())?Number(v):NaN);const [latitude,longitude,radiusMeters]=values;if(!values.every(Number.isFinite)||Math.abs(latitude)>90||Math.abs(longitude)>180||!Number.isInteger(radiusMeters)||radiusMeters<10||radiusMeters>5000)throw new BadRequestException('Nhập tọa độ hợp lệ và bán kính từ 10 đến 5.000 mét.');Object.assign(config,{latitude,longitude,radiusMeters})}return this.db.$transaction(async tx=>{await this.scope(tx,u,departmentId,true);const loc=await tx.officeLocation.upsert({where:{departmentId_code:{departmentId,code}},create:{departmentId,code,name,address,mapsUrl,active,...config},update:{name,address,mapsUrl,active,...(supplied?config:{})}});await tx.audit.create({data:{userId:u.id,action:'SAVE',entity:'OfficeLocation',entityId:loc.id}});return loc})}
 async shifts(token:string,departmentId:string,from:string,to:string){const u=await this.actor(token),own=await this.scope(this.db,u,departmentId);const start=new Date(from),end=new Date(to);if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start||+end-+start>32*86400000)throw new BadRequestException('Khoảng lịch tối đa 32 ngày');return this.db.officeShift.findMany({where:{membership:{departmentId,...(u.role==='ADMIN'||own?.manager?{}:{userId:u.id})},startsAt:{lt:end},endsAt:{gt:start}},include:{location:true,membership:{select:{employeeCode:true,employeeName:true}}},orderBy:{startsAt:'asc'}})}
 async scheduleView(token:string,departmentId:string|undefined,fromValue:string,toValue:string){
  const user=await this.actor(token),company=!departmentId;
  if(company&&user.role!=='ADMIN')throw new ForbiddenException();
  const from=validDay(fromValue),to=validDay(toValue),start=bounds(from).start,end=bounds(to).start;
  if(end<=start||+end-+start>42*86400000)throw new BadRequestException('Khoảng lịch tối đa 42 ngày');
  return this.db.$transaction(async tx=>{
   const own=departmentId?await this.scope(tx,user,departmentId):null;
   const department=departmentId?{id:departmentId}:{active:true};
   const [departments,shifts,closures,members,locations]=await Promise.all([
    tx.officeDepartment.findMany({where:department,select:{id:true,name:true},orderBy:{name:'asc'}}),
    tx.officeShift.findMany({
     where:{membership:{department,...(user.role==='ADMIN'||own?.manager?{}:{userId:user.id})},
      startsAt:{gte:start,lt:end}},
     include:{location:true,membership:{select:{employeeCode:true,employeeName:true,departmentId:true}}},
     orderBy:[{startsAt:'asc'},{id:'asc'}],
    }),
    tx.officeScheduleClosure.findMany({where:{department,day:{gte:from,lt:to},closed:true},
     select:{departmentId:true,day:true}}),
    user.role==='ADMIN'?tx.officeMembership.findMany({where:{department,approved:true,user:{active:true}},
     select:{id:true,departmentId:true,employeeName:true,employeeCode:true,approved:true,manager:true},
     orderBy:[{departmentId:'asc'},{employeeName:'asc'}]}):Promise.resolve([]),
    tx.officeLocation.findMany({where:{department},orderBy:{code:'asc'}}),
   ]);
   return {departments,shifts,closures,members,locations};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async registerShift(token:string,b:Record<string,unknown>){const u=await this.actor(token),membershipId=field(b.membershipId),locationId=field(b.locationId),startsAt=new Date(field(b.startsAt)),endsAt=new Date(field(b.endsAt));if(!Number.isFinite(+startsAt)||!Number.isFinite(+endsAt)||endsAt<=startsAt||+endsAt-+startsAt>24*3600000)throw new BadRequestException('Ca phải dài hơn 0 và tối đa 24 giờ');return this.db.$transaction(async tx=>{const m=await tx.officeMembership.findUnique({where:{id:membershipId},include:{user:true}});if(!m?.approved||!m.user.active)throw new ForbiddenException();const own=await this.scope(tx,u,m.departmentId);if(u.role!=='ADMIN'&&!own?.manager&&m.userId!==u.id)throw new ForbiddenException();const loc=await tx.officeLocation.findUnique({where:{id:locationId}});if(!loc?.active||loc.departmentId!==m.departmentId)throw new BadRequestException('Địa điểm không hợp lệ');await fence(tx);
 const editId=b.editId?field(b.editId):null;
 const breakMinutes=b.breakMinutes??0;if(typeof breakMinutes!=='number'||!Number.isSafeInteger(breakMinutes)||breakMinutes<0||breakMinutes>(+endsAt-+startsAt)/60000)throw new BadRequestException('Thời gian nghỉ không hợp lệ');
 const note=b.note===undefined||b.note===''?'':field(b.note,1000);
 if(editId){const old=await tx.officeShift.findUnique({where:{id:editId}});if(!old||old.membershipId!==membershipId)throw new ForbiddenException();if(await tx.officeAttendance.findFirst({where:{shiftId:editId}}))throw new BadRequestException('Ca đã có chấm công');await this.payrollGuard(tx,m.departmentId,old.startsAt,old.endsAt);await this.payrollGuard(tx,m.departmentId,startsAt,endsAt);if(u.role!=='ADMIN'&&((!own?.manager&&old.startsAt<=new Date())||(await tx.officeScheduleClosure.findUnique({where:{departmentId_day:{departmentId:m.departmentId,day:dayKey(old.startsAt)}}}))?.closed))throw new ForbiddenException('Ca đã bắt đầu hoặc lịch đã chốt');}
 if(startsAt<=new Date()&&!(editId&&(u.role==='ADMIN'||own?.manager)))throw new BadRequestException('Ca đã bắt đầu');
 const day=dayKey(startsAt),{start,end}=bounds(day);
 const closure=await tx.officeScheduleClosure.findUnique({where:{departmentId_day:{departmentId:m.departmentId,day}}});
 if(closure?.closed&&u.role!=='ADMIN')throw new ForbiddenException('Lịch đã chốt');
 const replay=await tx.officeShift.findFirst({where:{...(editId?{id:editId}:{}),membershipId,locationId,startsAt,endsAt,breakMinutes,note}});
 if(replay)return replay;
 const quota=await tx.officeQuota.findUnique({where:{locationId_day:{locationId,day}}});
 if(!quota||quota.capacity===0)throw new BadRequestException('Địa điểm chưa mở đăng ký');
 const occupied=await tx.officeShift.findMany({where:{locationId,startsAt:{gte:start,lt:end},...(editId?{id:{not:editId}}:{})},select:{membershipId:true},distinct:['membershipId']});
 if(!occupied.some(x=>x.membershipId===membershipId)&&occupied.length>=quota.capacity)throw new BadRequestException('Đã hết quota');

 const overlap=await tx.officeShift.findFirst({where:{...(editId?{id:{not:editId}}:{}),membership:{userId:m.userId},startsAt:{lt:endsAt},endsAt:{gt:startsAt}}});if(overlap)throw new BadRequestException('Ca làm bị chồng lấn');const data={membershipId,locationId,startsAt,endsAt,breakMinutes,note};const shift=editId?await tx.officeShift.update({where:{id:editId},data}):await tx.officeShift.create({data});await tx.audit.create({data:{userId:u.id,action:editId?'EDIT':'CREATE',entity:'OfficeShift',entityId:shift.id}});if(m.userId!==u.id)await tx.officeNotification.create({data:{userId:m.userId,kind:'SCHEDULE_CHANGE',title:editId?'Ca làm của bạn đã được cập nhật':'Bạn có ca làm mới',entityId:shift.id}});return shift},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 async quota(token:string,locationId:string,dayInput:string){const u=await this.actor(token),day=validDay(dayInput);const loc=await this.db.officeLocation.findUnique({where:{id:locationId}});if(!loc)throw new ForbiddenException();await this.scope(this.db,u,loc.departmentId);const {start,end}=bounds(day);const [q,rows,closure]=await this.db.$transaction([this.db.officeQuota.findUnique({where:{locationId_day:{locationId,day}}}),this.db.officeShift.findMany({where:{locationId,startsAt:{gte:start,lt:end}},select:{membershipId:true},distinct:['membershipId']}),this.db.officeScheduleClosure.findUnique({where:{departmentId_day:{departmentId:loc.departmentId,day}}})],{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});return {day,capacity:q?.capacity??null,registered:rows.length,remaining:Math.max(0,(q?.capacity??0)-rows.length),closed:closure?.closed??false}}
 async quotaRange(token:string,locationId:string,fromValue:string,toValue:string){
  const user=await this.actor(token),from=validDay(fromValue),to=validDay(toValue);
  const start=bounds(from).start,end=bounds(to).end;
  const length=(+end-+start)/86400000;
  if(length<1||length>32)throw new BadRequestException('Khoảng lịch tối đa 32 ngày');
  return this.db.$transaction(async tx=>{
   const location=await tx.officeLocation.findUnique({where:{id:locationId}});
   if(!location)throw new ForbiddenException();
   await this.scope(tx,user,location.departmentId);
   const days={gte:from,lte:to};
   const [quotas,closures,shifts]=await Promise.all([
    tx.officeQuota.findMany({where:{locationId,day:days}}),
    tx.officeScheduleClosure.findMany({where:{departmentId:location.departmentId,day:days}}),
    tx.officeShift.findMany({where:{locationId,startsAt:{gte:start,lt:end}},select:{membershipId:true,startsAt:true}}),
   ]);
   const registered=new Map<string,Set<string>>();
   for(const shift of shifts){
    const day=dayKey(shift.startsAt);
    const people=registered.get(day)??new Set<string>();
    people.add(shift.membershipId);registered.set(day,people);
   }
   return Array.from({length},(_,index)=>{
    const day=dayKey(new Date(+start+index*86400000));
    const capacity=quotas.find(q=>q.day===day)?.capacity??null;
    const count=registered.get(day)?.size??0;
    return {day,capacity,registered:count,remaining:Math.max(0,(capacity??0)-count),closed:closures.find(c=>c.day===day)?.closed??false};
   });
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async saveQuota(token:string,b:Record<string,unknown>){
  const user=await this.actor(token),locationId=field(b.locationId),capacity=b.capacity;
  if(typeof capacity!=='number'||!Number.isSafeInteger(capacity)||capacity<0||capacity>100000)throw new BadRequestException('Hạn mức không hợp lệ');
  const days=Array.isArray(b.days)?[...new Set(b.days.map(validDay))]:[validDay(b.day)];
  if(!days.length||days.length>31)throw new BadRequestException('Chọn từ 1 đến 31 ngày');
  return this.db.$transaction(async tx=>{
   await fence(tx);
   const location=await tx.officeLocation.findUnique({where:{id:locationId}});
   if(!location)throw new ForbiddenException();
   await this.scope(tx,user,location.departmentId,true);
   const rows=[];
   for(const day of days){
    const closure=await tx.officeScheduleClosure.findUnique({where:{departmentId_day:{departmentId:location.departmentId,day}}});
    if(closure?.closed&&user.role!=='ADMIN')throw new ForbiddenException('Lịch ngày '+day+' đã chốt');
    const {start,end}=bounds(day);
    const registrations=await tx.officeShift.findMany({where:{locationId,startsAt:{gte:start,lt:end}},select:{membershipId:true},distinct:['membershipId']});
    if(registrations.length>capacity)throw new BadRequestException('Ngày '+day+' đã có '+registrations.length+' người đăng ký');
    rows.push(await tx.officeQuota.upsert({where:{locationId_day:{locationId,day}},create:{locationId,day,capacity},update:{capacity}}));
    await tx.audit.create({data:{userId:user.id,action:'SAVE',entity:'OfficeQuota',entityId:locationId+':'+day}});
   }
   return Array.isArray(b.days)?rows:rows[0];
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async saveCompanyQuota(token:string,input:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const {period,capacity}=input;
  if(period!=='week'&&period!=='month')throw new BadRequestException('Chọn tuần hoặc tháng.');
  if(typeof capacity!=='number'||!Number.isSafeInteger(capacity)||capacity<0||capacity>100000)
   throw new BadRequestException('Hạn mức không hợp lệ.');
  const anchor=new Date(validDay(input.day)+'T00:00:00Z');
  const first=new Date(anchor);
  if(period==='week')first.setUTCDate(first.getUTCDate()-(first.getUTCDay()+6)%7);
  else first.setUTCDate(1);
  const end=new Date(first);
  if(period==='week')end.setUTCDate(end.getUTCDate()+7);
  else end.setUTCMonth(end.getUTCMonth()+1);
  const startDay=validDay(first.toISOString().slice(0,10));
  const endDay=validDay(end.toISOString().slice(0,10));
  const days=Array.from({length:(+end-+first)/86400000},
   (_,offset)=>new Date(+first+offset*86400000).toISOString().slice(0,10));

  return this.db.$transaction(async tx=>{
   await fence(tx);
   // An active department with no locations still needs a quota key. Never
   // reactivate an archived site or bypass a configured attendance geofence.
   if(capacity>0){
    const empty=await tx.officeDepartment.findMany({
     where:{active:true,locations:{none:{}}},select:{id:true},
    });
    if(empty.length){
     await tx.officeLocation.createMany({data:empty.map(({id})=>({
      departmentId:id,code:'DEPARTMENT_SCHEDULE',name:'Lịch phòng ban',address:'',active:true,
     })),skipDuplicates:true});
    }
   }
   const departments=await tx.officeDepartment.findMany({
    where:{active:true},select:{name:true,locations:{where:{active:true},select:{id:true,name:true}}},
   });
   const locations=departments.flatMap(department=>department.locations.map(location=>({...location,department:department.name})));
   if(!locations.length)throw new BadRequestException('Không có phòng ban đủ điều kiện để thiết lập hạn mức. Kiểm tra trạng thái phòng ban và địa điểm đã ngừng hoạt động.');
   const locationIds=locations.map(location=>location.id);
   const shifts=await tx.officeShift.findMany({
    where:{locationId:{in:locationIds},startsAt:{gte:bounds(startDay).start,lt:bounds(endDay).start}},
    select:{locationId:true,startsAt:true,membershipId:true},
   });
   const registrations=new Map<string,Set<string>>();
   const locationById=new Map(locations.map(location=>[location.id,location]));
   for(const shift of shifts){
    const day=dayKey(shift.startsAt),key=shift.locationId+':'+day;
    const people=registrations.get(key)??new Set<string>();
    people.add(shift.membershipId);
    registrations.set(key,people);
    if(people.size>capacity){
     const location=locationById.get(shift.locationId)!;
     throw new BadRequestException('Hạn mức thấp hơn số người đã đăng ký tại '+location.department+' / '+location.name+' ngày '+day+'.');
    }
   }
   await tx.officeQuota.updateMany({
    where:{locationId:{in:locationIds},day:{gte:startDay,lt:endDay},capacity:{not:capacity}},data:{capacity},
   });
   for(let index=0;index<locations.length;index+=100){
    await tx.officeQuota.createMany({
     data:locations.slice(index,index+100).flatMap(location=>days.map(day=>({locationId:location.id,day,capacity}))),
     skipDuplicates:true,
    });
   }
   await tx.audit.create({data:{userId:user.id,action:'SAVE_COMPANY_QUOTA',entity:'OfficeQuota',
    entityId:period+':'+startDay+':'+endDay+':'+capacity}});
   return {locations:locations.length,departments:departments.filter(department=>department.locations.length).length,
    days:days.length,excludedDepartments:departments.filter(department=>!department.locations.length).map(department=>department.name)};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000});
 }
 async closeSchedule(token:string,body:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const day=validDay(body.day),closed=body.closed,company=body.company===true;
  if(typeof closed!=='boolean')throw new BadRequestException();
  const departmentId=company?null:field(body.departmentId);
  const date=new Date(day),monday=+date-((date.getUTCDay()+6)%7)*86400000;
  const days=company||body.week===true
   ?Array.from({length:7},(_,i)=>new Date(monday+i*86400000).toISOString().slice(0,10)):[day];
  return this.db.$transaction(async tx=>{
   await fence(tx);
   if(departmentId)await this.scope(tx,user,departmentId,true);
   const ids=departmentId?[departmentId]:(await tx.officeDepartment.findMany({where:{active:true},select:{id:true}})).map(d=>d.id);
   if(!ids.length)throw new BadRequestException('Chưa có phòng ban đang hoạt động');
   await tx.officeScheduleClosure.updateMany({where:{departmentId:{in:ids},day:{in:days}},data:{closed}});
   await tx.officeScheduleClosure.createMany({data:ids.flatMap(id=>days.map(d=>({departmentId:id,day:d,closed}))),skipDuplicates:true});
   await tx.audit.createMany({data:ids.map(id=>({userId:user.id,action:closed?'CLOSE':'REOPEN',entity:'OfficeSchedule',entityId:id+':'+days[0]}))});
   const rows=await tx.officeScheduleClosure.findMany({where:{departmentId:{in:ids},day:{in:days}},orderBy:[{departmentId:'asc'},{day:'asc'}]});
   return company||body.week===true?rows:rows[0];
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000});
 }
 async scheduleHistory(token:string,departmentId:string){
  const user=await this.actor(token);
  await this.scope(this.db,user,departmentId,true);
  return this.db.audit.findMany({
   where:{entity:'OfficeSchedule',entityId:{startsWith:departmentId+':'}},
   select:{id:true,action:true,entityId:true,createdAt:true,user:{select:{email:true}}},
   orderBy:{createdAt:'desc'},take:100,
  });
 }
 async cancelShift(token:string,id:string){const u=await this.actor(token);return this.db.$transaction(async tx=>{await fence(tx);const shift=await tx.officeShift.findUnique({where:{id},include:{membership:true}});if(!shift)throw new BadRequestException('Không tìm thấy ca');const own=await this.scope(tx,u,shift.membership.departmentId);await this.payrollGuard(tx,shift.membership.departmentId,shift.startsAt,shift.endsAt);if(await tx.officeAttendance.findFirst({where:{shiftId:id}}))throw new BadRequestException('Ca đã có chấm công, không thể xóa');const privileged=u.role==='ADMIN'||!!own?.manager;if(!privileged&&(shift.membership.userId!==u.id||shift.startsAt<=new Date()))throw new ForbiddenException();if(u.role!=='ADMIN'){const closure=await tx.officeScheduleClosure.findUnique({where:{departmentId_day:{departmentId:shift.membership.departmentId,day:dayKey(shift.startsAt)}}});if(closure?.closed)throw new ForbiddenException('Lịch đã chốt')}await tx.audit.create({data:{userId:u.id,action:'CANCEL',entity:'OfficeShift',entityId:id}});await tx.officeShift.delete({where:{id}});if(shift.membership.userId!==u.id)await tx.officeNotification.create({data:{userId:shift.membership.userId,kind:'SCHEDULE_CHANGE',title:'Ca làm của bạn đã bị hủy',entityId:id}});return {ok:true}},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 private gps(b:Record<string,unknown>){
 const {latitude,longitude,accuracy}=b;
 if(typeof latitude!=='number'||!Number.isFinite(latitude)||Math.abs(latitude)>90||typeof longitude!=='number'||!Number.isFinite(longitude)||Math.abs(longitude)>180||typeof accuracy!=='number'||!Number.isFinite(accuracy)||accuracy<0)throw new BadRequestException('GPS không hợp lệ');
 return {latitude,longitude,accuracy};
 }
 private checkLocation(gps:ReturnType<OfficeService['gps']>,location?:{latitude:number|null;longitude:number|null;radiusMeters:number|null}|null){
  if(!location||location.latitude==null||location.longitude==null||location.radiusMeters==null)return false;
  const rad=Math.PI/180,lat=(gps.latitude-location.latitude)*rad,lng=(gps.longitude-location.longitude)*rad;
  const a=Math.sin(lat/2)**2+Math.cos(gps.latitude*rad)*Math.cos(location.latitude*rad)*Math.sin(lng/2)**2;
  const meters=12742000*Math.asin(Math.sqrt(Math.min(1,a)));
  if(gps.accuracy>location.radiusMeters)throw new BadRequestException('GPS chưa đủ chính xác. Hãy thử lại ở nơi thông thoáng.');
  if(meters>location.radiusMeters)throw new BadRequestException('Bạn đang ở ngoài khu vực chấm công của ca.');
  return true;
 }
 private async checkInShift(tx:Prisma.TransactionClient,membershipId:string,shiftId:string|null,now:Date){
  if(!shiftId)return null;
  const shift=await tx.officeShift.findUnique({where:{id:shiftId},include:{location:true}});
  if(!shift||shift.membershipId!==membershipId||now>=shift.endsAt||dayKey(now)!==dayKey(shift.startsAt))throw new BadRequestException('Ca đã hết giờ hoặc không hợp lệ.');
  if(await tx.officeAttendance.findFirst({where:{shiftId}}))throw new BadRequestException('Ca đã chấm công.');
  return shift;
 }
 async attendanceShifts(token:string,departmentId:string){
  const user=await this.actor(token);
  await this.scope(this.db,user,departmentId);
  const {start,end}=bounds(dayKey(new Date()));
  return this.db.officeShift.findMany({
   where:{membership:{userId:user.id,departmentId,approved:true},startsAt:{gte:start,lt:end}},
   select:{id:true,membershipId:true,startsAt:true,endsAt:true,breakMinutes:true,location:{select:{name:true}}},
   orderBy:{startsAt:'asc'},
  });
 }
 async attendanceCheck(token:string,b:Record<string,unknown>){
  const user=await this.actor(token),membershipId=field(b.membershipId),gps=this.gps(b);
  return this.db.$transaction(async tx=>{
   const member=await tx.officeMembership.findUnique({where:{id:membershipId}});
   if(!member?.approved||member.userId!==user.id)throw new ForbiddenException();
   await this.scope(tx,user,member.departmentId);
   const now=new Date(),open=await tx.officeAttendance.findFirst({where:{membership:{userId:user.id},actualOut:null},include:{shift:{include:{location:true}}}});
   if(open){
    if(open.membershipId!==membershipId)throw new BadRequestException('Hãy chấm công ra tại phòng ban đang có ca mở.');
    try{attendanceMinutes(open.actualIn,now,open.breakMinutes)}catch{throw new BadRequestException('Chưa đủ thời gian làm việc hoặc nghỉ để chấm công ra.')}
    const savedEnd=open.workPlan?await tx.setting.findUnique({where:{key:'office-planned-end:'+open.id}}):null;
    const end=typeof savedEnd?.value==='string'?new Date(savedEnd.value):open.shift?.endsAt;
    return {attendanceId:open.id,locationVerified:this.checkLocation(gps,open.shift?.location),
     time:end&&now<end?'EARLY_OUT':'OUT',needsReason:false};
   }
   const shift=await this.checkInShift(tx,membershipId,b.shiftId?field(b.shiftId):null,now);
   const policy=await tx.setting.findUnique({where:{key:'office-pay-policy:'+member.id+':'+monthOf(now)}});
   const commission=(policy?.value as {commission?:string}|undefined)?.commission??'0';
   const regularRate=Prisma.Decimal.max(0,member.hourlyRate.minus(commission)).toString();
   return {attendanceId:null,regularRate,locationVerified:this.checkLocation(gps,shift?.location),
    time:!shift?'UNSCHEDULED':requiresApproval(now,shift.startsAt)?'LATE':now<shift.startsAt?'EARLY':'ON_TIME',
    needsReason:!shift||requiresApproval(now,shift.startsAt)};
  });
 }
 private evidence(b:Record<string,unknown>,kind:string,now:Date){
 const {latitude,longitude,accuracy}=this.gps(b);
 const photo=field(b.photo,2800000),match=/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
 if(!match)throw new BadRequestException('Cần ảnh JPEG hoặc PNG');
 const data=Buffer.from(match[2],'base64');if(data.length>2*1024*1024||data.length<8||(match[1]==='jpeg'?!data.subarray(0,3).equals(Buffer.from([255,216,255])):!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))))throw new BadRequestException('Ảnh không hợp lệ');
 const expiresAt=new Date(now);expiresAt.setUTCMonth(expiresAt.getUTCMonth()+2);
 return {kind,capturedAt:now,latitude,longitude,accuracy,mime:'image/'+match[1],data,expiresAt};
 }
 async checkIn(token:string,b:Record<string,unknown>){const u=await this.actor(token),membershipId=field(b.membershipId),shiftId=b.shiftId?field(b.shiftId):null;return this.db.$transaction(async tx=>{await fence(tx);const now=new Date(),m=await tx.officeMembership.findUnique({where:{id:membershipId}});if(!m?.approved||m.userId!==u.id)throw new ForbiddenException();await this.scope(tx,u,m.departmentId);if(await tx.officeAttendance.findFirst({where:{membership:{userId:u.id},actualOut:null}}))throw new BadRequestException('Đang có ca chưa check-out');const shift=await this.checkInShift(tx,membershipId,shiftId,now);this.checkLocation(this.gps(b),shift?.location);const lateOrOutside=!shift||requiresApproval(now,shift.startsAt);const reason=lateOrOutside?field(b.reason,1000):'';const evidence=this.evidence(b,'IN',now);const breakMinutes=shift?.breakMinutes??b.breakMinutes??0;if(typeof breakMinutes!=='number'||!Number.isSafeInteger(breakMinutes)||breakMinutes<0||breakMinutes>1440)throw new BadRequestException('Thời gian nghỉ không hợp lệ');const workPlan=await this.workPlan(tx,b.workPlan,m.departmentId,breakMinutes);const pending=lateOrOutside||!!workPlan?.overtimeMinutes;const plannedEnd=workPlan?new Date(+now+(workPlan.regularMinutes+workPlan.overtimeMinutes+breakMinutes)*60000):shift?.endsAt??(typeof b.plannedEnd==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(b.plannedEnd)?new Date(dayKey(now)+'T'+b.plannedEnd+':00+07:00'):null);if(!shift&&plannedEnd&&(+plannedEnd-+now<breakMinutes*60000||plannedEnd<=now))throw new BadRequestException('Giờ ra dự kiến hoặc thời gian nghỉ không hợp lệ');const a=await tx.officeAttendance.create({data:{membershipId,shiftId,actualIn:now,breakMinutes,workPlan,status:pending?'OPEN_PENDING':'OPEN',reason,evidence:{create:evidence}}});if(plannedEnd)await tx.setting.create({data:{key:'office-planned-end:'+a.id,value:plannedEnd.toISOString()}});await tx.audit.create({data:{userId:u.id,action:'CHECK_IN',entity:'OfficeAttendance',entityId:a.id}});await this.notifyManagers(tx,m.departmentId,u.id,'CHECK_IN',pending?'Có chấm công vào cần kiểm tra':'Nhân viên đã chấm công vào',a.id);return a},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async checkOut(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token);return this.db.$transaction(async tx=>{await fence(tx);const a=await tx.officeAttendance.findUnique({where:{id},include:{membership:true,shift:{include:{location:true}}}});if(!a||a.membership.userId!==u.id||!a.membership.approved)throw new ForbiddenException();await this.scope(tx,u,a.membership.departmentId);if(a.actualOut)throw new BadRequestException('Đã check-out');const now=new Date(),evidence=this.evidence(b,'OUT',now);this.checkLocation(evidence,a.shift?.location);let paidMinutes:number;try{paidMinutes=attendanceMinutes(a.actualIn,now,a.breakMinutes)}catch{throw new BadRequestException('Khoảng thời gian làm việc hoặc nghỉ không hợp lệ')}const row=await tx.officeAttendance.update({where:{id},data:{actualOut:now,paidMinutes,status:a.status==='OPEN_PENDING'?'PENDING':'APPROVED',evidence:{create:evidence}}});await tx.audit.create({data:{userId:u.id,action:'CHECK_OUT',entity:'OfficeAttendance',entityId:id}});await this.notifyManagers(tx,a.membership.departmentId,u.id,'CHECK_OUT',row.status==='PENDING'?'Có chấm công chờ duyệt':'Nhân viên đã chấm công ra',id);return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async attendance(token:string,departmentId:string,month:string){
  const user=await this.actor(token),{start,end}=attendancePeriod(month);
  return this.db.$transaction(async tx=>{
   const own=await this.scope(tx,user,departmentId);
   const manages=user.role==='ADMIN'||!!own?.manager;
   const rows=await tx.officeAttendance.findMany({
    where:{membership:{departmentId,...(manages?{}:{userId:user.id})},actualIn:{lt:end},OR:[{actualOut:null},{actualOut:{gte:start}}]},
    include:{shift:{select:{endsAt:true}},membership:{select:{employeeCode:true,employeeName:true,userId:true}},
     evidence:{select:{id:true,kind:true,capturedAt:true,latitude:true,longitude:true,accuracy:true,expiresAt:true}}},
    orderBy:{actualIn:'desc'},take:1000,
   });
   const [settings,finalized]=await Promise.all([
    tx.setting.findMany({where:{key:{in:rows.flatMap(row=>['office-planned-end:'+row.id,'office-edit-grant:'+row.id])}}}),
    tx.officePayrollPeriod.findMany({where:{departmentId,status:'FINALIZED'},select:{month:true}}),
   ]);
   const values=new Map(settings.map(row=>[row.key,row.value]));
   return rows.map(({membership:{userId,...membership},...row})=>{
    const grant=values.get('office-edit-grant:'+row.id) as {active?:boolean}|undefined;
    const owner=userId===user.id;
    const activeGrant=grant?.active===true;
    const range=row.actualOut?payrollMonths(row.actualIn,row.actualOut):null;
    const editable=!!range&&!finalized.some(period=>period.month>=range.gte&&period.month<=range.lte);
    return {...row,membership,plannedEnd:values.get('office-planned-end:'+row.id)??row.shift?.endsAt??null,
     canEdit:editable&&((row.overtimeRate!==null||plannedOvertime(row.workPlan))?user.role==='ADMIN':manages||(owner&&activeGrant)),
     canGrantEdit:user.role==='ADMIN'&&editable&&row.overtimeRate===null&&!plannedOvertime(row.workPlan)&&!activeGrant,
     editGrantActive:(owner||manages)&&activeGrant,
    };
   });
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 private async exportActor(token:string){
  const user=await this.actor(token);
  if(!hasRole(user,'ADMIN','ACCOUNTANT'))throw new ForbiddenException();
  return user;
 }
 async peopleSummary(token:string,month:string,kind:'attendance'|'payroll',personId?:string){
  const actor=await this.actor(token);
  const privileged=hasRole(actor,'ADMIN','ACCOUNTANT');
  if(personId&&personId!==actor.id&&!privileged)throw new ForbiddenException();
  const {start,end}=attendancePeriod(month);
  const person=personId||actor.id;
  return this.db.$transaction(async tx=>{
   const people=privileged?await tx.user.findMany({
    where:{officeMemberships:{some:{}}},select:{id:true,email:true},orderBy:{email:'asc'},
   }):[];
   const memberships=await tx.officeMembership.findMany({where:{userId:person},
    include:{department:{select:{name:true}}},orderBy:{department:{name:'asc'}}});
   if(kind==='attendance'){
    const records=await tx.officeAttendance.groupBy({by:['membershipId','status'],
     where:{membership:{userId:person},actualIn:{gte:start,lt:end}},_count:{_all:true},_sum:{paidMinutes:true}});
    const rows=memberships.map(member=>{
     const groups=records.filter(row=>row.membershipId===member.id);
     return {department:member.department.name,employeeName:member.employeeName,employeeCode:member.employeeCode,
      records:groups.reduce((n,row)=>n+row._count._all,0),minutes:groups.find(row=>row.status==='APPROVED')?._sum.paidMinutes??0,
      pending:groups.filter(row=>['OPEN','OPEN_PENDING','PENDING'].includes(row.status)).reduce((n,row)=>n+row._count._all,0)};
    });
    return {people,rows,totals:{records:rows.reduce((n,row)=>n+row.records,0),minutes:rows.reduce((n,row)=>n+row.minutes,0),
     pending:rows.reduce((n,row)=>n+row.pending,0)}};
   }
   const rows=[];
   for(const member of memberships){
    const period=await tx.officePayrollPeriod.findUnique({where:{departmentId_month:{departmentId:member.departmentId,month}},
     include:{payslips:{where:{membershipId:member.id},include:{payments:{select:{amount:true}}}}}});
    const slip=period?.status==='FINALIZED'?period.payslips[0]:undefined;
    if(period?.status==='FINALIZED'&&!slip)continue;
    const preview=slip?undefined:(await this.calculatePayroll(tx,actor,member.departmentId,month,true,person))[0];
    const salary=slip??preview;
    if(!salary)continue;
    const paid=slip?.payments.reduce((sum,payment)=>sum.plus(payment.amount),new Prisma.Decimal(0))??new Prisma.Decimal(0);
    rows.push({department:member.department.name,employeeName:member.employeeName,employeeCode:member.employeeCode,
     minutes:salary.minutes,net:salary.net,paid,finalized:!!slip,blocked:preview?.blocked??0});
   }
   return {people,rows,totals:{minutes:rows.reduce((n,row)=>n+row.minutes,0),
    net:rows.reduce((n,row)=>n.plus(row.net),new Prisma.Decimal(0)),
    paid:rows.reduce((n,row)=>n.plus(row.paid),new Prisma.Decimal(0))}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:20000});
 }
 async companyAttendance(token:string,month:string){
  await this.exportActor(token);
  const {start,end}=attendancePeriod(month);
  return this.db.$transaction(async tx=>{
   const identity={employeeCode:true,employeeName:true,department:{select:{name:true}}} as const;
   const [rows,roster]=await Promise.all([
    tx.officeAttendance.findMany({
     where:{actualIn:{lt:end},OR:[{actualOut:null},{actualOut:{gte:start}}]},
     select:{membershipId:true,actualIn:true,actualOut:true,breakMinutes:true,paidMinutes:true,status:true,
      membership:{select:identity}},
     orderBy:[{membership:{department:{code:'asc'}}},{membership:{employeeCode:'asc'}},{actualIn:'asc'},{id:'asc'}],take:10001,
    }),
    tx.officeMembership.findMany({
     where:{approved:true,user:{active:true},department:{active:true}},
     select:{id:true,...identity},orderBy:[{department:{code:'asc'}},{employeeCode:'asc'}],take:10001,
    }),
   ]);
   const present=new Set(rows.map(r=>r.membershipId));
   const missing=roster.filter(m=>!present.has(m.id));
   if(rows.length+missing.length>10000)throw new BadRequestException('Báo cáo vượt 10.000 bản ghi.');
   return [...rows.map(({membershipId,...row})=>row),
    ...missing.map(({id,...membership})=>({membership,actualIn:null,actualOut:null,breakMinutes:null,paidMinutes:null,status:'NO_ATTENDANCE'}))];
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async companyPayroll(token:string,period:string){
  const user=await this.exportActor(token);
  const annual=/^20\d{2}$/.test(period);
  if(!annual)validDay(period+'-01');
  return this.db.$transaction(async tx=>{
   const periods=await tx.officePayrollPeriod.findMany({
    where:{status:'FINALIZED',month:annual?{startsWith:period+'-'}:period},
    include:{department:{select:{name:true}},payslips:{
     include:{membership:{select:{employeeCode:true,employeeName:true}},payments:{select:{amount:true}}},
     orderBy:{membership:{employeeCode:'asc'}},
    }},orderBy:[{month:'asc'},{department:{code:'asc'}}],
   });
   const rows=periods.flatMap(p=>p.payslips.map(s=>{
    const paid=s.payments.reduce((sum,payment)=>sum.plus(payment.amount),new Prisma.Decimal(0));
    return {month:p.month,department:p.department.name,...s.membership,minutes:s.minutes,basePay:s.gross.minus(s.commission),
     additions:s.additions,deductions:s.deductions,net:s.net,paid,finalized:true,blocked:0};
   }));
   if(!annual){
    const departments=await tx.officeDepartment.findMany({where:{active:true,id:{notIn:periods.map(p=>p.departmentId)}},orderBy:{code:'asc'}});
    for(const department of departments){
     const preview=await this.calculatePayroll(tx,user,department.id,period,true);
     rows.push(...preview.map(row=>({month:period,department:department.name,employeeCode:row.employeeCode,employeeName:row.employeeName,
      minutes:row.minutes,basePay:row.basePay,additions:row.additions,deductions:row.deductions,
      net:row.net,paid:new Prisma.Decimal(0),finalized:false,blocked:row.blocked})));
    }
   }
   if(rows.length>10000)throw new BadRequestException('Báo cáo vượt 10.000 dòng lương.');
   return rows;
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});
 }
 async attendanceReport(token:string,departmentId:string,month:string,membershipId?:string){
  const user=await this.actor(token),{start,end}=attendancePeriod(month);
  return this.db.$transaction(async tx=>{
   const own=await this.scope(tx,user,departmentId);
   const visible={departmentId,...(user.role==='ADMIN'||own?.manager?{}:{userId:user.id})};
   const member=membershipId?await tx.officeMembership.findFirst({
    where:{id:membershipId,...visible},select:{employeeCode:true,employeeName:true},
   }):null;
   if(membershipId&&!member)throw new ForbiddenException();
   const rows=await tx.officeAttendance.findMany({
    where:{membership:visible,membershipId:membershipId||undefined,actualIn:{lt:end},OR:[{actualOut:null},{actualOut:{gte:start}}]},
    select:{actualIn:true,actualOut:true,breakMinutes:true,paidMinutes:true,status:true,reason:true,
     membership:{select:{employeeCode:true,employeeName:true}}},
    orderBy:[{membership:{employeeCode:'asc'}},{actualIn:'asc'},{id:'asc'}],take:10001,
   });
   if(rows.length>10000)throw new BadRequestException('Chọn từng nhân viên để xuất tối đa 10.000 bản ghi.');
   return {member,rows};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async approveAttendance(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token);if(typeof b.approved!=='boolean')throw new BadRequestException();const reason=field(b.reason,1000),approved=b.approved;return this.db.$transaction(async tx=>{await fence(tx);const a=await tx.officeAttendance.findUnique({where:{id},include:{membership:true}});if(!a)throw new ForbiddenException();await this.scope(tx,u,a.membership.departmentId,true);if((a.overtimeRate!==null||plannedOvertime(a.workPlan))&&u.role!=='ADMIN')throw new ForbiddenException();if(a.status!=='PENDING'||!a.actualOut)throw new BadRequestException('Công không chờ duyệt');await this.payrollGuard(tx,a.membership.departmentId,a.actualIn,a.actualOut);const row=await tx.officeAttendance.update({where:{id},data:{status:approved?'APPROVED':'REJECTED'}});await tx.audit.create({data:{userId:u.id,action:approved?'APPROVE':'REJECT',entity:'OfficeAttendance',entityId:id}});await tx.setting.create({data:{key:'office-attendance-review:'+id+':'+randomUUID(),value:{reason,approved,reviewer:u.id,reviewedAt:new Date().toISOString()}}});await tx.officeNotification.create({data:{userId:a.membership.userId,kind:'ATTENDANCE_REVIEW',title:approved?'Chấm công đã được duyệt':'Chấm công không được duyệt',entityId:id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 async viewEvidence(token:string,id:string){const u=await this.actor(token);const e=await this.db.officeEvidence.findUnique({where:{id},include:{attendance:{include:{membership:true}}}});if(!e)throw new ForbiddenException();const m=e.attendance.membership,own=await this.scope(this.db,u,m.departmentId);if(u.role!=='ADMIN'&&!own?.manager&&m.userId!==u.id)throw new ForbiddenException();if(!e.data||e.expiresAt<=new Date())throw new BadRequestException('Ảnh đã hết hạn');return {photo:'data:'+e.mime+';base64,'+Buffer.from(e.data).toString('base64'),expiresAt:e.expiresAt}}
 async purgeEvidence(token:string){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();return this.db.$transaction(async tx=>{const result=await tx.officeEvidence.updateMany({where:{expiresAt:{lte:new Date()},data:{not:null}},data:{data:null}});await tx.audit.create({data:{userId:u.id,action:'PURGE_EXPIRED',entity:'OfficeEvidence',entityId:String(result.count)}});return result})}

 async grantAttendanceEdit(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token),reason=field(b.reason,1000);return this.db.$transaction(async tx=>{await fence(tx);const a=await tx.officeAttendance.findUnique({where:{id},include:{membership:true}});if(!a||!a.actualOut)throw new BadRequestException('Công chưa hoàn thành');if(a.overtimeRate!==null||plannedOvertime(a.workPlan))throw new ForbiddenException();await this.scope(tx,u,a.membership.departmentId,true);await this.payrollGuard(tx,a.membership.departmentId,a.actualIn,a.actualOut);const key='office-edit-grant:'+id;const grant=await tx.setting.upsert({where:{key},create:{key,value:{active:true,reason,by:u.id}},update:{value:{active:true,reason,by:u.id}}});await tx.audit.create({data:{userId:u.id,action:'GRANT_EDIT',entity:'OfficeAttendance',entityId:id}});await tx.officeNotification.create({data:{userId:a.membership.userId,kind:'ATTENDANCE_EDIT_GRANT',title:'Bạn được phép sửa một lần bản ghi chấm công',entityId:id}});return grant},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async editAttendance(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token),reason=field(b.reason,1000),actualIn=new Date(field(b.actualIn)),actualOut=new Date(field(b.actualOut)),breakMinutes=b.breakMinutes;if(!Number.isFinite(+actualIn)||!Number.isFinite(+actualOut)||actualOut>new Date()||typeof breakMinutes!=='number')throw new BadRequestException('Thời gian không hợp lệ');let paidMinutes:number;try{paidMinutes=attendanceMinutes(actualIn,actualOut,breakMinutes)}catch{throw new BadRequestException('Khoảng công không hợp lệ')}return this.db.$transaction(async tx=>{await fence(tx);const a=await tx.officeAttendance.findUnique({where:{id},include:{membership:true}});if(!a||!a.actualOut)throw new BadRequestException('Công chưa hoàn thành');const own=await this.scope(tx,u,a.membership.departmentId);if((a.overtimeRate!==null||plannedOvertime(a.workPlan))&&u.role!=='ADMIN')throw new ForbiddenException();const overtimeRate=a.overtimeRate===null?null:b.overtimeRate===undefined?a.overtimeRate:this.overtimeRate(b.overtimeRate);if(overtimeRate!==null)paidMinutes=this.payableOvertime(actualIn,actualOut,breakMinutes);if(b.workPlan!==undefined&&(u.role!=='ADMIN'||a.overtimeRate!==null))throw new ForbiddenException();const workPlan=await this.workPlan(tx,b.workPlan,a.membership.departmentId,breakMinutes);await this.payrollGuard(tx,a.membership.departmentId,a.actualIn,a.actualOut);await this.payrollGuard(tx,a.membership.departmentId,actualIn,actualOut);const privileged=u.role==='ADMIN'||own?.manager;if(!privileged&&a.membership.userId!==u.id)throw new ForbiddenException();const key='office-edit-grant:'+id;const grant=await tx.setting.findUnique({where:{key}});if(!privileged&&(!grant||!(grant.value as {active?:boolean})?.active))throw new ForbiddenException('Chưa được cấp quyền chỉnh sửa');if(await tx.officeAttendance.findFirst({where:{id:{not:id},membership:{userId:a.membership.userId},actualIn:{lt:actualOut},OR:[{actualOut:null},{actualOut:{gt:actualIn}}]}}))throw new BadRequestException('Công bị chồng lấn');const row=await tx.officeAttendance.update({where:{id},data:{actualIn,actualOut,breakMinutes,paidMinutes,overtimeRate,workPlan,status:'PENDING',reason}});if(grant)await tx.setting.update({where:{key},data:{value:{active:false,consumedBy:u.id}}});const audit=await tx.audit.create({data:{userId:u.id,action:'EDIT',entity:'OfficeAttendance',entityId:id}});await tx.setting.create({data:{key:'office-edit-history:'+audit.id,value:{reason,before:{actualIn:a.actualIn.toISOString(),actualOut:a.actualOut.toISOString(),breakMinutes:a.breakMinutes,paidMinutes:a.paidMinutes,workPlan:a.workPlan,overtimeRate:a.overtimeRate?.toString()??null,status:a.status,reason:a.reason},after:{actualIn:actualIn.toISOString(),actualOut:actualOut.toISOString(),breakMinutes,paidMinutes,workPlan:workPlan??a.workPlan,overtimeRate:overtimeRate?.toString()??null,status:'PENDING',reason}}}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 private async workPlan(tx:Prisma.TransactionClient,value:unknown,departmentId:string,breakMinutes:number){
  if(value===undefined)return undefined;
  const plan=value as Partial<WorkPlan>|null;
  if(!plan||typeof plan.regularMinutes!=='number'||typeof plan.overtimeMinutes!=='number'||
   !Number.isSafeInteger(plan.regularMinutes)||!Number.isSafeInteger(plan.overtimeMinutes)||
   plan.regularMinutes<0||plan.overtimeMinutes<0||plan.regularMinutes+plan.overtimeMinutes<=0||
   plan.regularMinutes+plan.overtimeMinutes+breakMinutes>1440)
   throw new BadRequestException('Tổng giờ dự kiến và giờ nghỉ phải lớn hơn 0 và tối đa 24 giờ.');
  let overtimeRate:null|string=null;
  if(plan.overtimeMinutes){
   const fallback=!plan.overtimeRate?await tx.setting.findUnique({where:{key:'office-overtime-rate:'+departmentId}}):null;
   overtimeRate=this.overtimeRate(plan.overtimeRate||fallback?.value).toString();
  }
  return {regularMinutes:plan.regularMinutes,overtimeMinutes:plan.overtimeMinutes,overtimeRate};
 }
 private overtimeRate(value:unknown){
  if(typeof value!=='string'||!/^\d{1,12}(\.\d{1,2})?$/.test(value)||Number(value)<=0)
   throw new BadRequestException('Đơn giá ngoài giờ phải lớn hơn 0.');
  return new Prisma.Decimal(value);
 }
 private payableOvertime(start:Date,end:Date,rest:number){
  if(monthOf(start)!==monthOf(new Date(+end-1)))throw new BadRequestException('Hãy tách công ngoài giờ thành hai dòng khi giao tháng.');
  const minutes=Math.floor((+end-+start)/60000)-rest;
  if(!Number.isSafeInteger(rest)||rest<0||minutes<=0||+end-+start>86400000)
   throw new BadRequestException('Ca ngoài giờ tối đa 24 giờ và phải có phút công dương.');
  return minutes;
 }
 async overtimePolicy(token:string,departmentId:string,input?:Record<string,unknown>){
  const user=await this.actor(token);
  await this.scope(this.db,user,departmentId);
  const key='office-overtime-rate:'+departmentId;
  if(input===undefined){
   const row=await this.db.setting.findUnique({where:{key}});
   return {rate:typeof row?.value==='string'?row.value:''};
  }
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const rate=input.rate===''?'':this.overtimeRate(input.rate).toString();
  return this.db.$transaction(async tx=>{
   await tx.setting.upsert({where:{key},create:{key,value:rate},update:{value:rate}});
   await tx.audit.create({data:{userId:user.id,action:'OVERTIME_POLICY',entity:'OfficeDepartment',entityId:departmentId}});
   return {rate};
  });
 }
 async supplementAttendance(token:string,b:Record<string,unknown>){
  const user=await this.actor(token);
  return this.db.$transaction(async tx=>{
   await fence(tx);
   return this.supplement(tx,user,b);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 private async supplement(tx:Prisma.TransactionClient,user:{id:string;role:string},b:Record<string,unknown>){
  const membershipId=field(b.membershipId),reason=field(b.reason,1000);
  const actualIn=new Date(field(b.actualIn)),actualOut=new Date(field(b.actualOut)),breakMinutes=b.breakMinutes;
  if(!Number.isFinite(+actualIn)||!Number.isFinite(+actualOut)||actualOut>new Date()||typeof breakMinutes!=='number')
   throw new BadRequestException('Thời gian không hợp lệ');
  const overtime=b.overtime===true;
  let paidMinutes:number;
  if(overtime)paidMinutes=this.payableOvertime(actualIn,actualOut,breakMinutes);
  else try{paidMinutes=attendanceMinutes(actualIn,actualOut,breakMinutes)}
  catch{throw new BadRequestException('Khoảng công không hợp lệ')}
   const member=await tx.officeMembership.findUnique({where:{id:membershipId},include:{user:{select:{active:true}}}});
   if(!member?.approved||!member.user.active)throw new ForbiddenException();
   const workPlan=await this.workPlan(tx,b.workPlan,member.departmentId,breakMinutes);
   if(overtime&&workPlan)throw new BadRequestException('Chọn một cách khai giờ công.');
   await this.scope(tx,user,member.departmentId,(!overtime&&!workPlan)||member.userId!==user.id);
   await this.payrollGuard(tx,member.departmentId,actualIn,actualOut);
   if(await tx.officeAttendance.findFirst({where:{membership:{userId:member.userId},actualIn:{lt:actualOut},OR:[{actualOut:null},{actualOut:{gt:actualIn}}]}}))
    throw new BadRequestException('Công bị chồng lấn');
   const useDefault=b.overtimeRate===undefined||b.overtimeRate==='';
   const fallback=overtime&&useDefault?await tx.setting.findUnique({where:{key:'office-overtime-rate:'+member.departmentId}}):null;
   const overtimeRate=overtime?this.overtimeRate(useDefault?fallback?.value:b.overtimeRate):null;
   const row=await tx.officeAttendance.create({data:{membershipId,actualIn,actualOut,breakMinutes,paidMinutes,overtimeRate,workPlan,status:'PENDING',reason}});
   await tx.audit.create({data:{userId:user.id,action:overtime?'SUBMIT_OVERTIME':'SUPPLEMENT',entity:'OfficeAttendance',entityId:row.id}});
   return row;
 }
 async importAttendance(token:string,departmentId:string,input:Record<string,unknown>){
  const user=await this.actor(token),rows=input.rows;
  if(!Array.isArray(rows)||rows.length<1||rows.length>100)
   throw new BadRequestException('Nhập từ 1 đến 100 dòng chấm công.');
  return this.db.$transaction(async tx=>{
   await fence(tx);
   await this.scope(tx,user,departmentId,true);
   for(const [index,value] of rows.entries()){
    try{
     if(!value||typeof value!=='object'||Array.isArray(value))throw new BadRequestException('Dòng không hợp lệ.');
     const row=value as Record<string,unknown>;
     const employeeCode=field(row.employeeCode,80);
     const member=await tx.officeMembership.findUnique({where:{departmentId_employeeCode:{departmentId,employeeCode}},select:{id:true}});
     if(!member)throw new BadRequestException('Mã nhân viên không có trong phòng ban đã chọn.');
     const timestamp=(raw:unknown)=>{
      const text=field(raw,16),day=validDay(text.slice(0,10));
      const time=text.slice(11);
      if(text[10]!==' '||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))
       throw new BadRequestException('Giờ phải theo mẫu YYYY-MM-DD HH:mm.');
      return day+'T'+time+':00+07:00';
     };
     if(!Number.isSafeInteger(row.breakMinutes)||Number(row.breakMinutes)<0)throw new BadRequestException('Phút nghỉ phải là số nguyên từ 0 trở lên.');
     await this.supplement(tx,user,{
      membershipId:member.id,reason:row.reason,actualIn:timestamp(row.actualIn),
      actualOut:timestamp(row.actualOut),breakMinutes:row.breakMinutes,
     });
    }catch(error){
     if(error instanceof BadRequestException||error instanceof ForbiddenException)
      throw new BadRequestException('Bản ghi '+(index+1)+': '+(error instanceof ForbiddenException?'Nhân viên chưa được duyệt hoặc tài khoản đã khóa.':error.message));
     throw error;
    }
   }
   return {imported:rows.length};
  },{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async carousel(token:string){
  await this.actor(token);
  const row=await this.db.setting.findUnique({where:{key:'office-carousel'}});
  return Array.isArray(row?.value)?row.value:[];
 }
 async changeCarousel(token:string,input?:Record<string,unknown>,slideId?:string){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const image=input?profileAvatar(input.image):null;
  const caption=input?.caption===''||input?.caption==null?'':field(input.caption,100);
  if(input&&!image)throw new BadRequestException('Chọn ảnh trình chiếu.');
  return this.db.$transaction(async tx=>{
   const key='office-carousel';
   const row=await tx.setting.findUnique({where:{key}});
   const slides=(Array.isArray(row?.value)?row.value:[]) as {id:string;image:string;caption:string}[];
   if(input&&slides.length>=8)throw new BadRequestException('Chỉ lưu tối đa 8 ảnh trình chiếu.');
   if(!input&&!slides.some(slide=>slide.id===slideId))throw new BadRequestException('Không tìm thấy ảnh trình chiếu.');
   const next=input&&image?[...slides,{id:randomUUID(),image,caption}]:slides.filter(slide=>slide.id!==slideId);
   await tx.setting.upsert({where:{key},create:{key,value:next},update:{value:next}});
   await tx.audit.create({data:{userId:user.id,action:input?'ADD_OFFICE_SLIDE':'DELETE_OFFICE_SLIDE',entity:'Setting',entityId:key}});
   return next;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async moduleImages(token:string){
  await this.actor(token);
  const rows=await this.db.setting.findMany({where:{key:{startsWith:'office-module-image:'}},select:{key:true,value:true}});
  return Object.fromEntries(rows.filter(row=>typeof row.value==='string').map(row=>[row.key.slice('office-module-image:'.length),row.value]));
 }
 async saveModuleImage(token:string,module:string,input:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  if(!['people','schedule','attendance','payroll','bank','tasks','plans','documents','maintenance'].includes(module))
   throw new BadRequestException('Phân hệ không hợp lệ.');
  const image=profileAvatar(input.image),key='office-module-image:'+module;
  await this.db.$transaction(async tx=>{
   if(image)await tx.setting.upsert({where:{key},create:{key,value:image},update:{value:image}});
   else await tx.setting.deleteMany({where:{key}});
   await tx.audit.create({data:{userId:user.id,action:'SAVE_MODULE_IMAGE',entity:'Setting',entityId:key}});
  });
  return {image};
 }
 async attendanceHistory(token:string,id:string){const u=await this.actor(token),a=await this.db.officeAttendance.findUnique({where:{id},include:{membership:true}});if(!a)throw new ForbiddenException();const own=await this.scope(this.db,u,a.membership.departmentId);if(u.role!=='ADMIN'&&!own?.manager&&a.membership.userId!==u.id)throw new ForbiddenException();const audits=await this.db.audit.findMany({where:{entity:'OfficeAttendance',entityId:id},orderBy:{createdAt:'desc'},take:100});const keys=audits.map(x=>'office-edit-history:'+x.id);const details=await this.db.setting.findMany({where:{key:{in:[...keys,'office-attendance-review:'+id,'office-edit-grant:'+id]}}});return {audits,details}}

 async payrollPolicy(token:string,b:Record<string,unknown>){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();const membershipId=field(b.membershipId),month=field(b.month,7);validDay(month+'-01');const money=(v:unknown)=>{if(typeof v!=='string'||!/^\d{1,12}(\.\d{1,2})?$/.test(v))throw new BadRequestException('Số tiền không hợp lệ');return new Prisma.Decimal(v)};const commission=money(b.commission),additions=money(b.additions),deductions=money(b.deductions);return this.db.$transaction(async tx=>{await fence(tx);const m=await tx.officeMembership.findUnique({where:{id:membershipId}});if(!m||commission.gt(m.hourlyRate))throw new BadRequestException('Hoa hồng vượt đơn giá');const p=await tx.officePayrollPeriod.findUnique({where:{departmentId_month:{departmentId:m.departmentId,month}}});if(p?.status==='FINALIZED')throw new BadRequestException('Kỳ lương đã chốt');const key='office-pay-policy:'+membershipId+':'+month,value={commission:commission.toString(),additions:additions.toString(),deductions:deductions.toString()};await tx.setting.upsert({where:{key},create:{key,value},update:{value}});await tx.audit.create({data:{userId:u.id,action:'PAY_POLICY',entity:'OfficeMembership',entityId:membershipId}});return value},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 private async calculatePayroll(tx:Prisma.TransactionClient,u:{id:string;role:string},departmentId:string,month:string,companyExport=false,onlyUserId?:string){const own=companyExport?null:await this.scope(tx,u,departmentId);const admin=u.role==='ADMIN',manager=!!own?.manager;const start=bounds(month+'-01').start;const next=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1)-25200000);const members=await tx.officeMembership.findMany({where:{departmentId,...(onlyUserId?{userId:onlyUserId}:admin||manager||companyExport?{}:{userId:u.id})}});const results=[];for(const m of members){const candidates=await tx.officeAttendance.findMany({where:{membershipId:m.id,actualIn:{lt:new Date(+next+3600000)},OR:[{actualOut:null},{actualOut:{gt:new Date(+start-3600000)}}]}});const rows=candidates.filter(a=>(a.actualIn<next&&(!a.actualOut||a.actualOut>start))||(a.overtimeRate===null&&a.actualOut&&roundedTime(a.actualIn,'IN')*60000<+next&&roundedTime(a.actualOut,'OUT')*60000>+start));const needsAllocation=(a:typeof rows[number])=>a.overtimeRate===null&&!!a.actualOut&&(dayKey(a.actualIn).slice(0,7)!==dayKey(a.actualOut).slice(0,7)||dayKey(new Date(roundedTime(a.actualIn,'IN')*60000)).slice(0,7)!==dayKey(new Date(roundedTime(a.actualOut,'OUT')*60000-1)).slice(0,7)||dayKey(a.actualIn).slice(0,7)!==dayKey(new Date(roundedTime(a.actualIn,'IN')*60000)).slice(0,7));const crossMonthPreview=await Promise.all(rows.filter(a=>a.status==='APPROVED'&&a.actualOut&&a.paidMinutes!==null&&needsAllocation(a)).map(async a=>{
 const proposed=attendanceMonthAllocation(a.actualIn,a.actualOut!,a.breakMinutes);
 const saved=await tx.setting.findUnique({where:{key:'office-attendance-allocation:'+a.id}});
 const v=saved?.value as {actualIn?:string;actualOut?:string;breakMinutes?:number;paidMinutes?:number;allocation?:unknown;reason?:string;confirmedAt?:string}|undefined;
 let confirmed=false,allocation=proposed;
 if(v&&v.actualIn===a.actualIn.toISOString()&&v.actualOut===a.actualOut!.toISOString()&&v.breakMinutes===a.breakMinutes&&v.paidMinutes===a.paidMinutes){
  try{const checked=validateAttendanceAllocation(a.actualIn,a.actualOut!,a.breakMinutes,v.allocation);if(checked.reduce((s,p)=>s+p.minutes,0)===a.paidMinutes){allocation=checked;confirmed=true}}catch{}
 }
 return {attendanceId:a.id,allocation,storedMinutes:a.paidMinutes,confirmationStatus:confirmed?'CONFIRMED':saved?'STALE':'UNCONFIRMED',...(confirmed?{reason:v?.reason,confirmedAt:v?.confirmedAt}:{})};
 }));const confirmed=new Map(crossMonthPreview.filter(a=>a.confirmationStatus==='CONFIRMED').map(a=>[a.attendanceId,a.allocation]));const blocked=rows.filter(a=>a.status==='OPEN'||a.status==='OPEN_PENDING'||a.status==='PENDING'||(a.status==='APPROVED'&&(!a.actualOut||a.paidMinutes===null||(needsAllocation(a)&&!confirmed.has(a.id)))));const minutes=rows.filter(a=>a.status==='APPROVED'&&a.actualIn>=start&&a.actualOut&&a.actualOut<=next&&!needsAllocation(a)).reduce((n,a)=>n+(a.paidMinutes??0),0)+[...confirmed.values()].reduce((n,parts)=>n+(parts.find(p=>p.month===month)?.minutes??0),0);const p=await tx.setting.findUnique({where:{key:'office-pay-policy:'+m.id+':'+month}});const v=p?.value as {commission?:string;additions?:string;deductions?:string}|undefined;const rate=m.hourlyRate,commissionRate=new Prisma.Decimal(v?.commission??0),additions=new Prisma.Decimal(v?.additions??0),deductions=new Prisma.Decimal(v?.deductions??0);if(commissionRate.gt(rate))throw new BadRequestException('Hoa hồng vượt đơn giá');const overtimeRows=rows.filter(a=>a.overtimeRate!==null&&a.status==='APPROVED'&&a.actualIn>=start&&a.actualOut&&a.actualOut<=next);
 let overtimeMinutes=overtimeRows.reduce((total,row)=>total+(row.paidMinutes??0),0);
 let overtimePay=overtimeRows.reduce((total,row)=>total.plus(row.overtimeRate!.mul(row.paidMinutes??0).div(60)),new Prisma.Decimal(0));
 for(const row of rows){
  if(row.status!=='APPROVED'||row.paidMinutes===null||!row.actualOut||row.overtimeRate!==null)continue;
  const plan=readWorkPlan(row.workPlan);
  if(!plan?.overtimeRate)continue;
  const actual=mixedMinutes(row.paidMinutes,plan);
  const parts=confirmed.get(row.id);
  const after=parts?.filter(part=>part.month>month).reduce((n,part)=>n+part.minutes,0)??0;
  const inMonth=parts?Math.max(0,Math.min(parts.find(part=>part.month===month)?.minutes??0,actual-after)):
   !needsAllocation(row)&&row.actualIn>=start&&row.actualOut<=next?actual:0;
  overtimeMinutes+=inMonth;
  overtimePay=overtimePay.plus(new Prisma.Decimal(plan.overtimeRate).mul(inMonth).div(60));
 }
 overtimePay=overtimePay.toDecimalPlaces(2);
 const regularMinutes=minutes-overtimeMinutes;
 const gross=rate.mul(regularMinutes).div(60).toDecimalPlaces(2).plus(overtimePay),commission=commissionRate.mul(regularMinutes).div(60).toDecimalPlaces(2),net=gross.minus(commission).plus(additions).minus(deductions);results.push({membershipId:m.id,employeeCode:m.employeeCode,employeeName:m.employeeName,minutes,overtimeMinutes,overtimePay,employeeHourlyRate:rate.minus(commissionRate),basePay:gross.minus(commission),additions,deductions,net,...(admin?{crossMonthPreview}:{}),blocked:blocked.length,valid:blocked.length===0&&net.gte(0),...(admin?{hourlyRate:rate,gross,commission,commissionRate}:{})})}return results}

 async saveAttendanceAllocation(token:string,id:string,b:Record<string,unknown>){
  const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();
  const reason=field(b.reason,1000);
  return this.db.$transaction(async tx=>{
   await fence(tx);
   const a=await tx.officeAttendance.findUnique({where:{id},include:{membership:true}});
   if(!a||a.status!=='APPROVED'||!a.actualOut||a.paidMinutes===null)throw new BadRequestException('Chỉ phân bổ công đã duyệt');
   if(dayKey(a.actualIn).slice(0,7)===dayKey(a.actualOut).slice(0,7)&&dayKey(a.actualIn).slice(0,7)===dayKey(new Date(roundedTime(a.actualIn,'IN')*60000)).slice(0,7)&&dayKey(a.actualIn).slice(0,7)===dayKey(new Date(roundedTime(a.actualOut,'OUT')*60000-1)).slice(0,7))throw new BadRequestException('Không phải ca giao tháng');
   await this.payrollGuard(tx,a.membership.departmentId,a.actualIn,a.actualOut);
   let allocation:{month:string;minutes:number}[];
   try{allocation=validateAttendanceAllocation(a.actualIn,a.actualOut,a.breakMinutes,b.allocation)}catch{throw new BadRequestException('Phân bổ không hợp lệ')}
   if(allocation.reduce((s,p)=>s+p.minutes,0)!==a.paidMinutes)throw new BadRequestException('Chênh lệch phút công đã lưu');
   const key='office-attendance-allocation:'+id;
   const previous=await tx.setting.findUnique({where:{key}});
   const value={allocation,reason,by:u.id,confirmedAt:new Date().toISOString(),actualIn:a.actualIn.toISOString(),actualOut:a.actualOut.toISOString(),breakMinutes:a.breakMinutes,paidMinutes:a.paidMinutes};
   const saved=await tx.setting.upsert({where:{key},create:{key,value},update:{value}});
   const audit=await tx.audit.create({data:{userId:u.id,action:'CONFIRM_ALLOCATION',entity:'OfficeAttendance',entityId:id}});
   await tx.setting.create({data:{key:'office-allocation-audit:'+audit.id,value:{previous:previous?.value??null,next:value}}});
   return saved;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async payrollPreview(token:string,departmentId:string,month:string){const u=await this.actor(token);validDay(month+'-01');return this.db.$transaction(async tx=>{const own=await this.scope(tx,u,departmentId);const p=await tx.officePayrollPeriod.findUnique({where:{departmentId_month:{departmentId,month}},include:{payslips:{include:{membership:true}}}});if(p?.status==='FINALIZED')return p.payslips.filter(s=>u.role==='ADMIN'||own?.manager||s.membership.userId===u.id).map(s=>({membershipId:s.membershipId,employeeCode:s.membership.employeeCode,employeeName:s.membership.employeeName,minutes:s.minutes,net:s.net,additions:s.additions,deductions:s.deductions,finalized:true,...(u.role==='ADMIN'?{hourlyRate:s.hourlyRate,gross:s.gross,commission:s.commission}:{})}));return this.calculatePayroll(tx,u,departmentId,month)},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000})}
 async finalizePayroll(token:string,departmentId:string,b:Record<string,unknown>){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();const month=field(b.month,7);validDay(month+'-01');if(month>=dayKey(new Date()).slice(0,7))throw new BadRequestException('Chỉ chốt tháng đã kết thúc');return this.db.$transaction(async tx=>{await fence(tx);const existing=await tx.officePayrollPeriod.findUnique({where:{departmentId_month:{departmentId,month}}});if(existing?.status==='FINALIZED')return existing;await periodGuard(tx,month);const rows=await this.calculatePayroll(tx,u,departmentId,month);if(!rows.length||rows.some(r=>!r.valid))throw new BadRequestException('Còn công chưa xử lý hoặc lương không hợp lệ');const p=await tx.officePayrollPeriod.upsert({where:{departmentId_month:{departmentId,month}},create:{departmentId,month,status:'FINALIZED',finalizedAt:new Date()},update:{status:'FINALIZED',finalizedAt:new Date()}});await tx.officePayslip.deleteMany({where:{periodId:p.id}});await tx.officePayslip.createMany({data:rows.map(r=>({periodId:p.id,membershipId:r.membershipId,minutes:r.minutes,hourlyRate:r.hourlyRate!,gross:r.gross!,commission:r.commission!,additions:r.additions,deductions:r.deductions,net:r.net}))});await tx.audit.create({data:{userId:u.id,action:'FINALIZE',entity:'OfficePayrollPeriod',entityId:p.id}});return p},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000})}
 private async payrollGuard(tx:Prisma.TransactionClient,departmentId:string,start:Date,end:Date){
  if(await tx.officePayrollPeriod.findFirst({where:{departmentId,status:'FINALIZED',month:payrollMonths(start,end)},select:{id:true}})) {
   throw new BadRequestException('Kỳ lương đã chốt');
  }
 }

 async salaryPayment(token:string,b:Record<string,unknown>){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();const reference=field(b.reference,100),payslipId=field(b.payslipId),note=field(b.note,1000),kind=b.kind;if(kind!=='ADVANCE'&&kind!=='PAYMENT')throw new BadRequestException('Loại giao dịch không hợp lệ');if(typeof b.amount!=='string'||!/^\d{1,12}(\.\d{1,2})?$/.test(b.amount))throw new BadRequestException('Số tiền không hợp lệ');const accountId=b.accountId===undefined?undefined:field(b.accountId);const amount=new Prisma.Decimal(b.amount);if(amount.lte(0))throw new BadRequestException('Số tiền phải dương');return this.db.$transaction(async tx=>{await fence(tx);const old=await tx.officeSalaryPayment.findUnique({where:{reference}});if(old){const linked=await tx.cashEntry.findUnique({where:{source_sourceId:{source:'SALARY',sourceId:old.id}}});if(old.payslipId===payslipId&&old.kind===kind&&old.amount.eq(amount)&&old.note===note&&(linked?.accountId??undefined)===accountId)return old;throw new BadRequestException('Mã giao dịch đã sử dụng')}const slip=await tx.officePayslip.findUnique({where:{id:payslipId},include:{period:true}});if(!slip||slip.period.status!=='FINALIZED')throw new BadRequestException('Kỳ lương chưa chốt');const paid=(await tx.officeSalaryPayment.aggregate({where:{payslipId},_sum:{amount:true}}))._sum.amount??new Prisma.Decimal(0);if(paid.plus(amount).gt(slip.net))throw new BadRequestException('Vượt số tiền còn phải trả');const row=await tx.officeSalaryPayment.create({data:{reference,payslipId,kind,amount,note}});if(accountId){await periodGuard(tx,monthOf(row.date));await cashPost(tx,{accountId,reference:'SALARY:'+row.id,date:row.date,amount:amount.negated(),description:'Chi lương / ứng lương',source:'SALARY',sourceId:row.id});}await tx.audit.create({data:{userId:u.id,action:kind,entity:'OfficeSalaryPayment',entityId:row.id}});const recipient=await tx.officeMembership.findUniqueOrThrow({where:{id:slip.membershipId}});await tx.officeNotification.create({data:{userId:recipient.userId,kind:'SALARY_PAYMENT',title:'Có cập nhật thanh toán lương',entityId:row.id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async reverseSalaryPayment(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();const note=field(b.note,1000),reference=field(b.reference,100);return this.db.$transaction(async tx=>{await fence(tx);const original=await tx.officeSalaryPayment.findUnique({where:{id}});if(!original||original.amount.lte(0)||original.reversalOf)throw new BadRequestException('Giao dịch không hợp lệ');const prior=await tx.officeSalaryPayment.findUnique({where:{reversalOf:id}});if(prior){if(prior.reference===reference&&prior.note===note)return prior;throw new BadRequestException('Đã đảo giao dịch')}const row=await tx.officeSalaryPayment.create({data:{reference,payslipId:original.payslipId,kind:original.kind,amount:original.amount.negated(),note,reversalOf:id}});const linked=await tx.cashEntry.findUnique({where:{source_sourceId:{source:'SALARY',sourceId:original.id}}});if(linked){if(b.confirmCashCorrection!==true)throw new BadRequestException('Xác nhận điều chỉnh sổ quỹ trước khi đảo giao dịch');await periodGuard(tx,monthOf(row.date));await cashPost(tx,{accountId:linked.accountId,reference:'SALARY:'+row.id,date:row.date,amount:linked.amount.negated(),description:'Điều chỉnh giao dịch chi lương',source:'SALARY',sourceId:row.id});}await tx.audit.create({data:{userId:u.id,action:'REVERSE',entity:'OfficeSalaryPayment',entityId:row.id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async salaryBalances(token:string,departmentId:string,year?:string,membershipId?:string){
  const u=await this.actor(token);
  return this.db.$transaction(async tx=>{
   const own=await this.scope(tx,u,departmentId);
   const payslips=await tx.officePayslip.findMany({
    where:{membershipId,period:{departmentId,status:'FINALIZED',month:year?{startsWith:year+'-'}:undefined},
     ...(u.role==='ADMIN'||own?.manager?{}:{membership:{userId:u.id}})},
    include:{period:true,membership:{select:{employeeCode:true,employeeName:true}},payments:true},
    orderBy:{period:{month:'asc'}},
   });
   return payslips.map(s=>{
    const sum=(kind:string)=>s.payments.filter(p=>p.kind===kind).reduce((total,p)=>total.plus(p.amount),new Prisma.Decimal(0));
    const advance=sum('ADVANCE'),paid=sum('PAYMENT');
    return {payslipId:s.id,membershipId:s.membershipId,month:s.period.month,...s.membership,minutes:s.minutes,
     basePay:s.gross.minus(s.commission),additions:s.additions,deductions:s.deductions,net:s.net,advance,paid,
     remaining:s.net.minus(advance).minus(paid),payments:s.payments};
   });
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async annualPayslip(token:string,departmentId:string,year:string,membershipId:string){
  if(!/^20\d{2}$/.test(year)||!membershipId)throw new BadRequestException('Chọn năm và nhân viên hợp lệ.');
  const slips=await this.salaryBalances(token,departmentId,year,membershipId);
  if(!slips.length)throw new BadRequestException('Chưa có phiếu lương đã chốt cho nhân viên trong năm đã chọn.');
  const sum=(key:'basePay'|'additions'|'deductions'|'net'|'advance'|'paid'|'remaining')=>
   slips.reduce((total,row)=>total.plus(row[key]),new Prisma.Decimal(0));
  const rows=slips.map(({payments,...row})=>row);
  return {rows,totals:{
   minutes:rows.reduce((total,row)=>total+row.minutes,0),basePay:sum('basePay'),additions:sum('additions'),
   deductions:sum('deductions'),net:sum('net'),advance:sum('advance'),paid:sum('paid'),remaining:sum('remaining'),
  }};
 }

 async saveBankDetails(token:string,b:Record<string,unknown>){const u=await this.actor(token),userId=field(b.userId),bankName=field(b.bankName,100),bin=field(b.bin,6),account=field(b.account,34),holder=field(b.holder,100);if(u.role!=='ADMIN'&&u.id!==userId)throw new ForbiddenException();if(!/^\d{6}$/.test(bin)||!/^\d{6,34}$/.test(account))throw new BadRequestException('Mã ngân hàng hoặc tài khoản không hợp lệ');return this.db.$transaction(async tx=>{if(!await tx.user.findUnique({where:{id:userId}}))throw new BadRequestException('Tài khoản không tồn tại');const key='office-bank:'+userId,value={bankName,bin,account,holder};await tx.setting.upsert({where:{key},create:{key,value},update:{value}});await tx.audit.create({data:{userId:u.id,action:'SAVE_BANK',entity:'User',entityId:userId}});return {saved:true}})}
 async bankDetails(token:string,userId:string,departmentId:string){const u=await this.actor(token);const own=await this.scope(this.db,u,departmentId);if(u.role!=='ADMIN'&&u.id!==userId&&!own?.manager)throw new ForbiddenException();const target=await this.db.officeMembership.findUnique({where:{userId_departmentId:{userId,departmentId}}});if(!target||(u.role!=='ADMIN'&&!target.approved))throw new ForbiddenException();const row=await this.db.setting.findUnique({where:{key:'office-bank:'+userId}});return row?.value??null}
 async salaryTransferDetails(token:string,id:string){const u=await this.actor(token);if(u.role!=='ADMIN')throw new ForbiddenException();return this.db.$transaction(async tx=>{const s=await tx.officePayslip.findUnique({where:{id},include:{period:true,membership:true}});if(!s||s.period.status!=='FINALIZED')throw new BadRequestException('Phiếu lương chưa chốt');const bank=await tx.setting.findUnique({where:{key:'office-bank:'+s.membership.userId}});if(!bank)throw new BadRequestException('Chưa có tài khoản ngân hàng');const paid=(await tx.officeSalaryPayment.aggregate({where:{payslipId:id},_sum:{amount:true}}))._sum.amount??new Prisma.Decimal(0);const remaining=s.net.minus(paid);return {bank:bank.value,remaining,content:'LUONG '+s.period.month.replace('-','')+' '+s.membership.employeeCode.replace(/[^a-zA-Z0-9]/g,'').slice(0,20),verified:false}},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})}

 async saveTeam(token:string,b:Record<string,unknown>){const u=await this.actor(token),departmentId=field(b.departmentId),name=field(b.name);return this.db.$transaction(async tx=>{await fence(tx);await this.scope(tx,u,departmentId,true);const team=await tx.officeTeam.upsert({where:{departmentId_name:{departmentId,name}},create:{departmentId,name},update:{name}});await tx.audit.create({data:{userId:u.id,action:'SAVE',entity:'OfficeTeam',entityId:team.id}});return team},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async addTeamMember(token:string,teamId:string,b:Record<string,unknown>){const u=await this.actor(token),membershipId=field(b.membershipId);return this.db.$transaction(async tx=>{await fence(tx);const team=await tx.officeTeam.findUnique({where:{id:teamId}});if(!team)throw new ForbiddenException();await this.scope(tx,u,team.departmentId,true);const m=await tx.officeMembership.findUnique({where:{id:membershipId},include:{user:true}});if(!m?.approved||!m.user.active||m.departmentId!==team.departmentId)throw new BadRequestException('Thành viên không hợp lệ');const row=await tx.officeTeamMember.upsert({where:{teamId_membershipId:{teamId,membershipId}},create:{teamId,membershipId},update:{}});await tx.audit.create({data:{userId:u.id,action:'ADD_MEMBER',entity:'OfficeTeam',entityId:teamId}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async teams(token:string,departmentId:string){const u=await this.actor(token);const own=await this.scope(this.db,u,departmentId);return this.db.officeTeam.findMany({where:{departmentId,...(u.role==='ADMIN'||own?.manager?{}:{members:{some:{membership:{userId:u.id}}}})},include:{members:{select:{membership:{select:{id:true,employeeCode:true,employeeName:true}}}}},orderBy:{name:'asc'}})}
 private taskFields(b:Record<string,unknown>){
  const title=field(b.title,200),description=field(b.description,10000),dueAt=new Date(field(b.dueAt)),priority=b.priority;
  if(!Number.isFinite(+dueAt)||(priority!=='LOW'&&priority!=='MEDIUM'&&priority!=='HIGH'))
   throw new BadRequestException('Hạn hoặc ưu tiên không hợp lệ');
  return {title,description,dueAt,priority};
 }
 private taskMemberships(tx:Prisma.TransactionClient,userId:string){
  return tx.officeMembership.findMany({where:{userId,approved:true,department:{active:true}},select:{id:true,departmentId:true,manager:true},orderBy:{employeeCode:'asc'}});
 }
 async taskBoard(token:string){
  const user=await this.actor(token),admin=user.role==='ADMIN';
  const memberships=await this.taskMemberships(this.db,user.id);
  if(!admin&&!memberships.length)throw new ForbiddenException();
  const [departments,tasks,people]=await Promise.all([
   this.db.officeDepartment.findMany({where:admin?{}:{active:true},select:{id:true,name:true,active:true},orderBy:{name:'asc'}}),
   this.db.officeTask.findMany({where:admin?{}:{team:{department:{active:true}}},
    include:{team:{select:{name:true,departmentId:true}},assignee:{select:{employeeName:true}},
     collaborators:{where:{membershipId:{in:memberships.map(x=>x.id)}},select:{membershipId:true}}},
    orderBy:[{dueAt:'asc'},{id:'asc'}]}),
   admin||memberships.some(x=>x.manager)?this.db.officeMembership.findMany({
    where:{approved:true,user:{active:true},department:{active:true}},select:{id:true,employeeName:true,departmentId:true},
    orderBy:{employeeName:'asc'}}):Promise.resolve([]),
  ]);
  return {departments,people,memberships,tasks:tasks.map(({collaborators,...task})=>{
   const own=memberships.find(x=>x.departmentId===task.team.departmentId);
   const manage=admin||!!own?.manager;
   const support=collaborators.length>0;
   return {...task,manage,support,canStatus:manage||!!own&&(task.assigneeId===null||task.assigneeId===own.id),
    canHelp:!!memberships.length&&!support&&task.status!=='DONE'&&(!own||!!task.assigneeId&&task.assigneeId!==own.id)};
  })};
 }
 async createDepartmentTasks(token:string,b:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const data=this.taskFields(b);
  if(data.dueAt<=new Date())throw new BadRequestException('Hạn công việc phải ở tương lai');
  const ids=b.departmentIds==='ALL'?null:Array.isArray(b.departmentIds)?[...new Set(b.departmentIds.map(id=>field(id)))]:[];
  return this.db.$transaction(async tx=>{
   await fence(tx);
   const departments=await tx.officeDepartment.findMany({where:{active:true,...(ids?{id:{in:ids}}:{})},orderBy:{id:'asc'}});
   if(!departments.length||ids&&departments.length!==ids.length)throw new BadRequestException('Chọn phòng ban đang hoạt động');
   const created=[];
   for(const department of departments){
    const name='Phân công phòng ban';
    const team=await tx.officeTeam.upsert({where:{departmentId_name:{departmentId:department.id,name}},
     create:{departmentId:department.id,name},update:{}});
    const task=await tx.officeTask.create({data:{...data,teamId:team.id,creatorId:user.id}});
    const recipients=await tx.officeMembership.findMany({where:{departmentId:department.id,approved:true,userId:{not:user.id},user:{active:true}},select:{userId:true}});
    if(recipients.length)await tx.officeNotification.createMany({data:recipients.map(({userId})=>({userId,kind:'TASK_ASSIGNED',title:'Phòng ban có công việc mới',entityId:task.id}))});
    await tx.audit.create({data:{userId:user.id,action:'CREATE',entity:'OfficeTask',entityId:task.id}});
    created.push(task);
   }
   return {count:created.length};
  },{timeout:30000,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async updateTask(token:string,id:string,input?:Record<string,unknown>){
  const user=await this.actor(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const data=input?this.taskFields(input):null;
  return this.db.$transaction(async tx=>{
   await fence(tx);
   const task=await tx.officeTask.findUnique({where:{id}});
   if(!task)throw new BadRequestException('Không tìm thấy công việc');
   if(data){
    const assigneeId=input?.assigneeId===undefined?task.assigneeId:input.assigneeId===null?null:field(input.assigneeId);
    if(assigneeId&&assigneeId!==task.assigneeId){
     const [team,member]=await Promise.all([
      tx.officeTeam.findUnique({where:{id:task.teamId}}),
      tx.officeMembership.findUnique({where:{id:assigneeId},include:{user:true,department:true}}),
     ]);
     if(!member?.approved||!member.user.active||!member.department.active||member.departmentId!==team?.departmentId)
      throw new BadRequestException('Chọn người thực hiện thuộc phòng ban phụ trách');
     await tx.officeTaskCollaborator.deleteMany({where:{taskId:id,membershipId:assigneeId}});
     if(member.userId!==user.id)await tx.officeNotification.create({data:{userId:member.userId,kind:'TASK_ASSIGNED',title:'Bạn có công việc mới',entityId:id}});
    }
    await tx.officeTask.update({where:{id},data:{...data,assigneeId}});
   }else{
    await tx.officeDailyPlan.updateMany({where:{taskId:id},data:{taskId:null}});
    await tx.officeTaskItem.deleteMany({where:{taskId:id}});
    await tx.officeTaskComment.deleteMany({where:{taskId:id}});
    await tx.officeTaskCollaborator.deleteMany({where:{taskId:id}});
    await tx.officeNotification.deleteMany({where:{entityId:id,kind:'TASK_ASSIGNED'}});
    await tx.officeTask.delete({where:{id}});
   }
   await tx.audit.create({data:{userId:user.id,action:data?'UPDATE':'DELETE',entity:'OfficeTask',entityId:id}});
   return {ok:true};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async createTask(token:string,b:Record<string,unknown>){const u=await this.actor(token),teamId=field(b.teamId),assigneeId=field(b.assigneeId),title=field(b.title,200),description=field(b.description,10000),dueAt=new Date(field(b.dueAt)),priority=b.priority;if(!Number.isFinite(+dueAt)||dueAt<=new Date()||(priority!=='LOW'&&priority!=='MEDIUM'&&priority!=='HIGH'))throw new BadRequestException('Hạn hoặc ưu tiên không hợp lệ');return this.db.$transaction(async tx=>{await fence(tx);const team=await tx.officeTeam.findUnique({where:{id:teamId}});if(!team)throw new ForbiddenException();await this.scope(tx,u,team.departmentId,true);const m=await tx.officeTeamMember.findUnique({where:{teamId_membershipId:{teamId,membershipId:assigneeId}},include:{membership:{include:{user:true}}}});if(!m?.membership.approved||!m.membership.user.active||m.membership.departmentId!==team.departmentId)throw new BadRequestException('Người thực hiện không hợp lệ');const row=await tx.officeTask.create({data:{teamId,assigneeId,creatorId:u.id,title,description,dueAt,priority}});await tx.audit.create({data:{userId:u.id,action:'CREATE',entity:'OfficeTask',entityId:row.id}});if(m.membership.userId!==u.id)await tx.officeNotification.create({data:{userId:m.membership.userId,kind:'TASK_ASSIGNED',title:'Bạn có công việc mới',entityId:row.id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async tasks(token:string,departmentId:string){const u=await this.actor(token),own=await this.scope(this.db,u,departmentId);return this.db.officeTask.findMany({where:{team:{departmentId},...(u.role==='ADMIN'||own?.manager?{}:{OR:[{assigneeId:null},{assignee:{userId:u.id}},{collaborators:{some:{membership:{userId:u.id,approved:true}}}}]})},include:{assignee:{select:{employeeCode:true,employeeName:true}},team:{select:{name:true}}},orderBy:[{dueAt:'asc'},{id:'asc'}],take:500})}
 async taskStatus(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token),status=b.status;if(status!=='TODO'&&status!=='DOING'&&status!=='DONE')throw new BadRequestException('Trạng thái không hợp lệ');return this.db.$transaction(async tx=>{await fence(tx);const task=await tx.officeTask.findUnique({where:{id},include:{team:true,assignee:true}});if(!task)throw new ForbiddenException();if(u.role!=='ADMIN'){const own=await this.scope(tx,u,task.team.departmentId);if(!own?.manager&&task.assigneeId!==null&&task.assignee?.userId!==u.id)throw new ForbiddenException();}if(task.status===status)return task;const row=await tx.officeTask.update({where:{id},data:{status}});await tx.audit.create({data:{userId:u.id,action:'STATUS:'+task.status+':'+status,entity:'OfficeTask',entityId:id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 private async taskAccess(tx:Prisma.TransactionClient,u:{id:string;role:string},id:string){
  const task=await tx.officeTask.findUnique({where:{id},include:{team:{include:{department:true}},collaborators:true}});
  if(!task)throw new ForbiddenException();
  if(u.role==='ADMIN')return task;
  if(!task.team.department.active||!(await this.taskMemberships(tx,u.id)).length)throw new ForbiddenException();
  return task;
 }
 async taskDetails(token:string,id:string){const u=await this.actor(token);return this.db.$transaction(async tx=>{await this.taskAccess(tx,u,id);const checklist=await tx.officeTaskItem.findMany({where:{taskId:id},orderBy:{id:'asc'}});const comments=await tx.officeTaskComment.findMany({where:{taskId:id},orderBy:{createdAt:'desc'},take:100});const collaborators=await tx.officeTaskCollaborator.findMany({where:{taskId:id},select:{membership:{select:{id:true,employeeCode:true,employeeName:true,departmentId:true}}}});return {checklist,comments,collaborators,progress:checklist.length?Math.round(checklist.filter(x=>x.done).length*100/checklist.length):null}},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})}
 async taskDetailWrite(token:string,id:string,b:Record<string,unknown>){
  const user=await this.actor(token),action=b.action;
  return this.db.$transaction(async tx=>{
   await fence(tx);
   const task=await this.taskAccess(tx,user,id);
   const memberships=await this.taskMemberships(tx,user.id);
   const own=memberships.find(m=>m.departmentId===task.team.departmentId);
   const manage=user.role==='ADMIN'||!!own?.manager;
   const participating=manage||!!own&&(task.assigneeId===null||task.assigneeId===own.id)||
    task.collaborators.some(c=>memberships.some(m=>m.id===c.membershipId));
   let result:unknown;
   if(action==='COLLABORATOR'||action==='JOIN'){
    if(action==='COLLABORATOR'&&!manage)throw new ForbiddenException();
    const membershipId=field(b.membershipId);
    const member=await tx.officeMembership.findUnique({where:{id:membershipId},include:{user:true,department:true}});
    if(action==='JOIN'&&(member?.userId!==user.id||task.status==='DONE'))throw new ForbiddenException();
    if(!member?.approved||!member.user.active||!member.department.active||membershipId===task.assigneeId)
     throw new BadRequestException('Người phối hợp không hợp lệ');
    result=await tx.officeTaskCollaborator.upsert({where:{taskId_membershipId:{taskId:id,membershipId}},create:{taskId:id,membershipId},update:{}});
   }else if(action==='REMOVE_COLLABORATOR'){
    if(!manage)throw new ForbiddenException();
    result=await tx.officeTaskCollaborator.deleteMany({where:{taskId:id,membershipId:field(b.membershipId)}});
   }else if(action==='ITEM'){
    if(!manage)throw new ForbiddenException();
    result=await tx.officeTaskItem.create({data:{taskId:id,title:field(b.title,200)}});
   }else if(action==='TOGGLE'){
    if(!participating)throw new ForbiddenException();
    const itemId=field(b.itemId);
    if(typeof b.done!=='boolean')throw new BadRequestException();
    const item=await tx.officeTaskItem.findUnique({where:{id:itemId}});
    if(item?.taskId!==id)throw new ForbiddenException();
    result=await tx.officeTaskItem.update({where:{id:itemId},data:{done:b.done}});
   }else if(action==='COMMENT'){
    result=await tx.officeTaskComment.create({data:{taskId:id,authorId:user.id,body:field(b.body,5000)}});
   }else throw new BadRequestException('Thao tác không hợp lệ');
   await tx.audit.create({data:{userId:user.id,action:String(action),entity:'OfficeTask',entityId:id}});
   return result;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }


 async dailyPlans(token:string,departmentId:string,fromValue:string,toValue:string){const u=await this.actor(token),from=validDay(fromValue),to=validDay(toValue);if(to<from||(+new Date(to)-+new Date(from))/86400000>92)throw new BadRequestException('Khoảng ngày không hợp lệ');return this.db.$transaction(async tx=>{const own=await this.scope(tx,u,departmentId);return tx.officeDailyPlan.findMany({where:{day:{gte:from,lte:to},membership:{departmentId,...(u.role==='ADMIN'||own?.manager?{}:{userId:u.id})}},include:{membership:{select:{employeeCode:true,employeeName:true}},task:{select:{id:true,title:true}}},orderBy:[{day:'asc'},{createdAt:'asc'}],take:1000})},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})}
 async saveDailyPlan(token:string,b:Record<string,unknown>){const u=await this.actor(token),membershipId=field(b.membershipId),day=validDay(b.day),title=field(b.title,200),status=b.status;const optional=(v:unknown,max:number)=>v===undefined||v===''?'':field(v,max);const notes=optional(b.notes,5000),result=optional(b.result,5000),taskId=optional(b.taskId,120)||null,id=optional(b.id,120),dueAt=b.dueAt?new Date(field(b.dueAt)):null;if(status!=='TODO'&&status!=='DOING'&&status!=='DONE'||dueAt&&!Number.isFinite(+dueAt))throw new BadRequestException('Trạng thái hoặc hạn không hợp lệ');return this.db.$transaction(async tx=>{await fence(tx);const m=await tx.officeMembership.findUnique({where:{id:membershipId}});if(!m?.approved||m.userId!==u.id)throw new ForbiddenException();await this.scope(tx,u,m.departmentId);if(taskId){const task=await this.taskAccess(tx,u,taskId);if(task.team.departmentId!==m.departmentId||task.assigneeId!==null&&task.assigneeId!==m.id&&!task.collaborators.some(x=>x.membershipId===m.id))throw new ForbiddenException()}const data={membershipId,day,title,notes,result,status,taskId,dueAt};if(id){const old=await tx.officeDailyPlan.findUnique({where:{id}});if(old?.membershipId!==membershipId)throw new ForbiddenException()}const row=id?await tx.officeDailyPlan.update({where:{id},data}):await tx.officeDailyPlan.create({data});await tx.audit.create({data:{userId:u.id,action:id?'UPDATE':'CREATE',entity:'OfficeDailyPlan',entityId:row.id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}

 async myProfile(token:string){
  const user=await this.actor(token);
  const [row,memberships]=await Promise.all([
   this.db.setting.findUnique({where:{key:'office-profile:'+user.id}}),
   this.db.officeMembership.findMany({where:{userId:user.id,approved:true,department:{active:true}},
    select:{id:true,departmentId:true,employeeName:true,employeeCode:true,department:{select:{name:true}}},orderBy:{department:{code:'asc'}}}),
  ]);
  return {userId:user.id,email:user.email,profile:row?.value??{},memberships};
 }
 async ownBank(token:string){
  const user=await this.actor(token);
  return (await this.db.setting.findUnique({where:{key:'office-bank:'+user.id}}))?.value??null;
 }
 async accountProfile(token:string,userId:string){
  const actor=await this.actor(token);
  if(actor.role!=='ADMIN')throw new ForbiddenException();
  const user=await this.db.user.findUnique({where:{id:userId},select:{email:true}});
  if(!user)throw new ForbiddenException();
  const [row,membership]=await Promise.all([
   this.db.setting.findUnique({where:{key:'office-profile:'+userId}}),
   this.db.officeMembership.findFirst({where:{userId},orderBy:[{department:{active:'desc'}},{department:{code:'asc'}}],
    select:{id:true,departmentId:true,employeeName:true,employeeCode:true,department:{select:{name:true}}}}),
  ]);
  const {avatar,bio,link,links}=(row?.value??{}) as {avatar?:string;bio?:string;link?:string;links?:string[]};
  return {member:membership??{id:'',departmentId:'',employeeName:user.email,employeeCode:'',department:null},profile:{avatar,bio,link,links}};
 }
 async memberProfile(token:string,departmentId:string,membershipId:string){
  const user=await this.actor(token);
  const own=user.role==='ADMIN'?null:await this.scope(this.db,user,departmentId);
  const member=await this.db.officeMembership.findFirst({where:{id:membershipId,departmentId},
   select:{id:true,userId:true,approved:true,employeeName:true,employeeCode:true,department:{select:{name:true}}}});
  if(!member||(user.role!=='ADMIN'&&(!member.approved||(!own?.manager&&member.userId!==user.id))))throw new ForbiddenException();
  const row=await this.db.setting.findUnique({where:{key:'office-profile:'+member.userId}});
  const {avatar,bio,link,links}=(row?.value??{}) as {avatar?:string;bio?:string;link?:string;links?:string[]};
  return {member:{id:member.id,employeeName:member.employeeName,employeeCode:member.employeeCode,department:member.department},
   profile:{avatar,bio,link,links}};
 }
 async saveProfile(token:string,b:Record<string,unknown>){
  const user=await this.actor(token),key='office-profile:'+user.id;
  return this.db.$transaction(async tx=>{
   const saved=await tx.setting.findUnique({where:{key}});
   const old=(saved?.value??{}) as {bio?:string;phone?:string;link?:string;links?:string[];avatar?:string};
   const optional=(v:unknown,max:number)=>typeof v==='string'&&!v.trim()?'':field(v,max);
   const bio=b.bio===undefined?old.bio??'':optional(b.bio,2000);
   const phone=b.phone===undefined?old.phone??'':optional(b.phone,40);
   const avatar=b.avatar===undefined?old.avatar??'':profileAvatar(b.avatar);
   let links=old.links??(old.link?[old.link]:[]);
   if(b.links!==undefined){
    if(!Array.isArray(b.links)||b.links.length>10)throw new BadRequestException('Tối đa 10 liên kết.');
    links=[...new Set(b.links.map(profileLink))];
   }else if(b.link!==undefined){
    const first=optional(b.link,500);
    links=[...new Set([...(first?[profileLink(first)]:[]),...links.slice(1)])];
   }
   const value={bio,phone,avatar,links,link:links[0]??''};
   await tx.setting.upsert({where:{key},create:{key,value},update:{value}});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE_PROFILE',entity:'User',entityId:user.id}});
   return {saved:true};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async notifications(token:string){const u=await this.actor(token);return this.db.$transaction(async tx=>{const unread=await tx.officeNotification.count({where:{userId:u.id,readAt:null}});const items=await tx.officeNotification.findMany({where:{userId:u.id},orderBy:[{createdAt:'desc'},{id:'desc'}],take:100});return {unread,items}},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})}
 async readNotifications(token:string,b:Record<string,unknown>){const u=await this.actor(token);const all=b.all===true,id=all?undefined:field(b.id);const result=await this.db.officeNotification.updateMany({where:{userId:u.id,readAt:null,...(all?{}:{id})},data:{readAt:new Date()}});return {updated:result.count}}

 private async notifyManagers(tx:Prisma.TransactionClient,departmentId:string,actorId:string,kind:string,title:string,entityId:string){const managers=await tx.officeMembership.findMany({where:{departmentId,approved:true,manager:true,user:{active:true},userId:{not:actorId}},select:{userId:true}});if(managers.length)await tx.officeNotification.createMany({data:managers.map(m=>({userId:m.userId,kind,title,entityId}))})}

 async uploadTemplate(token:string,b:Record<string,unknown>){const u=await this.actor(token),departmentId=field(b.departmentId),code=field(b.code,40),name=field(b.name,200),filename=field(b.filename,200),format=filename.toLowerCase().split('.').pop()??'';await this.scope(this.db,u,departmentId,true);if(!/^[^/\\\\]+\.(docx|xlsx)$/i.test(filename)||typeof b.data!=='string'||b.data.length>1398104||! /^[A-Za-z0-9+/]+={0,2}$/.test(b.data))throw new BadRequestException('Tệp không hợp lệ');const data=Buffer.from(b.data,'base64');let fields:Awaited<ReturnType<typeof detectTemplate>>;try{fields=await detectTemplate(data,format)}catch{throw new BadRequestException('Không đọc được mẫu hoặc tệp vượt giới hạn')}if(!fields.length)throw new BadRequestException('Không tìm thấy trường tô vàng hỗ trợ');return this.db.$transaction(async tx=>{await fence(tx);await this.scope(tx,u,departmentId,true);const template=await tx.officeDocumentTemplate.upsert({where:{departmentId_code:{departmentId,code}},create:{departmentId,code,name},update:{name}});const last=await tx.officeTemplateVersion.aggregate({where:{templateId:template.id},_max:{version:true}});const v=await tx.officeTemplateVersion.create({data:{templateId:template.id,version:(last._max.version??0)+1,filename,format,data,createdBy:u.id,fields:{create:fields}},select:{id:true,version:true,filename:true,fields:true}});await tx.audit.create({data:{userId:u.id,action:'UPLOAD_TEMPLATE',entity:'OfficeTemplateVersion',entityId:v.id}});return v},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async templates(token:string,departmentId:string){const u=await this.actor(token);await this.scope(this.db,u,departmentId);return this.db.officeDocumentTemplate.findMany({where:{departmentId},include:{versions:{select:{id:true,version:true,filename:true,format:true,createdAt:true,fields:true},orderBy:{version:'desc'},take:20}},orderBy:{code:'asc'},take:100})}
 async configureTemplate(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token),key=field(b.key,100),label=field(b.label,200);if(typeof b.required!=='boolean')throw new BadRequestException();const required=b.required;return this.db.$transaction(async tx=>{await fence(tx);const v=await tx.officeTemplateVersion.findUnique({where:{id},include:{template:true}});if(!v)throw new ForbiddenException();await this.scope(tx,u,v.template.departmentId,true);if(await tx.officeGeneratedDocument.count({where:{versionId:id}}))throw new BadRequestException('Phiên bản đã sử dụng; hãy tải phiên bản mới');const row=await tx.officeTemplateField.update({where:{versionId_key:{versionId:id,key}},data:{label,required}});await tx.audit.create({data:{userId:u.id,action:'CONFIGURE_FIELD',entity:'OfficeTemplateVersion',entityId:id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 async generateDocument(token:string,id:string,b:Record<string,unknown>){const u=await this.actor(token);if(!b.values||typeof b.values!=='object'||Array.isArray(b.values))throw new BadRequestException('Thiếu dữ liệu');const input=b.values as Record<string,unknown>;return this.db.$transaction(async tx=>{await fence(tx);const v=await tx.officeTemplateVersion.findUnique({where:{id},include:{template:true,fields:true}});if(!v)throw new ForbiddenException();await this.scope(tx,u,v.template.departmentId);const values:Record<string,string>=Object.create(null);for(const f of v.fields){const x=input[f.key]??'';if(typeof x!=='string'||x.length>5000||f.required&&!x.trim())throw new BadRequestException('Kiểm tra trường '+f.label);values[f.key]=x}let data:Buffer;try{data=await fillTemplate(Buffer.from(v.data),v.format,values)}catch{throw new BadRequestException('Không thể tạo văn bản')}if(data.length>2097152)throw new BadRequestException('Tệp kết quả vượt 2 MiB');const row=await tx.officeGeneratedDocument.create({data:{versionId:id,filename:'PHAT-'+v.filename,data:new Uint8Array(data),createdBy:u.id},select:{id:true,filename:true,createdAt:true}});await tx.audit.create({data:{userId:u.id,action:'GENERATE',entity:'OfficeGeneratedDocument',entityId:row.id}});return row},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000})}
 async generatedDocuments(token:string,departmentId:string){const u=await this.actor(token),own=await this.scope(this.db,u,departmentId);return this.db.officeGeneratedDocument.findMany({where:{version:{template:{departmentId}},...(u.role==='ADMIN'||own?.manager?{}:{createdBy:u.id})},select:{id:true,filename:true,createdAt:true,createdBy:true,version:{select:{version:true,template:{select:{name:true}}}}},orderBy:{createdAt:'desc'},take:100})}
 async downloadGenerated(token:string,id:string){const u=await this.actor(token);const row=await this.db.officeGeneratedDocument.findUnique({where:{id},include:{version:{include:{template:true}}}});if(!row)throw new ForbiddenException();const own=await this.scope(this.db,u,row.version.template.departmentId);if(u.role!=='ADMIN'&&!own?.manager&&row.createdBy!==u.id)throw new ForbiddenException();return {filename:row.filename,format:row.version.format,data:Buffer.from(row.data).toString('base64')}}
}
