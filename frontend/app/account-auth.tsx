'use client';
import {useState,useRef,type FormEvent} from 'react';
import {login,request} from './api-client';
import styles from './account-auth.module.css';
type Session={token:string;role:string;roles?:string[];mustChangePassword?:boolean};
export default function AccountAuth({session,onSession}:{session:Session|null;onSession:(s:Session|null)=>void}){
 const [mode,M]=useState<'login'|'register'|'forgot'>('login'),[email,E]=useState(''),[password,P]=useState(''),[next,N]=useState(''),[confirm,C]=useState(''),[show,S]=useState(false),[busy,B]=useState(false),[error,X]=useState(''),[notice,J]=useState('');const lock=useRef(false);
 const forced=!!session?.mustChangePassword;
 function switchMode(m:typeof mode){M(m);P('');N('');C('');X('');J('');S(false)}
 async function submit(e:FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;B(true);X('');J('');try{if(forced){if(next!==confirm||next===password)throw new Error('Mật khẩu mới phải khác mật khẩu cũ và khớp xác nhận');await request('auth/password',session!.token,{current:password,password:next});switchMode('login');onSession(null);J('Đã đổi mật khẩu. Vui lòng đăng nhập lại.')}else if(mode==='login'){const s=await login(email,password);P('');onSession(s)}else if(mode==='register'){if(password!==confirm)throw new Error('Mật khẩu xác nhận không khớp');await request('auth/register',undefined,{email,password});switchMode('login');J('Nếu đăng ký hợp lệ, tài khoản sẽ chờ quản trị viên phê duyệt.')}else{await request('auth/forgot-password',undefined,{email});switchMode('login');J('Nếu tài khoản đủ điều kiện, yêu cầu sẽ được quản trị viên xem xét.')}}catch(e){X(e instanceof Error?e.message:'Không thể xử lý')}finally{lock.current=false;B(false)}}
 const signingIn=!forced&&mode==='login';
 const title=forced?'Bắt buộc đổi mật khẩu':mode==='register'?'Đăng ký tài khoản':mode==='forgot'?'Khôi phục tài khoản':'Đăng nhập hệ thống quản trị';
 return <main className={styles.screen}>
  <div className={styles.layout}>
   <section className={styles.hero} aria-label="PHAT DECORS">
    <div className={styles.brand}>
     <img className={styles.logo} src="/phat-decors-logo.png" alt="PHAT DECORS" width={72} height={72}/>
     <span className="company-wordmark company-wordmark-on-dark" aria-hidden="true">PHAT DECORS</span>
    </div>
    <h2>Thông minh trong vận hành.<br/>Bền vững trong năng lượng.</h2>
    <p>Quản lý thương mại, kho hàng, tài chính và nhân sự trên cùng một hệ thống.</p>
   </section>
   <form className={styles.card} onSubmit={submit} aria-labelledby="auth-title">
    <div className={styles.identity}>
     <span className={styles.mark} aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 15a7 7 0 0 1 11-6M3 8l2 2m6-8v3m7 0-2 3M2 15h2M11 20l9-8 9 8M14 18v10h12V18m-10 3a7 7 0 0 1 8 0m-6 3a3.5 3.5 0 0 1 4 0"/></svg></span>
     <span className="company-wordmark company-wordmark-on-dark">PHAT DECORS</span>
    </div>
    <h1 id="auth-title">{title}</h1>
    <p className={styles.intro}>{forced?'Thiết lập mật khẩu mới để tiếp tục.':mode==='register'?'Tạo tài khoản để gửi yêu cầu phê duyệt.':mode==='forgot'?'Gửi yêu cầu hỗ trợ đến quản trị viên.':'Chào mừng bạn trở lại ManageXNKvaKD.'}</p>
    {!forced&&<div className={styles.field}>
     <label htmlFor="auth-email">Email</label>
     <div className={styles.control}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
      <input id="auth-email" type="email" required maxLength={254} autoComplete="username" placeholder="ten@congty.vn" value={email} onChange={e=>E(e.target.value)}/>
     </div>
    </div>}
    {(forced||mode!=='forgot')&&<div className={styles.field}>
     <div className={styles.fieldHeading}>
      <label htmlFor="auth-password">{forced?'Mật khẩu tạm thời':'Mật khẩu'}</label>
      {signingIn&&<button className={styles.link} type="button" disabled={busy} onClick={()=>switchMode('forgot')}>Quên mật khẩu?</button>}
     </div>
     <div className={styles.control}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/></svg>
      <input id="auth-password" className={styles.password} type={show?'text':'password'} required minLength={mode==='register'&&!forced?12:1} maxLength={256} autoComplete={mode==='register'&&!forced?'new-password':'current-password'} placeholder="••••••••" value={password} onChange={e=>P(e.target.value)}/>
      <button className={styles.eye} type="button" aria-label={show?'Ẩn mật khẩu':'Hiện mật khẩu'} onClick={()=>S(v=>!v)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>{show&&<path d="m3 3 18 18"/>}</svg></button>
     </div>
    </div>}
    {forced&&<label className={styles.field}>Mật khẩu mới<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={next} onChange={e=>N(e.target.value)}/></label>}
    {(forced||mode==='register')&&<label className={styles.field}>Xác nhận mật khẩu mới<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={confirm} onChange={e=>C(e.target.value)}/></label>}
    {error&&<p className={styles.error} role="alert">{error}</p>}
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    <button className={styles.submit} disabled={busy}>{busy?'Đang xử lý…':forced?'Cập nhật mật khẩu':mode==='register'?'Đăng ký':mode==='forgot'?'Gửi yêu cầu':'Đăng nhập'}</button>
    <footer className={styles.footer}>{forced?<button className={styles.link} type="button" disabled={busy} onClick={()=>{switchMode('login');onSession(null)}}>Đăng xuất</button>:signingIn?<>Chưa có tài khoản? <button className={styles.link} type="button" disabled={busy} onClick={()=>switchMode('register')}>Đăng ký tài khoản</button></>:<button className={styles.link} type="button" disabled={busy} onClick={()=>switchMode('login')}>Quay lại đăng nhập</button>}</footer>
   </form>
  </div>
 </main>;
}
