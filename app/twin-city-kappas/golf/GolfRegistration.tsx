'use client';
import {useState,useEffect,useRef} from 'react';
import styles from './golf.module.css';
type Order={orderId:string;status:string;amount:number;participantCount:number;currency:string;holdUntil:number|null};
export default function GolfRegistration({terms,termsRevision,registrationOpen}:{terms:string;termsRevision:string;registrationOpen:boolean}){
 const [count,setCount]=useState(1),[names,setNames]=useState(['','']),[email,setEmail]=useState(''),[accept,setAccept]=useState(false),[order,setOrder]=useState<Order|null>(null),[token,setToken]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const reqId=useRef('');
 async function request(input:Record<string,unknown>){
  const res=await fetch('/api/events/golf/registration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),cache:'no-store'});
  const data=await res.json();if(!res.ok||!data.ok)throw Error(data.error||'Registration is temporarily unavailable.');return data.result;
 }
 useEffect(()=>{let t='';try{const hash=new URLSearchParams(location.hash.slice(1)).get('registration');t=hash||sessionStorage.getItem('ea-golf-registration')||'';if(hash)history.replaceState(null,'',location.pathname+location.search+'#register');if(t){setToken(t);sessionStorage.setItem('ea-golf-registration',t);request({action:'status',token:t}).then(setOrder).catch(()=>setMessage('Registration link unavailable.'));}}catch{/* storage optional */}},[]);
 async function action(kind:string){
  setBusy(true);setMessage('');
  try{
   if(kind==='register'){if(!reqId.current)reqId.current=crypto.randomUUID();const result=await request({action:'register',requestId:reqId.current,email,names:names.slice(0,count),acceptTerms:accept,termsRevision});setToken(result.token);setOrder(result);try{sessionStorage.setItem('ea-golf-registration',result.token)}catch{}}
   else if(kind==='checkout'){const result=await request({action:'checkout',token});const url=new URL(result.url);if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw Error('Unexpected payment destination.');location.assign(url.href);}
   else{const result=await request({action:kind,token});setOrder(result);}
  }catch(e){setMessage(e instanceof Error?e.message:'Registration unavailable.');}finally{setBusy(false);}
 }
 return <div className={styles.entryForm}>
 {order?<><h3>Registration status: {order.status.replaceAll('_',' ')}</h3><p>{order.participantCount} golfer(s) · ${(order.amount/100).toFixed(2)}</p><p className={styles.orderReference}>Order reference: {order.orderId}</p>{order.status==='held'?<button disabled={busy} onClick={()=>action('checkout')}>Continue to secure payment</button>:null}{['held','waitlisted','paid'].includes(order.status)?<button disabled={busy} onClick={()=>{if(window.confirm('Cancel this registration under the published policy?'))action('cancel')}}>Cancel registration</button>:null}<button disabled={busy} onClick={()=>action('status')}>Refresh status</button></>:!registrationOpen?<p>Registration is closed. Existing registration links remain available.</p>:<form onSubmit={e=>{e.preventDefault();action('register')}} style={{display:'grid',gap:14}}>
 <label>Entry type <select value={count} onChange={e=>{setCount(Number(e.target.value));reqId.current=''}} disabled={busy}><option value={1}>Individual ($85)</option><option value={2}>Two-player team ($170)</option></select></label>
 <label>Email address <input type="email" required maxLength={254} value={email} onChange={e=>{setEmail(e.target.value);reqId.current=''}} disabled={busy}/></label>
 {names.slice(0,count).map((name,i)=><label key={i}>Golfer {i+1} full name <input required maxLength={100} value={name} onChange={e=>{setNames(n=>n.map((v,j)=>j===i?e.target.value:v));reqId.current=''}} disabled={busy}/></label>)}
 <details><summary>Registration and refund terms</summary><p style={{whiteSpace:'pre-wrap'}}>{terms}</p></details><label><input type="checkbox" required checked={accept} onChange={e=>setAccept(e.target.checked)} disabled={busy}/> I accept the published registration and refund terms.</label><button disabled={busy||!accept} type="submit">Reserve my place</button></form>}
 <p role="status" aria-live="polite">{busy?'Processing…':message}</p></div>;
}
