'use client';
import {useEffect,useState} from 'react';
import s from './principal.module.css';
type Report={
 revision:number;
 quality:{verdict:string;structuralPass:boolean;checks:Record<string,boolean>;integrationPending:string[];visualFidelity:string;functionalAcceptance:string;securityAcceptance:string;releaseAuthorized:boolean;experienceQuality?:{status:string;criteria:string[]}};
 operations:{auditComplete:boolean;moduleCheckpoints:{id:string;recorded:boolean}[];backupRestore:string;scheduler:string;monitor?:{current:boolean;status:string;checkedAt:string|null;checksRun:number;repairs:number;nativeVerified:boolean;auditComplete:boolean}|null;signals:{code:string;severity:string;owner:string;next:string}[]};
 executive:{decision:string;assignments:{to:string;reason:string;next:string}[]};
};
const labels:Record<string,string>={assemblyPresent:'Draft assembled',draftScope:'Project and tenant match',releaseBoundary:'Release safeguards intact',distinctDesignDigests:'Two distinct design references',websiteStructure:'Website structure',chassisInventory:'Chassis inventory',requirementCoverage:'Requirements covered',workOrderDependencies:'Work order dependencies'};
const tasks:Record<string,string>={'assembly-missing':'Add your design references','module-checkpoints-missing':'Verify the module workflows','draft-rejected':'Review the draft findings','integration-pending':'Verify additional integrations','audit-gap':'Investigate audit continuity','project-inactive':'Project is paused'};
export default function PrincipalSupervision({projectId,refreshKey}:{projectId:string;refreshKey:string}){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[loading,setLoading]=useState(false);
 useEffect(()=>{
  if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(projectId)){setReport(null);setError('');setLoading(false);return;}
  const controller=new AbortController();setLoading(true);setReport(null);setError('');
  fetch('/api/factory-preview/principal-supervision?projectId='+encodeURIComponent(projectId),{cache:'no-store',signal:controller.signal})
   .then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error||'Supervision unavailable');return data.report as Report;})
   .then(data=>{if(!controller.signal.aborted)setReport(data);})
   .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Supervision unavailable');})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[projectId,refreshKey,refresh]);
 const passed=report?Object.values(report.quality.checks).filter(Boolean).length:0;
 return <>
  <section className={s.panel}>
   <div className={s.between}><p className={s.eyebrow}>Live project evidence</p><button type="button" className={s.secondary} disabled={loading||!projectId} onClick={()=>setRefresh(v=>v+1)}>Recheck</button></div>
   <h2>Principal supervision</h2>
   {loading&&<p className={s.muted} role="status">Checking project…</p>}
   {error&&<p className={s.hold} role="status">{error}</p>}
   {!report&&!error&&!loading&&<p className={s.muted}>Select a project to view its evidence.</p>}
   {report&&<>
    <div className={s.metricGrid}>
     <div className={s.metric}><strong>{passed}/{Object.keys(report.quality.checks).length}</strong><span>Structural checks</span></div>
     <div className={s.metric}><strong className={report.operations.auditComplete?s.green:undefined}>{report.operations.auditComplete?'Intact':'Hold'}</strong><span>Audit continuity</span></div>
    </div>
    <p className={s.hold}>{report.quality.checks.assemblyPresent?(report.quality.structuralPass?'Structural review passed. Independent acceptance remains.':'Draft requires attention.'):'Ready for design intake. No draft assembled yet.'}</p>
    <p className={s.muted}>Project revision {report.revision}</p>
    <details className={s.detail}><summary>Structural quality checks</summary><ul className={s.checks}>{Object.entries(report.quality.checks).map(([key,pass])=><li key={key}><span className={s.dot} data-pass={pass} aria-hidden="true"/><span>{pass?'Pass':'Pending'} · {labels[key]??key}</span></li>)}</ul></details>
    <details className={s.detail}><summary>Operational evidence</summary><ul className={s.checks}>{report.operations.moduleCheckpoints.map(m=><li key={m.id}><span className={s.dot} data-pass={m.recorded} aria-hidden="true"/>{m.id}: {m.recorded?'checkpoint recorded':'not verified'}</li>)}</ul>{report.operations.monitor?<><p className={s.muted}>Principal monitor: {report.operations.monitor.current?report.operations.monitor.status:'stale or different revision'} · {report.operations.monitor.checksRun} checks · {report.operations.monitor.repairs} derived-cache repairs.</p><p className={s.muted}>Native workflow receipt: {report.operations.monitor.nativeVerified?'verified for this revision':'not current or not verified'}.</p><p className={s.muted}>Last check: {report.operations.monitor.checkedAt??'unknown'}.</p></>:<p className={s.muted}>No scoped monitor receipt available.</p>}<p className={s.muted}>Full backup restoration and independent client acceptance remain separate gates.</p></details>
   </>}
  </section>
  <section className={s.panel}>
   <p className={s.eyebrow}>Acceptance gates</p><h2>Release readiness</h2>
   <p className={s.hold}>Release on hold. Preview is not a live client delivery.</p>
   <ul className={s.checks}>
    <li><span className={s.dot} aria-hidden="true"/>Premium experience · independent review required</li>
    <li><span className={s.dot} aria-hidden="true"/>Visual fidelity · not verified</li>
    <li><span className={s.dot} aria-hidden="true"/>Functional acceptance · not verified</li>
    <li><span className={s.dot} aria-hidden="true"/>Security acceptance · not verified</li>
   </ul>
   <details className={s.detail}><summary>Experience quality standard</summary><ul className={s.checks}>{(report?.quality.experienceQuality?.criteria??['Responsive layout','Accessible interaction','Clear visual hierarchy','Guided workflow','Reference fidelity','Complete task states']).map(criterion=><li key={criterion}>{criterion}</li>)}</ul><p className={s.muted}>A styled interface or structural pass cannot satisfy this gate by itself.</p></details>
   {report&&report.executive.assignments.length>0&&<details className={s.detail}><summary>Next actions ({report.executive.assignments.length})</summary>{report.executive.assignments.map(a=><div className={s.listItem} key={a.reason}><strong>{tasks[a.reason]??a.reason}</strong><p className={s.muted}>{a.next}</p></div>)}</details>}
  </section>
 </>;
}
