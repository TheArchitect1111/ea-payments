'use client';
import {useState} from 'react';
import s from './principal.module.css';
type Evidence={status:string;revision:number;checks:Record<string,boolean>;pending:string[];dashboard:{draftCount:number;updateCount:number;captureCount:number;routedCount:number}};
const labels:Record<string,string>={certifiedAdmission:'Certified module admission',amplifiGeneration:'Amplifi source-based draft generation',amplifiReview:'Amplifi review-ready workflow',updateHubWorkflow:'Update Hub internal response workflow',durablePortReadback:'Record read-back',replay:'Duplicate prevention',crossTenantDenied:'Tenant access denial',staffOnlyDenied:'Staff-only record protection',dashboardContent:'Dashboard content and access',simplifiCapture:'Simplifi capture and route to Magnifi review',simplifiReplay:'Simplifi duplicate prevention'};
export default function PrincipalNativeBricks({projectId,onVerified}:{projectId:string;onVerified:()=>void}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[result,setResult]=useState<Evidence|null>(null);
 async function run(){
  if(busy||!projectId)return;
  setBusy(true);setNotice('Verifying existing Brick workflow engines…');
  try{
   const res=await fetch('/api/factory-preview/principal-native-bricks?projectId='+encodeURIComponent(projectId),{method:'POST',cache:'no-store'});
   const data=await res.json();if(!res.ok)throw Error(data.error||'Verification unavailable');
   setResult(data);setNotice('Native workflow checks saved. Independent acceptance remains.');onVerified();
  }catch(e){setNotice(e instanceof Error?e.message:'Verification unavailable');}
  finally{setBusy(false);}
 }
 return <section className={s.panel}>
  <p className={s.eyebrow}>Existing EA capabilities</p><h2>Native Brick verification</h2>
  <p className={s.muted}>Exercise the existing Dashboard, Amplifi, Update Hub and (when admitted) Simplifi workflow code, with isolated fictional records. No live publishing or client activation.</p>
  <button className={s.primary+' '+s.full} disabled={busy||!projectId} onClick={()=>void run()} type="button">{busy?'Verifying…':'Verify existing Brick workflows'}</button>
  {notice&&<p role="status" className={s.status} style={{marginTop:12}}>{notice}</p>}
  {result&&<><div className={s.metricGrid}>{Object.entries({Drafts:result.dashboard.draftCount,Updates:result.dashboard.updateCount,Captures:result.dashboard.captureCount,'Routed for review':result.dashboard.routedCount}).map(([label,count])=><div className={s.metric} key={label}><strong>{count}</strong><span>{label}</span></div>)}</div><ul className={s.checks}>{Object.entries(result.checks).map(([k,v])=><li key={k}><span className={s.dot} data-pass={v}/>{v?'Pass':'Hold'} · {labels[k]??k}</li>)}</ul><p className={s.hold}>Remaining: {result.pending.join(', ')||'Client portal, Magnifi analysis, and independent acceptance'}</p><p className={s.muted}>Sandbox revision {result.revision}. This does not certify the complete client portal.</p></>}
 </section>;
}
