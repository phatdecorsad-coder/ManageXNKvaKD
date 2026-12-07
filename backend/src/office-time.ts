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

/** Allocate already-rounded payable minutes across Vietnam calendar months.
 * Without actual break timestamps, allocate proportionally to rounded interval.
 * Largest remainder preserves the exact payable total; ties favor earlier months.
 */
export function attendanceMonthAllocation(start:Date,end:Date,breakMinutes:number):{month:string;minutes:number}[]{
 const total=attendanceMinutes(start,end,breakMinutes);
 const first=roundedTime(start,'IN'),last=roundedTime(end,'OUT');
 if(last<=first)return [];
 const parts:{month:string;weight:number;minutes:number;remainder:number}[]=[];
 let cursor=first;
 while(cursor<last){
  const local=new Date(cursor*60000+25200000);
  const month=local.toISOString().slice(0,7);
  const boundary=(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+1,1)-25200000)/60000;
  const next=Math.min(last,boundary),weight=next-cursor;
  const numerator=total*weight,denominator=last-first;
  parts.push({month,weight,minutes:Math.floor(numerator/denominator),remainder:numerator%denominator});
  cursor=next;
 }
 const remaining=total-parts.reduce((s,p)=>s+p.minutes,0);
 const ranked=[...parts].sort((a,b)=>b.remainder-a.remainder||a.month.localeCompare(b.month));
 for(let i=0;i<remaining;i++)ranked[i].minutes++;
 return parts.map(({month,minutes})=>({month,minutes}));
}

/** Validate a proposed allocation before it can be persisted or used for payroll. */
export function validateAttendanceAllocation(start:Date,end:Date,breakMinutes:number,proposal:unknown):{month:string;minutes:number}[]{
 const expected=attendanceMonthAllocation(start,end,breakMinutes);
 if(!Array.isArray(proposal)||proposal.length!==expected.length)throw new Error('Invalid allocation months');
 const allowed=new Set(expected.map(p=>p.month)),seen=new Set<string>();
 const result:{month:string;minutes:number}[]=[];
 for(const p of proposal){
  if(!p||typeof p.month!=='string'||!allowed.has(p.month)||seen.has(p.month)||!Number.isSafeInteger(p.minutes)||p.minutes<0)throw new Error('Invalid allocation entry');
  seen.add(p.month);result.push({month:p.month,minutes:p.minutes});
 }
 if(result.reduce((s,p)=>s+p.minutes,0)!==attendanceMinutes(start,end,breakMinutes))throw new Error('Allocation total mismatch');
 return result.sort((a,b)=>a.month.localeCompare(b.month));
}
