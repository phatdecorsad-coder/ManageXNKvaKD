import {PrismaClient,Prisma,Role} from '@prisma/client';
import {BadRequestException,ForbiddenException,UnauthorizedException} from '@nestjs/common';
import {readSession,hashPassword,verifyPassword} from './auth';
import {allowed,rolesOf,type Principal} from './access';
import {assignMemberships} from './office-membership';
const select={id:true,email:true,role:true,additionalRoles:true,active:true,createdAt:true} as const;
function publicUser<T extends Principal>(user:T){
 const {additionalRoles,...rest}=user;
 return {...rest,roles:rolesOf(user)};
}
function parseRoles(input:unknown){
 const values=Object.values(Role);
 if(!Array.isArray(input)||input.length<1||input.length>values.length||
  input.some(r=>!values.includes(r as Role))||new Set(input).size!==input.length)
  throw new BadRequestException('Chọn ít nhất một vai trò hợp lệ, không trùng lặp.');
 const roles=values.filter(r=>input.includes(r));
 // ADMIN is always primary so legacy admin-only checks remain authoritative.
 return {role:roles[0],additionalRoles:roles.slice(1)};
}
function grants(b:Record<string,unknown>){
 if('roles' in b&&'role' in b)throw new BadRequestException('Chỉ gửi một định dạng vai trò.');
 return parseRoles('roles' in b?b.roles:[b.role]);
}
function password(v:unknown){if(typeof v!=='string'||v.length<12||v.length>256)throw new BadRequestException('Password must be 12–256 characters');return v;}
export class SystemService{
 constructor(private db:PrismaClient){}
 private async auth(token:string){const id=readSession(token);if(!id)throw new UnauthorizedException();const u=await this.db.user.findUnique({where:{id}});if(!u?.active)throw new UnauthorizedException();return u;}
 async users(token:string){const u=await this.auth(token);if(!allowed(u,'users','read'))throw new ForbiddenException();return (await this.db.user.findMany({select,orderBy:{email:'asc'},take:500})).map(publicUser);}
 async create(token:string,b:Record<string,unknown>){const u=await this.auth(token);if(u.role!=='ADMIN')throw new ForbiddenException();if(typeof b.email!=='string'||b.email.length>254||!/^\S+@\S+\.\S+$/.test(b.email))throw new BadRequestException('Invalid account');const permission=grants(b);const passwordHash=hashPassword(password(b.password));return this.db.$transaction(async tx=>{const v=await tx.user.create({data:{email:(b.email as string).trim().toLowerCase(),...permission,passwordHash},select});if(b.memberships!==undefined)await assignMemberships(tx,u.id,v.id,b.memberships,true);await tx.audit.create({data:{userId:u.id,action:'CREATE',entity:'User',entityId:v.id}});return publicUser(v);},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000});}
 async update(token:string,id:string,b:Record<string,unknown>){
  const u=await this.auth(token);
  if(u.role!=='ADMIN'||u.id===id)throw new ForbiddenException();
  const changing='roles' in b||'role' in b;
  if(('active' in b&&typeof b.active!=='boolean')||(!changing&&typeof b.active!=='boolean'))
   throw new BadRequestException('Trạng thái tài khoản không hợp lệ.');
  const permission=changing?grants(b):undefined;
  return this.db.$transaction(async tx=>{
   const current=await tx.user.findUnique({where:{id},select});
   if(!current)throw new BadRequestException('Không tìm thấy tài khoản.');
   if(permission?.role==='ADMIN'&&await tx.setting.findUnique({where:{key:'registration-pending:'+id}}))
    throw new ForbiddenException('Không thể cấp quyền Quản trị khi duyệt đăng ký mới.');
   if('expectedRoles' in b){
    const expected=parseRoles(b.expectedRoles);
    if(rolesOf(expected).join(',')!==rolesOf(current).join(','))
     throw new BadRequestException('Vai trò đã thay đổi. Tải lại danh sách tài khoản trước khi lưu.');
   }
   // A status-only change cannot replace grants. Legacy callers must not flatten a multi-role user.
   if('role' in b&&current.additionalRoles.length&&b.role!==current.role)
    throw new BadRequestException('Hãy tải lại trang và chọn đầy đủ vai trò.');
   const fields='role' in b&&current.additionalRoles.length?{}:permission;
   const v=await tx.user.update({where:{id},data:{...fields,
    ...(typeof b.active==='boolean'?{active:b.active}:{}),sessionVersion:{increment:1}},select});
   if(v.active)await tx.setting.deleteMany({where:{key:'registration-pending:'+id}});
   await tx.audit.create({data:{userId:u.id,action:'UPDATE_ACCESS',entity:'User',entityId:id}});
   return publicUser(v);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }
 async changePassword(token:string,b:Record<string,unknown>){const u=await this.auth(token);if(typeof b.current!=='string'||!verifyPassword(b.current,u.passwordHash))throw new UnauthorizedException('Invalid current password');const passwordHash=hashPassword(password(b.password));await this.db.$transaction(async tx=>{const result=await tx.user.updateMany({where:{id:u.id,passwordHash:u.passwordHash},data:{passwordHash,sessionVersion:{increment:1}}});if(result.count!==1)throw new BadRequestException('Password changed concurrently');await tx.setting.deleteMany({where:{key:'password-change-required:'+u.id}});await tx.audit.create({data:{userId:u.id,action:'CHANGE_PASSWORD',entity:'User',entityId:u.id}});});return {ok:true};}
 async audit(token:string,page:number){const u=await this.auth(token);if(!allowed(u,'audit','read'))throw new ForbiddenException();if(!Number.isSafeInteger(page)||page<1||page>100000)throw new BadRequestException('Invalid page');return this.db.audit.findMany({include:{user:{select:{email:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*50,take:50});}
 async settings(token:string){const u=await this.auth(token);return this.db.setting.findUnique({where:{key:'company'}});}
 async sidebarWatermark(token:string){
  await this.auth(token);
  const setting=await this.db.setting.findUnique({where:{key:'sidebar-watermark'}});
  return {image:typeof setting?.value==='string'?setting.value:''};
 }
 async saveSidebarWatermark(token:string,input:Record<string,unknown>){
  const user=await this.auth(token);
  if(user.role!=='ADMIN')throw new ForbiddenException();
  const image=input?.image;
  if(typeof image!=='string'||image.length>350000)throw new BadRequestException('Ảnh nền không hợp lệ hoặc quá lớn.');
  if(image){
   const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
   if(!match)throw new BadRequestException('Ảnh nền phải là PNG hoặc JPEG.');
   const bytes=Buffer.from(match[2],'base64');
   const signature=match[1]==='png'?Buffer.from([137,80,78,71,13,10,26,10]):Buffer.from([255,216,255]);
   if(bytes.length>262144||!bytes.subarray(0,signature.length).equals(signature))throw new BadRequestException('Ảnh nền không hợp lệ hoặc quá lớn.');
  }
  return this.db.$transaction(async tx=>{
   const key='sidebar-watermark';
   await tx.setting.upsert({where:{key},create:{key,value:image},update:{value:image}});
   await tx.audit.create({data:{userId:user.id,action:'UPDATE',entity:'Setting',entityId:key}});
   return {image};
  });
 }
 async saveSettings(token:string,b:Record<string,unknown>){const u=await this.auth(token);if(!allowed(u,'settings','write'))throw new ForbiddenException();const value:Record<string,string>={};for(const k of ['name','taxCode','address','phone','email']){if(typeof b[k]!=='string'||(b[k] as string).length>500)throw new BadRequestException('Invalid company field');value[k]=(b[k] as string).trim();}if(!value.name)throw new BadRequestException('Company name required');if(b.logo!==undefined){if(typeof b.logo!=='string'||b.logo.length>350000)throw new BadRequestException('Invalid logo');if(b.logo){const m=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(b.logo);if(!m)throw new BadRequestException('Logo must be PNG or JPEG');const bytes=Buffer.from(m[2],'base64');if(bytes.length>262144||!(m[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.subarray(0,3).equals(Buffer.from([255,216,255]))))throw new BadRequestException('Invalid logo image');}value.logo=b.logo;}return this.db.$transaction(async tx=>{if(b.website!==undefined){
 const website=b.website;
 if(typeof website!=='string'||website.trim().length>500)throw new BadRequestException('Website không hợp lệ.');
 value.website=website.trim();
 }else{
 const previous=await tx.setting.findUnique({where:{key:'company'}});
 const website=(previous?.value as {website?:unknown}|undefined)?.website;
 if(typeof website==='string')value.website=website;
 }
 const v=await tx.setting.upsert({where:{key:'company'},create:{key:'company',value},update:{value}});await tx.audit.create({data:{userId:u.id,action:'UPDATE',entity:'Setting',entityId:'company'}});return v;});}

 async revokeSessions(token:string,id:string){const u=await this.auth(token);if(u.role!=='ADMIN'&&u.id!==id)throw new ForbiddenException();return this.db.$transaction(async tx=>{await tx.user.update({where:{id},data:{sessionVersion:{increment:1}}});await tx.audit.create({data:{userId:u.id,action:'REVOKE_SESSIONS',entity:'User',entityId:id}});return {ok:true}})}
 async moduleRestrictions(token:string,id:string){const u=await this.auth(token);if(u.role!=='ADMIN'&&u.id!==id)throw new ForbiddenException();const row=await this.db.setting.findUnique({where:{key:'module-restrictions:'+id}});return row?.value??{}}
 async saveModuleRestrictions(token:string,id:string,b:Record<string,unknown>){const u=await this.auth(token);if(u.role!=='ADMIN'||u.id===id)throw new ForbiddenException();const modules=['schedule','attendance','payroll','tasks','plans','documents'];const value:Record<string,boolean>={};for(const k of Object.keys(b)){if(!modules.includes(k)||typeof b[k]!=='boolean')throw new BadRequestException('Quyền module không hợp lệ');value[k]=b[k] as boolean}return this.db.$transaction(async tx=>{const target=await tx.user.findUnique({where:{id}});if(!target||target.role==='ADMIN')throw new ForbiddenException();const key='module-restrictions:'+id;await tx.setting.upsert({where:{key},create:{key,value},update:{value}});await tx.user.update({where:{id},data:{sessionVersion:{increment:1}}});await tx.audit.create({data:{userId:u.id,action:'UPDATE_MODULE_RESTRICTIONS',entity:'User',entityId:id}});return value})}

 async resetPassword(token:string,id:string,b:Record<string,unknown>){const u=await this.auth(token);if(u.role!=='ADMIN'||u.id===id)throw new ForbiddenException();const passwordHash=hashPassword(password(b.password));return this.db.$transaction(async tx=>{const target=await tx.user.findUnique({where:{id}});if(!target||target.role==='ADMIN')throw new ForbiddenException();await tx.user.update({where:{id},data:{passwordHash,sessionVersion:{increment:1}}});await tx.setting.upsert({where:{key:'password-change-required:'+id},create:{key:'password-change-required:'+id,value:true},update:{value:true}});await tx.setting.deleteMany({where:{key:'reset-request:'+id}});await tx.audit.create({data:{userId:u.id,action:'RESET_PASSWORD',entity:'User',entityId:id}});return {ok:true}})}

 async register(b:Record<string,unknown>){const email=accountEmail(b.email),passwordHash=hashPassword(password(b.password));await this.db.$transaction(async tx=>{const existing=await tx.user.findUnique({where:{email}});if(existing)return;const u=await tx.user.create({data:{email,passwordHash,role:'SALES',active:false}});await tx.setting.create({data:{key:'registration-pending:'+u.id,value:true}});},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch(e=>{if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')return;throw e});return {ok:true}}
 async requestReset(b:Record<string,unknown>){const email=accountEmail(b.email);const u=await this.db.user.findUnique({where:{email}});if(u?.active&&u.role!=='ADMIN'){const key='reset-request:'+u.id;await this.db.setting.upsert({where:{key},create:{key,value:{requestedAt:new Date().toISOString()}},update:{value:{requestedAt:new Date().toISOString()}}})}return {ok:true}}
 async accountRequests(token:string){const u=await this.auth(token);if(u.role!=='ADMIN')throw new ForbiddenException();const rows=await this.db.setting.findMany({where:{OR:[{key:{startsWith:'registration-pending:'}},{key:{startsWith:'reset-request:'}}]},take:500,orderBy:{key:'asc'}});const ids=rows.map(r=>r.key.split(':')[1]);const users=await this.db.user.findMany({where:{id:{in:ids}},select});return rows.flatMap(r=>{const user=users.find(x=>x.id===r.key.split(':')[1]);return user?[{user:publicUser(user),kind:r.key.startsWith('registration-')?'REGISTRATION':'RESET',details:r.value}]:[]})}
}
function accountEmail(v:unknown){if(typeof v!=='string'||v.length>254||!/^\S+@\S+\.\S+$/.test(v.trim()))throw new BadRequestException('Email không hợp lệ');return v.trim().toLowerCase()}
