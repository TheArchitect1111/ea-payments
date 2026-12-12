'use client';
import {useState} from 'react';
const categories=[
 ['missing-instructions','I cannot find instructions'],
 ['task-failed','A task did not work'],
 ['access','Account or access issue'],
 ['security-privacy','Security or privacy concern'],
 ['commercial-contract','Billing or contract question']
] as const;
export default function WelcomeKitSupport({slug,version,tasks}:{slug:string;version:string;tasks:string[]}){
 const [category,setCategory]=useState<string>('missing-instructions'),[task,setTask]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(){
  setBusy(true);setMessage('');
  try{const response=await fetch('/portal/'+encodeURIComponent(slug)+'/learning/welcome-kit/support',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,category,...(task!==''?{taskIndex:Number(task)}:{})})});
   const data=await response.json();if(!response.ok||data.state!=='accepted')throw Error(data.error||'Unable to confirm request.');
   setMessage('Request saved in the existing Update Hub. '+(data.reference?'Reference: '+data.reference+'. ':'')+'Do not submit it again.');
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to confirm request. Use the approved support channel.')}finally{setBusy(false);}
 }
 return <section className="ep-module-card space-y-3">
 <h2 className="ep-section-title">Still need help?</h2>
 <p>Choose an issue and the related task. EA can receive your request without you repeating the guide version or supplying private information.</p>
 <form className="space-y-3" onSubmit={e=>{e.preventDefault();void submit();}}>
 <label className="block">Issue<select className="block w-full rounded border p-3" value={category} onChange={e=>{setCategory(e.target.value);setMessage('')}}>{categories.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label className="block">Task<select className="block w-full rounded border p-3" value={task} onChange={e=>{setTask(e.target.value);setMessage('')}}><option value="">General guide assistance</option>{tasks.map((title,index)=><option key={index} value={index}>{title}</option>)}</select></label>
 <button className="rounded border px-4 py-2" type="submit" disabled={busy}>Request support</button>
 </form>
 {message&&<p role="status">{message}</p>}
 </section>;
}
