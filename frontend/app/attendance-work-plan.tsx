'use client';

export type WorkPlan={regularMinutes:number;overtimeMinutes:number;overtimeRate:string|null};
export type DraftWorkPlan={regular:string;overtime:string;rate:string};
const money=(value:number)=>value.toLocaleString('vi-VN',{maximumFractionDigits:2})+' đ';
const hours=(minutes:number)=> (minutes/60).toLocaleString('vi-VN',{maximumFractionDigits:2})+' giờ';
export function workPlanPayload(draft:DraftWorkPlan){
 return {regularMinutes:Math.round(Number(draft.regular)*60),overtimeMinutes:Math.round(Number(draft.overtime)*60),overtimeRate:draft.rate};
}
export function WorkPlanSummary({plan,minutes}:{plan:WorkPlan;minutes?:number|null}){
 const recorded=minutes==null?null:Math.max(0,Math.min(plan.overtimeMinutes,minutes-plan.regularMinutes));
 return <div><p>Dự kiến: hành chính {hours(plan.regularMinutes)} · ngoài giờ {hours(plan.overtimeMinutes)}
  {plan.overtimeRate&&<> × {money(Number(plan.overtimeRate))}/giờ</>}.</p>
  {recorded!==null&&<p>Theo công thực tế: hành chính {hours(minutes!-recorded)} · ngoài giờ {hours(recorded)}
   {plan.overtimeRate&&<> · tiền ngoài giờ {money(recorded*Number(plan.overtimeRate)/60)}</>}.</p>}
 </div>;
}
export default function AttendanceWorkPlan({draft,change,defaultRate='',regularRate,breakMinutes=0}:{
 draft:DraftWorkPlan;change:(draft:DraftWorkPlan)=>void;defaultRate?:string;regularRate?:string;breakMinutes?:number;
}){
 const {regularMinutes,overtimeMinutes}=workPlanPayload(draft),rate=Number(draft.rate||defaultRate);
 const valid=regularMinutes+overtimeMinutes>0&&regularMinutes+overtimeMinutes+breakMinutes<=1440;
 const estimated=overtimeMinutes*rate/60;
 return <fieldset><legend>Phân bổ giờ công dự kiến</legend>
  <label>Giờ hành chính<input type="number" min="0" max="24" step="any" required value={draft.regular} onChange={e=>change({...draft,regular:e.target.value})}/></label>
  <label>Giờ ngoài giờ<input type="number" min="0" max="24" step="any" required value={draft.overtime} onChange={e=>change({...draft,overtime:e.target.value})}/></label>
  {!!overtimeMinutes&&<label>Đơn giá ngoài giờ (VNĐ/giờ)<input type="number" min="0.01" max="999999999999.99" step="0.01"
   value={draft.rate} required={!defaultRate} placeholder={defaultRate||'Nhập đơn giá đề xuất'} onChange={e=>change({...draft,rate:e.target.value})}/></label>}
  {valid?<p>Dự kiến {hours(regularMinutes+overtimeMinutes)}
   {!!overtimeMinutes&&<> · Tiền ngoài giờ {money(estimated)}</>}
   {regularRate!==undefined&&<> · Tổng tiền công dự kiến {money(regularMinutes*Number(regularRate)/60+estimated)}</>}.</p>:
   <p>Giờ công phải lớn hơn 0. Tổng giờ công và thời gian nghỉ tối đa 24 giờ.</p>}
  <p>Hệ thống tính giờ ngoài giờ sau khi đủ giờ hành chính, trong giới hạn đã khai. Công ngoài giờ chờ admin duyệt.</p>
 </fieldset>;
}
