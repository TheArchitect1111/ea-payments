'use client';
import {useState} from 'react';
export default function WelcomeKitReceipt({slug,version,acknowledged,previewEndpoint}:{previewEndpoint?:string;slug:string;version:string;acknowledged:boolean}){
 const [confirmed,setConfirmed]=useState(acknowledged),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function acknowledge(){
  setBusy(true);setError('');
  try{const response=await fetch(previewEndpoint??'/portal/'+encodeURIComponent(slug)+'/learning/welcome-kit/acknowledge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version})});
   const data=await response.json();if(!response.ok||data.acknowledged!==true)throw Error('Receipt not saved');setConfirmed(true);
  }catch{setError('Receipt not saved. Reload your guide and try again.')}finally{setBusy(false)}
 }
 return <section className="ep-module-card"><h2 className="ep-section-title">Confirm receipt</h2>
  <p>This confirms you received this version of the guide, not that you completed training.</p>
  {confirmed?<p role="status">Receipt confirmed.</p>:<button disabled={busy} className="rounded border px-4 py-2" onClick={acknowledge}>I received this guide</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
