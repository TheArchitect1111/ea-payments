'use client';
import {useState} from 'react';
type Task={title:string;route:string;steps:string[];expected:string};
type Item={artifactId:string;role:string;contentHash:string;state:string;mayApprove:boolean;notification?:string;receipt?:string;guide:{welcome:{solution:string;outcome:string;firstTask:string;support:string};guide:Task[];completion:{limitations:string[]}}};
export default function WelcomeKitReview({organizationId,projectId}:{organizationId:string;projectId:string}){
 const [items,setItems]=useState<Item[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[checked,setChecked]=useState('');
 const endpoint='/api/admin/factory/welcome-kit';
 async function refresh(){
  const r=await fetch(endpoint+'?'+new URLSearchParams({organizationId,projectId}),{cache:'no-store'});
  const v=await r.json();if(!r.ok)throw Error(v.error||'Review unavailable');setItems(v.items);setLoaded(true);setChecked('');
 }
 async function load(){setBusy(true);setError('');setItems([]);setLoaded(false);try{await refresh()}catch(e){setError(e instanceof Error?e.message:'Review unavailable')}finally{setBusy(false)}}
 async function submit(item:Item,action:'prepare'|'approve'){
  setBusy(true);setError('');
  try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId,projectId,role:item.role,artifactId:item.artifactId,contentHash:item.contentHash,action,...(action==='approve'?{reviewed:checked===item.contentHash}:{})})});
   const v=await r.json();if(!r.ok)throw Error(v.error||'Review blocked');await refresh();
  }catch(e){setError(e instanceof Error?e.message:'Review unavailable')}finally{setBusy(false)}
 }
 return <section className="space-y-4 rounded border p-4">
  <h2 className="text-xl font-semibold">Client Welcome Kit</h2>
  <p>Review the actual release-bound guide before making it available to the client.</p>
  <button disabled={busy} className="rounded border px-4 py-2" onClick={load}>Load welcome kits</button>
  {error&&<p role="alert">{error}</p>}
  {loaded&&!items.length&&<p>No evidence-backed welcome kit is ready for this release. Do not publish guessed instructions.</p>}
  {items.map(item=><article key={item.contentHash} className="space-y-3 rounded border p-4">
   <h3 className="font-semibold">{item.guide.welcome.solution} · {item.role}</h3>
   <p>Status: {item.state}</p>{item.state==='published'&&<><p>Welcome notification: {item.notification??'Not verified'}</p><p>Client receipt: {item.receipt??'Not verified'}</p></>}<p className="break-all text-xs">Content hash: {item.contentHash}</p>
   <p>{item.guide.welcome.outcome}</p><p>First task: {item.guide.welcome.firstTask}</p><p>Support: {item.guide.welcome.support}</p>
   {item.guide.guide.map((task,i)=><details key={i} open><summary>{task.title}</summary><p className="break-all">{task.route}</p><ol className="list-decimal pl-5">{task.steps.map((step,j)=><li key={j}>{step}</li>)}</ol><p>Expected: {task.expected}</p></details>)}
   {item.guide.completion.limitations.map((s,i)=><p key={i}>Limitation: {s}</p>)}
   {item.state==='unprepared'&&<button disabled={busy} className="rounded border px-4 py-2" onClick={()=>submit(item,'prepare')}>Prepare exact guide for review</button>}
   {item.mayApprove&&<><label className="block"><input type="checkbox" checked={checked===item.contentHash} onChange={e=>setChecked(e.target.checked?item.contentHash:'')}/> I independently checked the full guide, current release, role permissions, routes, privacy and limitations.</label><button disabled={busy||checked!==item.contentHash} className="rounded bg-slate-900 px-4 py-2 text-white" onClick={()=>submit(item,'approve')}>Approve and publish this guide</button></>}
   {item.state==='prepared'&&!item.mayApprove&&<p>Awaiting a different authorized reviewer.</p>}
  </article>)}
 </section>
}
