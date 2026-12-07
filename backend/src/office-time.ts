export function roundedTime(date:Date,kind:'IN'|'OUT'):number{
 const t=date.getTime();if(!Number.isFinite(t))throw new Error('Invalid timestamp');
 const minute=Math.floor(t/60000);const m=((minute%60)+60)%60;
 const offset=kind==='IN'?(m<=10?0:m<=39?30:60):(m<=15?0:m<=45?30:60);
 return minute-m+offset;
}
export function attendanceMinutes(start:Date,end:Date,breakMinutes:number):number{
 if(end.getTime()<=start.getTime()||!Number.isSafeInteger(breakMinutes)||breakMinutes<0||breakMinutes>(end.getTime()-start.getTime())/60000)throw new Error('Invalid attendance interval');
 return Math.round(Math.max(0,roundedTime(end,'OUT')-roundedTime(start,'IN')-breakMinutes)/30)*30;
}
export function requiresApproval(actual:Date,planned:Date):boolean{
 if(!Number.isFinite(actual.getTime())||!Number.isFinite(planned.getTime()))throw new Error('Invalid timestamp');
 return actual.getTime()-planned.getTime()>15*60000;
}
