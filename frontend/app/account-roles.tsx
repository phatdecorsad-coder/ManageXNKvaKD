'use client';
import {useState} from 'react';
import CatalogDialog from './catalog-dialog';
import styles from './account-roles.module.css';

const options=[
 ['ADMIN','Quản trị'],['DIRECTOR','Giám đốc'],['ACCOUNTANT','Kế toán'],
 ['WAREHOUSE','Kho'],['SALES','Kinh doanh'],['TRADE','Xuất nhập khẩu'],
] as const;

export function roleSummary(value:readonly string[]){
 return options.filter(([key])=>value.includes(key)).map(([,label])=>label).join(' · ');
}

export function RoleFields({value,onChange,disabled,allowAdmin=true}:{
 value:string[];onChange:(value:string[])=>void;disabled:boolean;allowAdmin?:boolean;
}){
 return <fieldset disabled={disabled} className={styles.fields}>
  <legend>Vai trò hệ thống</legend>
  <div className={styles.options}>
   {options.filter(([key])=>allowAdmin||key!=='ADMIN').map(([key,label])=>
    <label key={key} className={styles.option}>
     <input type="checkbox" checked={value.includes(key)}
      onChange={e=>onChange(e.target.checked?[...value,key]:value.filter(r=>r!==key))}/>
     {label}
    </label>
   )}
  </div>
  <p className={styles.hint}>{!value.length?'Chọn ít nhất một vai trò.':value.includes('ADMIN')
   ?'Quản trị có toàn quyền hệ thống, kể cả quản lý tài khoản. Chỉ cấp khi cần thiết.'
   :'Tài khoản có quyền của tất cả vai trò đã chọn. Quyền phòng ban không đổi.'}</p>
 </fieldset>;
}

export function AccountRoles({email,initial,disabled,save}:{
 email:string;initial:string[];disabled:boolean;save:(value:string[])=>Promise<void>;
}){
 const [draft,setDraft]=useState<string[]|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const changed=draft!==null&&(draft.length!==initial.length||draft.some(key=>!initial.includes(key)));
 async function submit(){
  if(!draft?.length||!changed||busy||disabled)return;
  if(draft.includes('ADMIN')&&!initial.includes('ADMIN')&&
   !window.confirm('Cấp toàn quyền quản trị hệ thống cho '+email+'?'))return;
  setBusy(true);setError('');
  try{await save(draft);setDraft(null)}
  catch(e){setError(e instanceof Error?e.message:'Không thể lưu vai trò.')}
  finally{setBusy(false)}
 }
 return <>
  <button type="button" className={styles.trigger} disabled={disabled||busy}
   aria-haspopup="dialog" aria-label={'Vai trò hệ thống của '+email+': '+roleSummary(initial)}
   onClick={()=>{setError('');setDraft([...initial])}}>
   <span>{roleSummary(initial)}</span><span aria-hidden="true">▾</span>
  </button>
  {draft&&<CatalogDialog title="Vai trò hệ thống" busy={busy} onClose={()=>setDraft(null)}>
   <form onSubmit={e=>{e.preventDefault();void submit()}}>
    <p className={styles.account}>{email}</p>
    <RoleFields value={draft} onChange={setDraft} disabled={busy||disabled}/>
    <p className={styles.hint}>Sau khi lưu, người dùng cần đăng nhập lại để áp dụng quyền mới.</p>
    {error&&<p role="alert">{error}</p>}
    <div className={styles.actions}>
     <button type="button" disabled={busy} onClick={()=>setDraft(null)}>Hủy</button>
     <button className="module-primary" disabled={busy||disabled||!changed||!draft.length}>
      {busy?'Đang lưu…':'Lưu vai trò'}
     </button>
    </div>
   </form>
  </CatalogDialog>}
 </>;
}
