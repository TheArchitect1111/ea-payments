'use client';
import {useState} from 'react';
import Files,{type Output} from './Files';
import {readCheckoutScope,approvedCheckoutBody,stripeTestUrl} from '@/lib/run6/storefront-checkout-client.mjs';
type Release={origin:string;commit:string;branch:string;deployment:string};
type Envelope={payload:string;signature:string};
type Action='checkout'|'status'|'delivery'|'refund';
type Scope=ReturnType<typeof readCheckoutScope>;
export default function SandboxCheckout({offering,release}:{offering:string;release:Release}){
 const [auth,setAuth]=useState<Envelope|null>(null),[scope,setScope]=useState<Scope|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('Select the independently approved authorization envelope.');
 const [state,setState]=useState(''),[url,setUrl]=useState(''),[files,setFiles]=useState<Output[]>([]),[welcome,setWelcome]=useState(''),[proof,setProof]=useState('');
 function clear(){setFiles([]);setWelcome('');setProof('');}
 async function load(file?:File){
  setAuth(null);setScope(null);setState('');setUrl('');clear();
  if(!file)return;
  setBusy(true);
  try{
   if(file.size>1100000)throw Error();
   const a=JSON.parse(await file.text()) as Envelope,s=readCheckoutScope(a,release,offering);
   for(const action of ['checkout','status','delivery','refund'])await approvedCheckoutBody(s,action);
   setAuth(a);setScope(s);setMessage('Scope matches this Preview. Server authorization is still required.');
  }catch{setMessage('Authorization invalid, expired, incomplete or for another release.');}finally{setBusy(false);}
 }
 async function run(action:Action){
  if(busy||!auth||!scope)return;
  setBusy(true);setMessage('Checking with EA…');clear();
  try{
   const current=readCheckoutScope(auth,release,offering),body=await approvedCheckoutBody(current,action);
   const r=await fetch('/api/portal/ea-factory-preview-'+current.tenant+'/run6/payment',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','x-ea-realm':'portal'},body:JSON.stringify({authorization:auth,body})});
   if(!r.ok){setState('');setUrl('');setMessage('Operation not confirmed (HTTP '+r.status+').');return;}
   const d=await r.json();
   if(action==='checkout'){
    if(d.state){setState(d.state);setUrl('');setMessage('Existing order. Check payment status.');return;}
    if(d.livemode!==false||d.requestId!==current.order.requestId||!/^cs_test_/.test(d.id))throw Error();
    setUrl(stripeTestUrl(d.url));setState('pending');setMessage('Open Stripe test checkout in a new tab.');
   }else if(action==='status'){
    if(d.requestId!==current.order.requestId||!['pending','paid','refunded'].includes(d.state)||d.entitled!==(d.state==='paid'))throw Error();
    setState(d.state);if(d.state!=='pending')setUrl('');setMessage('Server-confirmed state: '+d.state);
   }else if(action==='delivery'){
    if(!Array.isArray(d.files)||!d.files.length||!d.files.every((f:Output)=>/^[a-z-]+\.(html|svg|jpg|vcf|txt|pdf)$/.test(f.name)&&typeof f.data==='string')||typeof d.welcome!=='string'||! /^[a-f0-9]{64}$/.test(d.sha256))throw Error();
    setFiles(d.files);setWelcome(d.welcome);setProof(d.sha256);setMessage('Private sandbox package received.');
   }else{
    if(d.state!=='refunded'||typeof d.id!=='string'||!/^re_/.test(d.id))throw Error();
    setState('refunded');setUrl('');setMessage('Sandbox refund confirmed. Check status for revocation.');
   }
  }catch{clear();setUrl('');setState('');setMessage('Operation not confirmed. Check status before retrying.');}finally{setBusy(false);}
 }
 return <section style={{display:'grid',gap:16}}>
 <p><a href="/ea-storefront/run6-sign-in">Sign in with the dedicated synthetic payment identity</a> (separate reviewer-approved test scope required).</p>
 <label>Approved authorization JSON <input type="file" accept="application/json,.json" disabled={busy} onChange={e=>void load(e.target.files?.[0])}/></label>
 {scope&&<p>Test amount: ${(scope.order.amount/100).toFixed(2)} USD · Synthetic tenant: {scope.tenant}. Not a commercial price.</p>}
 <p role="status">{message}</p>
 <button disabled={busy||!scope||state==='paid'||state==='refunded'} onClick={()=>void run('checkout')}>Start approved test checkout</button>
 {url&&<a href={url} target="_blank" rel="noopener noreferrer">Open Stripe test checkout</a>}
 <button disabled={busy||!scope} onClick={()=>void run('status')}>Check payment status</button>
 <button disabled={busy||!scope||state!=='paid'} onClick={()=>void run('delivery')}>Retrieve private test package</button>
 <button disabled={busy||!scope||state!=='paid'} onClick={()=>void run('refund')}>Refund sandbox payment</button>
 {proof&&<><h2>Private test delivery</h2><p style={{overflowWrap:'anywhere'}}>Artifact SHA-256: {proof}</p><pre style={{whiteSpace:'pre-wrap'}}>{welcome}</pre><Files files={files} released/></>}
 <p>Authorization stays in page memory. Never upload a signing key or payment credential. This tool cannot certify or publish itself.</p></section>;
}
