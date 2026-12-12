'use client';
import {useState} from 'react';
export default function NativeEventRehearsal({slug}:{slug:string}){
 const [count,setCount]=useState(2),[order,setOrder]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[requestId,setRequestId]=useState('');
 async function act(action:string){
  setBusy(true);setMessage('');
  try{
   let id=requestId;if(action==='register'&&!id){id=crypto.randomUUID();setRequestId(id);}
   const response=await fetch('/api/portal/'+encodeURIComponent(slug)+'/events/native-rehearsal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,requestId:id,count,orderId:order})});
   const data=await response.json();if(!response.ok||!data.ok)throw Error('Operation unavailable; no live payment was initiated.');
   if(action==='register'){setOrder(data.result.orderId);setMessage('Synthetic order: '+data.result.status);setRequestId('');}
   if(action==='checkout'){const u=new URL(data.result.url);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com')throw Error('Unexpected checkout destination');window.location.assign(u.href);}
   if(action==='tick')setMessage('Worker processed: '+data.result.results.join(', '));
  }catch(e){setMessage(e instanceof Error?e.message:'Preview operation unavailable.');}finally{setBusy(false);}
 }
 return <section className="ep-module-card"><h3>Test the registration flow</h3><p>Fictional participant records only. The checkout uses Stripe test mode and notifications go to a synthetic inbox.</p><label htmlFor="native-count">Number of golfers</label> <select id="native-count" value={count} onChange={e=>{setCount(Number(e.target.value));setRequestId('');setOrder('');}} disabled={busy}><option value={1}>One golfer</option><option value={2}>Two golfers</option></select><p>{count===1?'$85':'$170'} test entry</p><p><button className="ep-btn" disabled={busy} onClick={()=>act('register')}>Create synthetic registration</button></p>{order?<p><button className="ep-btn" disabled={busy} onClick={()=>act('checkout')}>Open test checkout</button></p>:null}<p><button className="ep-btn" disabled={busy} onClick={()=>act('tick')}>Run notification rehearsal</button></p><p role="status">{busy?'Processing synthetic request…':message}</p></section>;
}
