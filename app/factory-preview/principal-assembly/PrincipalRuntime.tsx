'use client';
import {useState} from 'react';
type Runtime={drafts:{id:string;body:string;status:string}[];updates:{id:string;body:string;status:string}[];projection:{draftCount:number;updateCount:number;modules:string[]}};
export default function PrincipalRuntime({projectId}:{projectId:string}){
 const [state,setState]=useState<Runtime|null>(null),[body,setBody]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const execute=async(action:object)=>{
  if(busy||!projectId)return;
  setBusy(true);setNotice('');
  try{
   const res=await fetch('/api/factory-preview/principal-runtime?projectId='+encodeURIComponent(projectId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)});
   const data=await res.json();if(!res.ok)throw new Error(data.error||'Runtime unavailable');
   setState(data.result.runtime);setNotice(data.result.status);
   if(data.result.status==='saved'||data.result.status==='replay')setBody('');
  }catch(e){setNotice(e instanceof Error?e.message:'Runtime unavailable');}
  finally{setBusy(false);}
 };
 return <section className="space-y-3 rounded-xl border p-4">
  <h2 className="font-semibold">Synthetic functional rehearsal</h2>
  <p className="text-sm">Internal test records only. Existing live Bricks, external publishing and client entitlements are not activated.</p>
  <button type="button" disabled={busy||!projectId} onClick={()=>void execute({kind:'activate'})} className="rounded border px-3 py-2">Open synthetic workspace</button>
  {notice&&<p role="status">{notice}</p>}
  {state&&<>
   <h3 className="font-semibold">Dashboard</h3><p>{state.projection.draftCount} internal drafts · {state.projection.updateCount} internal updates</p>
   <label className="block">Fictional test content<textarea maxLength={500} rows={3} value={body} onChange={e=>setBody(e.target.value)} className="block w-full rounded border p-2"/></label>
   <div className="flex flex-wrap gap-2">
    <button type="button" disabled={busy||!body.trim()} onClick={()=>void execute({kind:'save-draft',id:crypto.randomUUID(),body})} className="rounded border px-3 py-2">Save Amplifi test draft</button>
    <button type="button" disabled={busy||!body.trim()} onClick={()=>void execute({kind:'save-update',id:crypto.randomUUID(),body})} className="rounded border px-3 py-2">Save Update Hub test record</button>
    <button type="button" disabled={busy} onClick={()=>void execute({kind:'maintain'})} className="rounded border px-3 py-2">Check and repair totals</button>
   </div>
   <h3 className="font-semibold">Amplifi rehearsal</h3>{state.drafts.map(r=><p key={r.id} className="rounded border p-2">{r.body}</p>)}
   <h3 className="font-semibold">Update Hub rehearsal</h3>{state.updates.map(r=><p key={r.id} className="rounded border p-2">{r.body}</p>)}
  </>}
 </section>;
}
