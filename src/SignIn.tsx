import { useState } from 'react';
import { ArrowLeft, ArrowRight, Boxes, ChevronRight, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import {configured,supabase} from './api';
export default function SignIn() {
 const [error,setError]=useState(() => {
  const query=new URLSearchParams(window.location.search);
  const hash=new URLSearchParams(window.location.hash.slice(1));
  return query.has('error')||hash.has('error')?'Googleログインを完了できませんでした。許可されたアカウントでもう一度お試しください。':'';
 });
 const [busy,setBusy]=useState(false);
 const [emergency,setEmergency]=useState(false);
 const [emergencyId,setEmergencyId]=useState('');
 const [displayName,setDisplayName]=useState('');
 const [password,setPassword]=useState('');
 async function signIn(){
  if(!supabase||busy)return;
  setBusy(true);setError('');
  try {
   const redirectTo=new URL('./',window.location.href).href;
   const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo,queryParams:{prompt:'select_account'}}});
   if(error)throw error;
  } catch {
   setError('Googleログインを開始できませんでした。通信状態を確認し、解決しない場合は運営管理者に連絡してください。');
   setBusy(false);
  }
 }
 async function emergencySignIn(event:React.FormEvent){
  event.preventDefault();
  if(!supabase||busy)return;
  if(emergencyId.trim().toLowerCase()!=='emergency'){
   setError('非常用IDまたはパスワードが違います。');return;
  }
  const name=displayName.trim();
  if(!name){setError('表示名を入力してください。');return;}
  setBusy(true);setError('');
  const {error}=await supabase.auth.signInWithPassword({email:'festival-emergency@seiko.ac.jp',password});
  if(error){setError('非常用IDまたはパスワードが違います。');setBusy(false);return;}
  try{localStorage.setItem('festival-actor',name);}catch{}
  window.location.reload();
 }
 return <div className="sign-in-page">
  <div className="si-cover">
   <div className="si-brand">
    <span><Boxes size={28} strokeWidth={1.75} aria-hidden="true"/></span>
    <h1>備品管理<small>CULTURE FESTIVAL</small></h1>
   </div>
   <CrateArtwork/>
  </div>
  <section className="si-panel" aria-labelledby="si-title">
   <div className="si-inner">
    <div className="si-access"><ShieldCheck size={18} aria-hidden="true"/>文化祭運営メンバー専用</div>
    <h2 id="si-title">{!configured?'接続設定待ち':emergency?'非常用ログイン':'ログイン'}</h2>
    <p className="si-copy">{!configured?'管理者が保存先を設定すると利用できます。':emergency?'非常用のIDとパスワード、履歴に表示する名前を入力してください。':'登録済みの学校のGoogleアカウントを使います。'}</p>
    {error&&<p className="si-error" role="alert">{error}</p>}
    {!configured ? <a className="si-action" href="./SETUP.html">管理者向けの設定手順を見る<ArrowRight size={18}/></a> :
     !emergency ? <>
      <button type="button" className="si-google" onClick={()=>void signIn()} disabled={busy}>
       {busy ? <LoaderCircle className="si-loader" size={22} aria-hidden="true"/> : <GoogleIcon/>}
       {busy?'Googleへ移動しています…':'Googleでログイン'}
      </button>
      <div className="si-alternate">
       <button type="button" className="si-switch" onClick={()=>{setError('');setEmergency(true);}} disabled={busy}>
        <KeyRound size={17} aria-hidden="true"/>非常用IDでログイン<ChevronRight size={17} aria-hidden="true"/>
       </button>
      </div>
     </> : <form className="si-form" onSubmit={emergencySignIn}>
      <label>非常用ID<input value={emergencyId} onChange={e=>setEmergencyId(e.target.value)} autoComplete="username" autoCapitalize="none" required/></label>
      <label>表示名<input value={displayName} onChange={e=>setDisplayName(e.target.value)} autoComplete="name" maxLength={40} placeholder="例：2年A組 山田" required/></label>
      <label>パスワード<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/></label>
      <button type="submit" className="si-action" disabled={busy}>{busy?'確認しています…':'非常用アカウントでログイン'}<ArrowRight size={17} aria-hidden="true"/></button>
      <button type="button" className="si-switch" disabled={busy} onClick={()=>{setEmergency(false);setError('');}}><ArrowLeft size={17} aria-hidden="true"/>Googleログインに戻る</button>
     </form>}
   </div>
  </section>
 </div>;
}

function GoogleIcon() {
 return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 48 48">
  <path fill="#4285F4" d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84a10.1 10.1 0 0 1-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17Z"/>
  <path fill="#34A853" d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.69A22 22 0 0 0 24 46Z"/>
  <path fill="#FBBC05" d="M11.69 28.18A13.2 13.2 0 0 1 11 24c0-1.45.25-2.86.69-4.18v-5.69H4.34A21.9 21.9 0 0 0 2 24c0 3.55.85 6.9 2.34 9.87l7.35-5.69Z"/>
  <path fill="#EA4335" d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31A21.1 21.1 0 0 0 24 2 22 22 0 0 0 4.34 14.13l7.35 5.69c1.73-5.2 6.58-9.07 12.31-9.07Z"/>
 </svg>;
}

// Each crate has its own handles, moulded sides and stock label. The same
// isometric axes are used for the lids, floor markings and route.
function CrateArtwork() {
 return <svg className="si-art" viewBox="0 0 640 520" aria-hidden="true" focusable="false">
  <defs>
   <pattern id="si-floor" width="112" height="56" patternUnits="userSpaceOnUse">
    <path d="M0 0 112 56M0 56 112 0" fill="none" stroke="#b7cdee" strokeOpacity=".32" strokeWidth=".85"/>
   </pattern>
   <radialGradient id="si-fade"><stop offset=".25" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
   <mask id="si-grid-mask"><ellipse cx="320" cy="311" rx="426" ry="236" fill="url(#si-fade)"/></mask>
   <linearGradient id="si-crate-light" x2="0" y2="1">
    <stop stopColor="#08142b" stopOpacity=".16"/><stop offset=".16" stopColor="#08142b" stopOpacity="0"/><stop offset="1" stopColor="#08142b" stopOpacity=".08"/>
   </linearGradient>
   <linearGradient id="si-pin" x2=".3" y2="1">
    <stop stopColor="#ff7478"/><stop offset=".42" stopColor="#fa414d"/><stop offset="1" stopColor="#d31c38"/>
   </linearGradient>
   <g id="si-box-side">
    <rect y="2" width="100" height="98" rx="4" fill="currentColor"/>
    <rect y="2" width="100" height="98" rx="4" fill="url(#si-crate-light)"/>
    <rect x="8" y="14" width="84" height="73" rx="4" fill="#0d1a2e" fillOpacity=".08" stroke="white" strokeOpacity=".22"/>
    <path d="M9 85V17H91" stroke="#0a172e" strokeOpacity=".12" strokeWidth="2" fill="none"/>
    <path d="M0 10H100M0 92H100" stroke="#0a172e" strokeOpacity=".2" strokeWidth="2"/>
    <path d="M1 91H99" stroke="white" strokeOpacity=".28"/>
    <rect x="32" y="22" width="36" height="10" rx="4" fill="#122039" fillOpacity=".83"/>
    <path d="M35 32H65" stroke="white" strokeWidth="1.5" strokeOpacity=".45"/>
   </g>
   <g id="si-label">
    <rect width="40" height="26" rx="2" fill="#fff"/>
    <path d="M5 5v11m3-11v11m6-11v11m4-11v11m7-11v11m2-11v11m8-11v11" stroke="#26344a" strokeWidth="1.3"/>
    <path d="M11 5v11m10-11v11m10-11v11" stroke="#26344a" strokeWidth="2.5"/>
    <path d="M5 20H25" stroke="#75849a" strokeWidth="2"/>
   </g>
   <g id="si-crate">
    <g transform="matrix(1 .5 0 1 -100 0)">
     <use href="#si-box-side" color="var(--box-front)"/>
     <use href="#si-label" x="18" y="48"/>
     <path d="M68 66h14m-11-4V48m8 14V48m-11 4 3-4 3 4m2 0 3-4 3 4" stroke="var(--box-print)" strokeWidth="2" fill="none"/>
    </g>
    <g transform="matrix(1 -.5 0 1 0 50)">
     <use href="#si-box-side" color="var(--box-side)"/>
     <path d="M20 43v36m12-36v36m12-36v36m12-36v36m12-36v36m12-36v36" stroke="#101b32" strokeOpacity=".17" strokeWidth="5"/>
     <path d="M23 43v36m12-36v36m12-36v36m12-36v36m12-36v36m12-36v36" stroke="white" strokeOpacity=".15" strokeWidth="2"/>
    </g>
    <path d="M-104-1V8L0 60V51Z" fill="var(--box-front)"/>
    <path d="M104-1V8L0 60V51Z" fill="var(--box-side)"/>
    <path d="M-104-1 0-53 104-1 0 51Z" fill="var(--box-lid)"/>
    <path d="M-85-1 0-43 85-1 0 41Z" fill="#273a5d" fillOpacity=".07" stroke="white" strokeOpacity=".36" strokeWidth="1.5"/>
    <path d="M-85-1 0-43 85-1" stroke="#182842" strokeOpacity=".1" strokeWidth="2" fill="none"/>
    <path d="M-104-1 0 51 104-1" stroke="#fff" strokeOpacity=".36" strokeWidth="1.5" fill="none"/>
   </g>
  </defs>
  <g mask="url(#si-grid-mask)"><rect width="640" height="520" fill="url(#si-floor)"/></g>
  <g fill="#060c1b" opacity=".45">
   <path d="m60 310 152-76 110 55 110-55 128 64-242 121-110-55-20 10Z"/>
   <path d="m102 310 100-50 118 59 118-59 100 50-218 109Z"/>
  </g>
  <path d="m73 349 172 86q9 5 18 0l18-9m98-8 188-94q9-5 0-10l-10-5" fill="none" stroke="#f55765" strokeWidth="2.4" strokeDasharray="6 7" strokeLinecap="round"/>
  <g fill="#ff5864" stroke="#ff5864">
   <ellipse cx="73" cy="349" rx="13" ry="6.5" fill="none"/><ellipse cx="73" cy="349" rx="5" ry="2.5"/>
   <ellipse cx="379" cy="418" rx="5" ry="2.5"/>
  </g>
  <use href="#si-crate" className="si-slate" x="202" y="210"/>
  <use href="#si-crate" className="si-ivory" x="202" y="108"/>
  <use href="#si-crate" className="si-ivory" x="438" y="210"/>
  <use href="#si-crate" className="si-red" x="320" y="269"/>
  <g transform="translate(438 209)">
   <ellipse rx="33" ry="15" fill="none" stroke="#e63546" strokeWidth="2" opacity=".55"/>
   <ellipse rx="20" ry="9" fill="#ea263f" opacity=".24"/>
   <path d="M0-7Q-40-54-40-78A40 40 0 1 1 40-78Q40-54 0-7" fill="#ac1129"/>
   <path d="M-4-8Q-44-54-44-78A40 40 0 1 1 36-78Q36-54-4-8" fill="url(#si-pin)"/>
   <circle cx="-4" cy="-78" r="16" fill="white"/>
  </g>
 </svg>;
}
