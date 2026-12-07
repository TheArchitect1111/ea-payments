'use client';
import {useState} from 'react';
import s from './principal.module.css';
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
 return <section className={s.panel}>
  <p className={s.eyebrow}>Functional rehearsal</p>
  <h2>Test the workspace</h2>
  <p className={s.muted}>Internal test records only. Existing live Bricks, external publishing and client entitlements are not activated.</p>
  <button type="button" disabled={busy||!projectId} onClick={()=>void execute({kind:'activate'})} className={s.secondary}>Open synthetic workspace</button>
  {notice&&<p className={s.status} role="status">{notice.replaceAll('-',' ')}</p>}
  {state&&<>
   <h3>Dashboard</h3><div className={s.metricGrid}><div className={s.metric}><strong>{state.projection.draftCount}</strong><span>Internal drafts</span></div><div className={s.metric}><strong>{state.projection.updateCount}</strong><span>Internal updates</span></div></div>
   <label className={s.field}>Fictional test content<textarea maxLength={500} rows={3} value={body} onChange={e=>setBody(e.target.value)} disabled={busy}/></label>
   <div className={s.row}>
    <button type="button" disabled={busy||!body.trim()} onClick={()=>void execute({kind:'save-draft',id:crypto.randomUUID(),body})} className={s.secondary}>Save Amplifi test draft</button>
    <button type="button" disabled={busy||!body.trim()} onClick={()=>void execute({kind:'save-update',id:crypto.randomUUID(),body})} className={s.secondary}>Save Update Hub test record</button>
    <button type="button" disabled={busy} onClick={()=>void execute({kind:'maintain'})} className={s.secondary}>Check and repair totals</button>
   </div>
   <h3 >Amplifi rehearsal</h3>{state.drafts.map(r=><p key={r.id} className={s.listItem}>{r.body}</p>)}
   <h3 >Update Hub rehearsal</h3>{state.updates.map(r=><p key={r.id} className={s.listItem}>{r.body}</p>)}
  </>}
 </section>;
}
