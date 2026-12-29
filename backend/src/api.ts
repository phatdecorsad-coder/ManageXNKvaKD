import {rolesOf} from './access';
import type {IncomingMessage} from 'node:http';
import {maintenanceDefaults,validateMaintenance} from './office-maintenance';
import {CommunityChat} from './community-chat';
import {OfficeService} from './office';
import {analyzeQuotationTemplate,generateQuotationTemplate,readQuotationTemplateUpload} from './quotation-template';
import {PeriodService} from './period';
import { Controller, Get, Post, Put, Delete, Body, Param, Query, Headers, ForbiddenException, UnauthorizedException, BadRequestException, HttpException, Ip, Req, StreamableFile, ServiceUnavailableException } from '@nestjs/common';
import { PrismaClient, Direction } from '@prisma/client';
import { issueSession, verifyPassword, sessionClaims } from './auth';
import { CatalogService } from './catalog';
import { TradeService } from './trade';
import { InventoryService } from './inventory';
import {CashService} from './cash';
import { AccountingService } from './accounting';
import { LogisticsService } from './logistics';
import { ReportsService } from './reports';
import { ShippingService } from './shipping';
import {SystemService} from './system';
export const database = new PrismaClient();
const catalog=new CatalogService(database), trade=new TradeService(database), inventory=new InventoryService(database), accounting=new AccountingService(database), logistics=new LogisticsService(database), reports=new ReportsService(database);
const shipping=new ShippingService(database);
const system=new SystemService(database);
const office=new OfficeService(database);
const chat=new CommunityChat(database);
async function chatActor(h:string){return sessionClaims(await checkedToken(h))!.id;}
function token(h:string|undefined){if(!h?.startsWith('Bearer '))throw new UnauthorizedException();return h.slice(7);}
const attempts=new Map<string,{count:number;until:number}>();
function limit(key:string,max:number){const now=Date.now();for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);if(attempts.size>=10000&&!attempts.has(key))throw new HttpException('Too many requests',429);const v=attempts.get(key)??{count:0,until:now+15*60*1000};if(v.count>=max)throw new HttpException('Too many attempts',429);v.count++;attempts.set(key,v);}
let quotationUploadBusy=false;
async function quotationTemplateAccess(h:string|undefined){
 const t=await checkedToken(h),userId=sessionClaims(t)!.id;
 const user=await database.user.findUnique({where:{id:userId},select:{role:true}});
 if(user?.role!=='ADMIN')throw new ForbiddenException();
 return t;
}
async function checkedModule(h:string|undefined,module:string){const t=await checkedToken(h);const claims=sessionClaims(t)!;const u=await database.user.findUniqueOrThrow({where:{id:claims.id},select:{role:true}});if(u.role!=='ADMIN'){const row=await database.setting.findUnique({where:{key:'module-restrictions:'+claims.id}});const policy=row?.value as Record<string,unknown>|undefined;if(policy?.[module]===false)throw new ForbiddenException('Module bị giới hạn');}return t;}
async function checkedToken(h:string|undefined,allowPasswordChange=false){const t=token(h),claims=sessionClaims(t);if(!claims)throw new UnauthorizedException();const u=await database.user.findUnique({where:{id:claims.id},select:{active:true,sessionVersion:true}});if(!u?.active||u.sessionVersion!==claims.version)throw new UnauthorizedException();if(!allowPasswordChange&&(await database.setting.findUnique({where:{key:'password-change-required:'+claims.id}}))?.value===true)throw new ForbiddenException('Cần đổi mật khẩu');return t;}
@Controller()
export class ApiController {
 @Post('community/presence') async communityPeople(@Headers('authorization') h:string){return chat.people(await chatActor(h));}
 @Get('community/messages') async communityMessages(@Headers('authorization') h:string,@Query('peer') peer?:string,@Query('before') before?:string){return chat.messages(await chatActor(h),peer,before);}
 @Post('community/messages') async communitySend(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){const id=await chatActor(h);limit('community-write:'+id,240);return chat.send(id,b??{});}
 @Post('community/read') async communityRead(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return chat.read(await chatActor(h),String(b?.peer??''),String(b?.lastId??''));}
 @Post('community/upload') async communityUpload(@Headers('authorization') h:string,@Query('peer') peer:string,@Query('name') name:string,@Query('mime') mime:string,@Query('voice') voice:string,@Req() req:IncomingMessage){
  const id=await chatActor(h);limit('community-upload:'+id,30);
  if(req.headers['content-type']!=='application/octet-stream')throw new BadRequestException('Tệp không hợp lệ.');
  return chat.upload(id,req,req.headers['content-length'],peer,name,mime,voice==='1');
 }
 @Get('community/messages/:id/file') async communityFile(@Headers('authorization') h:string,@Param('id') id:string){
  const file=await chat.attachment(await chatActor(h),id);return new StreamableFile(file.data,{type:file.mime??'application/octet-stream',disposition:'attachment'});
 }
 @Post('community/messages/:id/reaction') async communityReaction(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return chat.react(await chatActor(h),id,b?.emoji);}
 @Delete('community/messages/:id') async communityRemove(@Headers('authorization') h:string,@Param('id') id:string){return chat.remove(await chatActor(h),id);}
 @Get('community/calls/incoming') async communityIncoming(@Headers('authorization') h:string){return (await chat.incoming(await chatActor(h)))??{};}
 @Get('community/calls/:id') async communityCallState(@Headers('authorization') h:string,@Param('id') id:string){return chat.callState(await chatActor(h),id);}
 @Post('community/calls') async communityCall(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){const id=await chatActor(h);limit('community-call:'+id,30);return chat.call(id,b??{});}
 @Post('community/calls/:id') async communityChangeCall(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return chat.changeCall(await chatActor(h),id,b??{});}

 @Post('auth/register') async register(@Body() b:Record<string,unknown>,@Ip() ip:string){limit('register:'+ip,5);return system.register(b);}
 @Post('auth/forgot-password') async forgotPassword(@Body() b:Record<string,unknown>,@Ip() ip:string){limit('forgot:'+ip,5);return system.requestReset(b);}
 @Get('account-requests') async accountRequests(@Headers('authorization') h:string){return system.accountRequests(await checkedToken(h));}

 @Post('users/:id/reset-password') async resetPassword(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return system.resetPassword(await checkedToken(h),id,b);}

 @Get('office/maintenance') async maintenanceStatus(@Headers('authorization') h:string){const t=await checkedToken(h),u=await database.user.findUnique({where:{id:sessionClaims(t)!.id}});if(u?.role!=='ADMIN')throw new ForbiddenException();const config=await database.setting.findUnique({where:{key:'office-maintenance-config'}});const runs=await database.setting.findMany({where:{key:{startsWith:'office-maintenance:'}},orderBy:{key:'desc'},take:30});const emails=await Promise.all(['PENDING','SENT','FAILED'].map(async state=>({state,count:await database.setting.count({where:{key:{startsWith:'office-email:'},value:{path:['state'],equals:state}}})})));return {config:config?.value??maintenanceDefaults,runs,emails,schedulerEnabled:process.env.OFFICE_MAINTENANCE_ENABLED==='true',emailEnabled:process.env.OFFICE_EMAIL_ENABLED==='true'};}
 @Put('office/maintenance') async maintenanceConfig(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){const t=await checkedToken(h),u=await database.user.findUnique({where:{id:sessionClaims(t)!.id}});if(u?.role!=='ADMIN')throw new ForbiddenException();const value=validateMaintenance(b);return database.$transaction(async tx=>{await tx.setting.upsert({where:{key:'office-maintenance-config'},create:{key:'office-maintenance-config',value},update:{value}});await tx.audit.create({data:{userId:u.id,action:'SAVE',entity:'OfficeMaintenance',entityId:'config'}});return value;});}
 @Get('office/module-restrictions') async ownModuleRestrictions(@Headers('authorization') h:string){const t=await checkedToken(h);return system.moduleRestrictions(t,sessionClaims(t)!.id);}

 @Post('users/:id/revoke-sessions') async revokeSessions(@Headers('authorization') h:string,@Param('id') id:string){return system.revokeSessions(await checkedToken(h),id);}
 @Get('users/:id/module-restrictions') async moduleRestrictions(@Headers('authorization') h:string,@Param('id') id:string){return system.moduleRestrictions(await checkedToken(h),id);}
 @Put('users/:id/module-restrictions') async saveModuleRestrictions(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return system.saveModuleRestrictions(await checkedToken(h),id,b);}

 @Post('office/templates') async officeUploadTemplate(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.uploadTemplate(await checkedModule(h,'documents'),b);}
 @Get('office/departments/:id/templates') async officeTemplates(@Headers('authorization') h:string,@Param('id') id:string){return office.templates(await checkedModule(h,'documents'),id);}
 @Post('office/template-versions/:id/fields') async officeConfigureTemplate(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.configureTemplate(await checkedModule(h,'documents'),id,b);}
 @Post('office/template-versions/:id/generate') async officeGenerateDocument(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.generateDocument(await checkedModule(h,'documents'),id,b);}
 @Get('office/departments/:id/generated-documents') async officeGeneratedDocuments(@Headers('authorization') h:string,@Param('id') id:string){return office.generatedDocuments(await checkedModule(h,'documents'),id);}
 @Get('office/generated-documents/:id/download') async officeDownloadGenerated(@Headers('authorization') h:string,@Param('id') id:string){return office.downloadGenerated(await checkedModule(h,'documents'),id);}

 @Get('office/notifications') async officeNotifications(@Headers('authorization') h:string){return office.notifications(await checkedToken(h));}
 @Post('office/notifications/read') async officeReadNotifications(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.readNotifications(await checkedToken(h),b);}

 @Get('office/me') async officeMe(@Headers('authorization') h:string){return office.myProfile(await checkedToken(h));}
 @Get('office/me/bank') async officeOwnBank(@Headers('authorization') h:string){return {bank:await office.ownBank(await checkedModule(h,'payroll'))};}
 @Get('office/account-profiles/:id') async officeAccountProfile(@Headers('authorization') h:string,@Param('id') id:string){return office.accountProfile(await checkedToken(h),id);}
 @Get('office/departments/:id/member-profiles/:member') async officeMemberProfile(@Headers('authorization') h:string,@Param('id') id:string,@Param('member') member:string){return office.memberProfile(await checkedToken(h),id,member);}
 @Post('office/me/profile') async officeSaveProfile(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveProfile(await checkedToken(h),b);}

 @Get('office/departments/:id/plans') async officePlans(@Headers('authorization') h:string,@Param('id') id:string,@Query('from') from:string,@Query('to') to:string){return office.dailyPlans(await checkedModule(h,'plans'),id,from,to);}
 @Post('office/plans') async officeSavePlan(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveDailyPlan(await checkedModule(h,'plans'),b);}

 @Get('office/tasks/:id/details') async officeTaskDetails(@Headers('authorization') h:string,@Param('id') id:string){return office.taskDetails(await checkedModule(h,'tasks'),id);}
 @Post('office/tasks/:id/details') async officeTaskDetailWrite(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.taskDetailWrite(await checkedModule(h,'tasks'),id,b);}

 @Post('office/teams') async officeSaveTeam(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveTeam(await checkedModule(h,'tasks'),b);}
 @Post('office/teams/:id/members') async officeAddTeamMember(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.addTeamMember(await checkedModule(h,'tasks'),id,b);}
 @Get('office/departments/:id/teams') async officeTeams(@Headers('authorization') h:string,@Param('id') id:string){return office.teams(await checkedModule(h,'tasks'),id);}
 @Get('office/task-board') async officeTaskBoard(@Headers('authorization') h:string){return office.taskBoard(await checkedModule(h,'tasks'));}
 @Post('office/tasks/departments') async officeDepartmentTasks(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.createDepartmentTasks(await checkedModule(h,'tasks'),b);}
 @Put('office/tasks/:id') async officeUpdateTask(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.updateTask(await checkedModule(h,'tasks'),id,b);}
 @Delete('office/tasks/:id') async officeDeleteTask(@Headers('authorization') h:string,@Param('id') id:string){return office.updateTask(await checkedModule(h,'tasks'),id);}
 @Post('office/tasks') async officeCreateTask(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.createTask(await checkedModule(h,'tasks'),b);}
 @Get('office/departments/:id/tasks') async officeTasks(@Headers('authorization') h:string,@Param('id') id:string){return office.tasks(await checkedModule(h,'tasks'),id);}
 @Post('office/tasks/:id/status') async officeTaskStatus(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.taskStatus(await checkedModule(h,'tasks'),id,b);}

 @Post('office/bank-details') async officeSaveBank(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveBankDetails(await checkedModule(h,'payroll'),b);}
 @Get('office/departments/:id/bank-details/:userId') async officeBank(@Headers('authorization') h:string,@Param('id') id:string,@Param('userId') userId:string){return office.bankDetails(await checkedModule(h,'payroll'),userId,id);}
 @Get('office/payslips/:id/transfer-details') async officeTransferDetails(@Headers('authorization') h:string,@Param('id') id:string){return office.salaryTransferDetails(await checkedModule(h,'payroll'),id);}

 @Post('office/salary-payments') async officeSalaryPayment(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.salaryPayment(await checkedModule(h,'payroll'),b);}
 @Post('office/salary-payments/:id/reverse') async officeReverseSalary(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.reverseSalaryPayment(await checkedModule(h,'payroll'),id,b);}
 @Get('office/departments/:id/salary-balances') async officeSalaryBalances(@Headers('authorization') h:string,@Param('id') id:string){return office.salaryBalances(await checkedModule(h,'payroll'),id);}

 @Post('office/departments/:id/payroll/finalize') async officeFinalizePayroll(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.finalizePayroll(await checkedModule(h,'payroll'),id,b);}

 @Post('office/payroll/policy') async officePayPolicy(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.payrollPolicy(await checkedModule(h,'payroll'),b);}
 @Get('office/exports/attendance') async officeCompanyAttendance(@Headers('authorization') h:string,@Query('month') month:string){return office.companyAttendance(await checkedModule(h,'attendance'),month);}
 @Get('office/exports/payroll') async officeCompanyPayroll(@Headers('authorization') h:string,@Query('period') period:string){return office.companyPayroll(await checkedModule(h,'payroll'),period);}
 @Get('office/departments/:id/payroll/year') async officeAnnualPayslip(@Headers('authorization') h:string,@Param('id') id:string,@Query('year') year:string,@Query('membershipId') member:string){return office.annualPayslip(await checkedModule(h,'payroll'),id,year,member);}
 @Get('office/departments/:id/payroll') async officePayroll(@Headers('authorization') h:string,@Param('id') id:string,@Query('month') month:string){return office.payrollPreview(await checkedModule(h,'payroll'),id,month);}

 @Get('office/departments/:id/overtime-rate') async officeOvertimeRate(@Headers('authorization') h:string,@Param('id') id:string){return office.overtimePolicy(await checkedModule(h,'attendance'),id);}
 @Put('office/departments/:id/overtime-rate') async officeSetOvertimeRate(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.overtimePolicy(await checkedModule(h,'attendance'),id,b??{});}
 @Post('office/departments/:id/attendance/import') async officeAttendanceImport(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.importAttendance(await checkedModule(h,'attendance'),id,b??{});}
 @Get('office/carousel') async officeCarousel(@Headers('authorization') h:string){return office.carousel(await checkedToken(h));}
 @Post('office/carousel') async officeAddCarousel(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.changeCarousel(await checkedToken(h),b??{});}
 @Delete('office/carousel/:id') async officeDeleteCarousel(@Headers('authorization') h:string,@Param('id') id:string){return office.changeCarousel(await checkedToken(h),undefined,id);}
 @Get('office/module-images') async officeModuleImages(@Headers('authorization') h:string){return office.moduleImages(await checkedToken(h));}
 @Put('office/module-images/:module') async officeSaveModuleImage(@Headers('authorization') h:string,@Param('module') module:string,@Body() b:Record<string,unknown>){return office.saveModuleImage(await checkedToken(h),module,b??{});}
 @Post('office/attendance/supplement') async officeSupplement(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.supplementAttendance(await checkedModule(h,'attendance'),b);}
 @Get('office/attendance/:id/history') async officeAttendanceHistory(@Headers('authorization') h:string,@Param('id') id:string){return office.attendanceHistory(await checkedModule(h,'attendance'),id);}

 @Post('office/attendance/:id/edit-grant') async officeGrantEdit(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.grantAttendanceEdit(await checkedModule(h,'attendance'),id,b);}
 @Post('office/attendance/:id/edit') async officeEditAttendance(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.editAttendance(await checkedModule(h,'attendance'),id,b);}

 @Get('office/evidence/:id') async officeEvidence(@Headers('authorization') h:string,@Param('id') id:string){return office.viewEvidence(await checkedModule(h,'attendance'),id);}
 @Post('office/evidence/purge') async officePurgeEvidence(@Headers('authorization') h:string){return office.purgeEvidence(await checkedModule(h,'attendance'));}

 @Get('office/departments/:id/attendance/shifts') async officeAttendanceShifts(@Headers('authorization') h:string,@Param('id') id:string){return office.attendanceShifts(await checkedModule(h,'attendance'),id);}
 @Post('office/attendance/check') async officeAttendanceCheck(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.attendanceCheck(await checkedModule(h,'attendance'),b);}
 @Get('office/company-links') async officeCompanyLinks(@Headers('authorization') h:string){return office.companyLinks(await checkedToken(h));}
 @Post('office/company-links') async officeAddCompanyLink(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.changeCompanyLink(await checkedToken(h),null,b??{});}
 @Put('office/company-links/:id') async officeEditCompanyLink(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.changeCompanyLink(await checkedToken(h),id,b??{});}
 @Delete('office/company-links/:id') async officeDeleteCompanyLink(@Headers('authorization') h:string,@Param('id') id:string){return office.changeCompanyLink(await checkedToken(h),id);}
 @Post('office/attendance/check-in') async officeCheckIn(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.checkIn(await checkedModule(h,'attendance'),b);}
 @Post('office/attendance/:id/check-out') async officeCheckOut(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.checkOut(await checkedModule(h,'attendance'),id,b);}
 @Get('office/departments/:id/attendance/report') async officeAttendanceReport(@Headers('authorization') h:string,@Param('id') id:string,@Query('month') month:string,@Query('membershipId') member?:string){return office.attendanceReport(await checkedModule(h,'attendance'),id,month,member);}
 @Get('office/departments/:id/attendance') async officeAttendance(@Headers('authorization') h:string,@Param('id') id:string,@Query('month') month:string){return office.attendance(await checkedModule(h,'attendance'),id,month);}
 @Post('office/attendance/:id/allocation') async officeSaveAllocation(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.saveAttendanceAllocation(await checkedModule(h,'payroll'),id,b);}
 @Post('office/attendance/:id/approve') async officeApproveAttendance(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.approveAttendance(await checkedModule(h,'attendance'),id,b);}

 @Get('office/locations/:id/quota') async officeQuota(@Headers('authorization') h:string,@Param('id') id:string,@Query('day') day:string){return office.quota(await checkedModule(h,'schedule'),id,day);}
 @Get('office/locations/:id/quota-range') async officeQuotaRange(@Headers('authorization') h:string,@Param('id') id:string,@Query('from') from:string,@Query('to') to:string){return office.quotaRange(await checkedModule(h,'schedule'),id,from,to);}
 @Post('office/quotas/company') async officeSaveCompanyQuota(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveCompanyQuota(await checkedModule(h,'schedule'),b??{});}
 @Post('office/quotas') async officeSaveQuota(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveQuota(await checkedModule(h,'schedule'),b);}
 @Get('office/schedule/view') async officeScheduleView(@Headers('authorization') h:string,@Query('departmentId') departmentId:string|undefined,@Query('from') from:string,@Query('to') to:string){return office.scheduleView(await checkedModule(h,'schedule'),departmentId,from,to);}
 @Get('office/departments/:id/schedule/history') async officeScheduleHistory(@Headers('authorization') h:string,@Param('id') id:string){return office.scheduleHistory(await checkedModule(h,'schedule'),id);}
 @Post('office/schedule/closure') async officeClosure(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.closeSchedule(await checkedModule(h,'schedule'),b);}
 @Post('office/shifts/:id/cancel') async officeCancelShift(@Headers('authorization') h:string,@Param('id') id:string){return office.cancelShift(await checkedModule(h,'schedule'),id);}

 @Get('office/departments/:id/locations') async officeLocations(@Headers('authorization') h:string,@Param('id') id:string){return office.locations(await checkedModule(h,'schedule'),id);}
 @Post('office/locations') async officeSaveLocation(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveLocation(await checkedModule(h,'schedule'),b);}
 @Get('office/departments/:id/shifts') async officeShifts(@Headers('authorization') h:string,@Param('id') id:string,@Query('from') from:string,@Query('to') to:string){return office.shifts(await checkedModule(h,'schedule'),id,from,to);}
 @Post('office/shifts') async officeRegisterShift(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.registerShift(await checkedModule(h,'schedule'),b);}

 @Get('office/employee-directory') async officeEmployeeDirectory(@Headers('authorization') h:string){return office.employeeDirectory(await checkedToken(h));}
 @Get('office/departments') async officeDepartments(@Headers('authorization') h:string){return office.departments(await checkedToken(h));}
 @Post('office/departments') async officeSaveDepartment(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveDepartment(await checkedToken(h),b);}
 @Get('office/departments/:id/members') async officeMembers(@Headers('authorization') h:string,@Param('id') id:string){return office.members(await checkedToken(h),id);}
 @Get('office/accounts/:id/memberships') async officeAccountMemberships(@Headers('authorization') h:string,@Param('id') id:string){return office.accountMemberships(await checkedToken(h),id);}
 @Post('office/accounts/:id/memberships') async officeAddAccountMemberships(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return office.accountMemberships(await checkedToken(h),id,b);}
 @Get('office/attendance/person-summary') async officeAttendancePersonSummary(@Headers('authorization') h:string,@Query('month') month:string,@Query('personId') personId?:string){return office.peopleSummary(await checkedModule(h,'attendance'),month,'attendance',personId);}
 @Get('office/payroll/person-summary') async officePayrollPersonSummary(@Headers('authorization') h:string,@Query('month') month:string,@Query('personId') personId?:string){return office.peopleSummary(await checkedModule(h,'payroll'),month,'payroll',personId);}
 @Post('office/members') async officeSaveMember(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return office.saveMember(await checkedToken(h),b);}

 @Post('auth/login') async login(@Body() b:{email:string;password:string},@Ip() ip:string){
 if(typeof b?.email!=='string'||typeof b?.password!=='string'||b.email.length>254||b.password.length>256)throw new BadRequestException();
 const email=b.email.trim().toLowerCase();limit('ip:'+ip,100);limit('account:'+email,10);
 const u=await database.user.findUnique({where:{email}});
 if(!u?.active||!verifyPassword(b.password,u.passwordHash))throw new UnauthorizedException('Invalid credentials');
 attempts.delete('account:'+email);const mustChangePassword=(await database.setting.findUnique({where:{key:'password-change-required:'+u.id}}))?.value===true;return {token:issueSession(u.id,u.sessionVersion),role:u.role,roles:rolesOf(u),mustChangePassword};
 }
 @Get('users') async users(@Headers('authorization') h:string){return system.users(await checkedToken(h));}
 @Post('users') async createUser(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.create(await checkedToken(h),b);}
 @Put('users/:id') async updateUser(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return system.update(await checkedToken(h),id,b);}
 @Post('auth/password') async changePassword(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.changePassword(await checkedToken(h,true),b);}
 @Get('audit') async audit(@Headers('authorization') h:string,@Query('page') p='1'){return system.audit(await checkedToken(h),Number(p));}
 @Get('settings/sidebar-watermark') async sidebarWatermark(@Headers('authorization') h:string){return system.sidebarWatermark(await checkedToken(h));}
 @Put('settings/sidebar-watermark') async saveSidebarWatermark(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.saveSidebarWatermark(await checkedToken(h),b);}
 @Get('settings/company') async company(@Headers('authorization') h:string){return system.settings(await checkedToken(h));}
 @Put('settings/company') async saveCompany(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.saveSettings(await checkedToken(h),b);}
 @Get('products') async products(@Headers('authorization') h:string,@Query('search') s='',@Query('page') p='1',@Query('images') images='1',@Query('orderDirection') d?:string,@Query('stock') stock?:string){return catalog.list(await checkedToken(h),s,Number(p),50,images!=='0',d,stock==='1');}
 @Get('products/:id/order-price') async productOrderPrice(@Headers('authorization') h:string,@Param('id') id:string,@Query('direction') d:string){return catalog.orderPrice(await checkedToken(h),id,d);}
 @Get('products/:id/image') async productImage(@Headers('authorization') h:string,@Param('id') id:string){return catalog.image(await checkedToken(h),id);}
 @Put('products/:id/image') async saveProductImage(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return catalog.saveImage(await checkedToken(h),id,b);}
 @Post('products') async createProduct(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return catalog.save(await checkedToken(h),b);}
 @Post('purchase-products') async purchaseProduct(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return catalog.createPurchaseProduct(await checkedToken(h),b??{});}
 @Post('products/import') async importProducts(@Headers('authorization') h:string,@Body() b:unknown){return catalog.importProducts(await checkedToken(h),b);}
 @Put('products/:id') async updateProduct(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return catalog.save(await checkedToken(h),b,id);}
 @Get('partners/:kind') async partners(@Headers('authorization') h:string,@Param('kind') k:'supplier'|'customer'){return catalog.partners(await checkedToken(h),k);}
 @Post('partners/import') async importPartners(@Headers('authorization') h:string,@Body() b:unknown){return trade.importPartners(await checkedToken(h),b);}
 @Post('partners') async createPartner(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return trade.savePartner(await checkedToken(h),b);}
 @Put('partners/:id') async updatePartner(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.savePartner(await checkedToken(h),b,id);}
 @Get('orders/:id/quotation') async quotation(@Headers('authorization') h:string,@Param('id') id:string){return trade.quotation(await checkedToken(h),id);}
 @Post('orders/:id/quotation-template/analyze') async quotationTemplateAnalysis(@Headers('authorization') h:string,@Param('id') id:string,@Body() body:Record<string,unknown>,@Req() req:IncomingMessage){
  const t=await quotationTemplateAccess(h);
  return this.withQuotationUpload(req,body,async input=>{
   if(input.useAI===true)limit('quotation-ai:'+sessionClaims(t)!.id,20);
   return analyzeQuotationTemplate(input,await trade.quotation(t,id));
  });
 }
 @Post('orders/:id/quotation-template/generate') async quotationTemplateGenerate(@Headers('authorization') h:string,@Param('id') id:string,@Body() body:Record<string,unknown>,@Req() req:IncomingMessage){
  const t=await quotationTemplateAccess(h);
  return this.withQuotationUpload(req,body,async (input,binary)=>{
   const result=await generateQuotationTemplate(input,await trade.quotation(t,id),binary);
   return Buffer.isBuffer(result.data)?new StreamableFile(result.data,{disposition:'attachment; filename="quotation.'+result.format+'"'}):result;
  });
 }
 private async withQuotationUpload<T>(req:IncomingMessage,body:Record<string,unknown>,run:(input:Record<string,unknown>,binary:boolean)=>Promise<T>){
  const binary=req.headers['content-type']==='application/octet-stream';
  if(!binary)return run(body??{},false);
  if(quotationUploadBusy)throw new ServiceUnavailableException('Đang xử lý mẫu báo giá khác. Vui lòng thử lại sau.');
  quotationUploadBusy=true;
  try{return await run(await readQuotationTemplateUpload(req,req.headers['content-length']),true);}
  finally{quotationUploadBusy=false;}
 }
 @Put('orders/:id/quotation') async saveQuotation(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.quotation(await checkedToken(h),id,b??{});}
 @Get('orders') async orders(@Headers('authorization') h:string,@Query('direction') d:Direction,@Query('page') p='1',@Query('includeArchived') archived?:string){return trade.listOrders(await checkedToken(h),d,Number(p),archived==='1'?'include':archived==='only'?'only':'exclude');}
 @Post('orders') async createOrder(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return trade.createDraft(await checkedToken(h),b);}
 @Put('orders/:id/financials') async updateOrderFinancials(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.updateFinancials(await checkedToken(h),id,b);}
 @Get('orders/:id/deletion-preview') async orderDeletionPreview(@Headers('authorization') h:string,@Param('id') id:string){return trade.deletionPreview(await checkedToken(h),id);}
 @Delete('orders/:id') async deleteDraftOrder(@Headers('authorization') h:string,@Param('id') id:string){return trade.deleteDraft(await checkedToken(h),id);}
 @Put('orders/:id') async updateDraftOrder(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.updateDraft(await checkedToken(h),id,b);}
 @Get('warehouse-orders') async warehouseOrders(@Headers('authorization') h:string,@Query('direction') d:string,@Query('page') p='1',@Query('orderId') id?:string){return inventory.orders(await checkedToken(h),d,Number(p),id);}
 @Get('warehouses') async warehouses(@Headers('authorization') h:string){return inventory.warehouses(await checkedToken(h));}
 @Post('warehouses/import') async importWarehouses(@Headers('authorization') h:string,@Body() b:unknown){return inventory.importWarehouses(await checkedToken(h),b);}
 @Post('inventory/opening/import') async importOpening(@Headers('authorization') h:string,@Body() b:unknown){return inventory.importOpening(await checkedToken(h),b);}
 @Post('warehouses') async createWarehouse(@Headers('authorization') h:string,@Body() b:{code:string;name:string}){return inventory.createWarehouse(await checkedToken(h),b);}
 @Put('warehouses/:id') async updateWarehouse(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:NonNullable<Parameters<InventoryService['changeWarehouse']>[2]>){return inventory.changeWarehouse(await checkedToken(h),id,b??{} as typeof b);}
 @Delete('warehouses/:id') async deleteWarehouse(@Headers('authorization') h:string,@Param('id') id:string){return inventory.changeWarehouse(await checkedToken(h),id);}
 @Put('stock-movements/:id') async updateStockMovement(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:NonNullable<Parameters<InventoryService['changeMovement']>[2]>){return inventory.changeMovement(await checkedToken(h),id,b??{} as typeof b);}
 @Delete('stock-movements/:id') async deleteStockMovement(@Headers('authorization') h:string,@Param('id') id:string){return inventory.changeMovement(await checkedToken(h),id);}
 @Get('stock-slips') async stockSlip(@Headers('authorization') h:string,@Query('ids') ids=''){return inventory.slipData(await checkedToken(h),ids.split(','));}
 @Get('stock-slip-templates/:direction') async stockSlipTemplate(@Headers('authorization') h:string,@Param('direction') d:string){return inventory.slipTemplate(await checkedToken(h),d);}
 @Put('stock-slip-templates/:direction') async saveStockSlipTemplate(@Headers('authorization') h:string,@Param('direction') d:string,@Body() b:Record<string,unknown>){return inventory.slipTemplate(await checkedToken(h),d,b??{});}
 @Put('stock-movements/:id/slip-details') async saveStockSlipDetails(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return inventory.saveSlipDetails(await checkedToken(h),id,b);}
 @Get('inventory/:warehouse/movements') async movements(@Headers('authorization') h:string,@Param('warehouse') w:string,@Query('page') p='1'){return inventory.movements(await checkedToken(h),w,Number(p));}
 @Get('inventory/:warehouse') async stock(@Headers('authorization') h:string,@Param('warehouse') w:string){return inventory.balances(await checkedToken(h),w);}
 @Post('inventory/reconcile') async reconcile(@Headers('authorization') h:string,@Body() b:Parameters<InventoryService['reconcile']>[1]){return inventory.reconcile(await checkedToken(h),b);}
 @Post('inventory/transfer') async transfer(@Headers('authorization') h:string,@Body() b:Parameters<InventoryService['transfer']>[1]){return inventory.transfer(await checkedToken(h),b);}
 @Post('inventory') async movement(@Headers('authorization') h:string,@Body() b:Parameters<InventoryService['post']>[1]){return inventory.post(await checkedToken(h),b);}
 @Get('opening-debts') async openingDebts(@Headers('authorization') h:string,@Query('type') t:string,@Query('page') p='1'){return accounting.openingList(await checkedToken(h),t,Number(p));}
 @Post('opening-debts/import') async importOpeningDebts(@Headers('authorization') h:string,@Body() b:unknown){return accounting.importOpening(await checkedToken(h),b);}
 @Get('opening-debts/:id/payments') async openingHistory(@Headers('authorization') h:string,@Param('id') id:string){return accounting.openingHistory(await checkedToken(h),id);}
 @Put('opening-payments/:id') async updateOpeningPayment(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return accounting.changePayment(await checkedToken(h),id,true,b??{});}
 @Delete('opening-payments/:id') async deleteOpeningPayment(@Headers('authorization') h:string,@Param('id') id:string){return accounting.changePayment(await checkedToken(h),id,true);}
 @Post('opening-payments') async openingPayment(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return accounting.openingPayment(await checkedToken(h),b);}
 @Post('cash/reconcile/:id') async reconcileBank(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:unknown){return new CashService(database).reconcile(await checkedToken(h),id,b);}
 @Get('cash/daily') async cashDaily(@Headers('authorization') h:string,@Query('month') month:string){return new CashService(database).daily(await checkedToken(h),month);}
 @Get('cash/summary') async cashSummary(@Headers('authorization') h:string,@Query('year') y:string){return new CashService(database).summary(await checkedToken(h),Number(y));}
 @Get('cash/accounts') async cashAccounts(@Headers('authorization') h:string){return new CashService(database).accounts(await checkedToken(h));}
 @Put('cash/accounts/:id') async updateCashAccount(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return new CashService(database).changeAccount(await checkedToken(h),id,b??{});}
 @Delete('cash/accounts/:id') async deleteCashAccount(@Headers('authorization') h:string,@Param('id') id:string){return new CashService(database).changeAccount(await checkedToken(h),id);}
 @Post('cash/accounts') async createCash(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return new CashService(database).create(await checkedToken(h),b);}
 @Put('cash/entries/:id') async updateCashEntry(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return new CashService(database).changeManualEntry(await checkedToken(h),id,b??{});}
 @Delete('cash/entries/:id') async deleteCashEntry(@Headers('authorization') h:string,@Param('id') id:string){return new CashService(database).changeManualEntry(await checkedToken(h),id);}
 @Post('cash/entries') async cashPost(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return new CashService(database).post(await checkedToken(h),b);}
 @Get('cash/entries/:id') async cashEntries(@Headers('authorization') h:string,@Param('id') id:string,@Query('month') m:string,@Query('page') p='1'){return new CashService(database).entries(await checkedToken(h),id,m,Number(p));}
 @Get('balances') async balances(@Headers('authorization') h:string,@Query('page') p='1',@Query('type') t='ALL'){return accounting.balances(await checkedToken(h),Number(p),t);}
 @Get('payments/:orderId') async paymentHistory(@Headers('authorization') h:string,@Param('orderId') id:string){return accounting.paymentHistory(await checkedToken(h),id);}
 @Post('orders/:id/reopen') async reopenOrder(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.reopen(await checkedToken(h),id,b??{});}
 @Post('orders/:id/complete') async completeOrder(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.complete(await checkedToken(h),id,b);}
 @Put('payments/:id') async updatePayment(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return accounting.changePayment(await checkedToken(h),id,false,b??{});}
 @Delete('payments/:id') async deletePayment(@Headers('authorization') h:string,@Param('id') id:string){return accounting.changePayment(await checkedToken(h),id,false);}
 @Post('payments') async payment(@Headers('authorization') h:string,@Body() b:Parameters<AccountingService['payment']>[1]){return accounting.payment(await checkedToken(h),b);}
 @Get('expenses') async expenses(@Headers('authorization') h:string,@Query('from') f:string,@Query('to') t:string,@Query('page') p='1',@Query('category') c=''){return accounting.expenses(await checkedToken(h),f,t,Number(p),c);}
 @Put('expenses/:id') async updateExpense(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return accounting.changeExpense(await checkedToken(h),id,b??{});}
 @Delete('expenses/:id') async deleteExpense(@Headers('authorization') h:string,@Param('id') id:string){return accounting.changeExpense(await checkedToken(h),id);}
 @Post('expenses') async expense(@Headers('authorization') h:string,@Body() b:Parameters<AccountingService['expense']>[1]){return accounting.expense(await checkedToken(h),b);}
 @Get('expenses/total') async expenseTotal(@Headers('authorization') h:string,@Query('from') f:string,@Query('to') t:string){return accounting.expenseTotal(await checkedToken(h),f,t);}
 @Put('costing/lines/:id/unit-cost') async setUnitCost(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return logistics.changeUnitCost(await checkedToken(h),id,b??{});}
 @Delete('costing/lines/:id/unit-cost') async resetUnitCost(@Headers('authorization') h:string,@Param('id') id:string){return logistics.changeUnitCost(await checkedToken(h),id);}
 @Get('costing/:id') async costing(@Headers('authorization') h:string,@Param('id') id:string){return logistics.costing(await checkedToken(h),id);}
 @Get('logistics/:id') async listLogistics(@Headers('authorization') h:string,@Param('id') id:string){return logistics.list(await checkedToken(h),id);}
 @Put('logistics/:id') async updateLogistics(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Parameters<LogisticsService['updateExpense']>[2]){return logistics.updateExpense(await checkedToken(h),id,b);}
 @Delete('logistics/:id') async deleteLogistics(@Headers('authorization') h:string,@Param('id') id:string){return logistics.deleteExpense(await checkedToken(h),id);}
 @Delete('import-tax/:lineId') async deleteImportTax(@Headers('authorization') h:string,@Param('lineId') id:string){return logistics.deleteTax(await checkedToken(h),id);}
 @Put('import-tax/:id') async saveTax(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return logistics.saveTax(await checkedToken(h),id,b);}
 @Post('logistics') async addLogistics(@Headers('authorization') h:string,@Body() b:Parameters<LogisticsService['addExpense']>[1]){return logistics.addExpense(await checkedToken(h),b);}
 @Get('shipping/:orderId/documents/:id/attachment') async attachment(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('id') id:string){return shipping.attachment(await checkedToken(h),o,id);}
 @Put('shipping/:orderId/documents/:id/attachment') async upload(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return shipping.upload(await checkedToken(h),o,id,b);}
 @Get('shipping/:orderId') async shippingList(@Headers('authorization') h:string,@Param('orderId') o:string){return shipping.list(await checkedToken(h),o);}
 @Post('shipping/:orderId/:kind') async shippingCreate(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('kind') k:string,@Body() b:Record<string,unknown>){return shipping.save(await checkedToken(h),o,k,b);}
 @Delete('shipping/:orderId/:kind/:id') async shippingDelete(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('kind') k:string,@Param('id') id:string){return shipping.remove(await checkedToken(h),o,k,id);}
 @Put('shipping/:orderId/:kind/:id') async shippingUpdate(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('kind') k:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return shipping.save(await checkedToken(h),o,k,b,id);}
 @Get('periods') async periods(@Headers('authorization') h:string){return new PeriodService(database).list(await checkedToken(h));}
 @Put('periods/:month') async setPeriod(@Headers('authorization') h:string,@Param('month') m:string,@Body() b:Record<string,unknown>){return new PeriodService(database).set(await checkedToken(h),m,b);}
 @Get('reports/dashboard') async dashboard(@Headers('authorization') h:string,@Query('month') m:string){return reports.dashboard(await checkedToken(h),m);}
 @Get('reports/annual') async annual(@Headers('authorization') h:string,@Query('year') y:string){return reports.annual(await checkedToken(h),y);}
 @Put('reports/income-tax/:month') async incomeTax(@Headers('authorization') h:string,@Param('month') m:string,@Body() b:Record<string,unknown>){return reports.saveTax(await checkedToken(h),m,b);}
 @Get('reports/payroll-reconciliation') async payrollReconciliation(@Headers('authorization') h:string,@Query('month') m:string){return reports.payrollReconciliation(await checkedToken(h),m);}
 @Get('reports/payroll-policy') async payrollPolicy(@Headers('authorization') h:string){return reports.payrollPolicy(await checkedToken(h));}
 @Put('reports/payroll-policy') async savePayrollPolicy(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return reports.savePayrollPolicy(await checkedToken(h),b);}
 @Get('reports/monthly') async monthly(@Headers('authorization') h:string,@Query('month') m:string){return reports.monthly(await checkedToken(h),m);}
 @Get('reports/low-stock') async lowStock(@Headers('authorization') h:string){return reports.lowStock(await checkedToken(h));}
}
