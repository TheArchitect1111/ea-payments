'use client';
import {useEffect,useState} from 'react';
type Report={
  revision:number;
  quality:{verdict:string;structuralPass:boolean;checks:Record<string,boolean>;integrationPending:string[];visualFidelity:string;functionalAcceptance:string;securityAcceptance:string;releaseAuthorized:boolean};
  operations:{auditComplete:boolean;moduleCheckpoints:{id:string;recorded:boolean}[];backupRestore:string;scheduler:string;signals:{code:string;severity:string;owner:string;next:string}[]};
  executive:{decision:string;assignments:{to:string;reason:string;next:string}[]};
};
export default function PrincipalSupervision({projectId,refreshKey}:{projectId:string;refreshKey:string}){
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(projectId)){setReport(null);setError('');setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setReport(null);setError('');
    fetch('/api/factory-preview/principal-supervision?projectId='+encodeURIComponent(projectId),{cache:'no-store',signal:controller.signal})
      .then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error||'Supervision unavailable');return data.report as Report;})
      .then(data=>{if(!controller.signal.aborted)setReport(data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Supervision unavailable');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[projectId,refreshKey,refresh]);
  return <section className="space-y-3 rounded-xl border p-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Principal supervision</h2><button type="button" disabled={loading||!projectId} onClick={()=>setRefresh(v=>v+1)} className="rounded border px-3 py-2">Recheck</button></div>
    <p className="text-sm">Read-only inspection. Release remains on hold until independent acceptance.</p>
    {loading&&<p role="status">Checking current project…</p>}
    {error&&<p role="status">{error}</p>}
    {report&&<>
      <p className="text-xs">Project revision {report.revision}</p>
      <h3 className="font-semibold">Quality Principal: {report.quality.verdict}</h3>
      <ul className="space-y-1 text-sm">{Object.entries(report.quality.checks).map(([k,v])=><li key={k}>{v?'Pass':'Hold'}: {k}</li>)}</ul>
      <p className="text-sm">Visual, functional and security acceptance: not verified.</p>
      <h3 className="font-semibold">Operations Principal</h3>
      <p className="text-sm">Audit continuity: {report.operations.auditComplete?'complete':'not verified'}. Backup restore and scheduler: not verified.</p>
      <ul className="space-y-1 text-sm">{report.operations.moduleCheckpoints.map(m=><li key={m.id}>{m.id}: {m.recorded?'checkpoint recorded':'checkpoint missing'}</li>)}</ul>
      <h3 className="font-semibold">Executive Principal: hold release</h3>
      {report.executive.assignments.map(a=><article key={a.reason} className="rounded border p-3 text-sm"><strong>{a.to}: {a.reason}</strong><p>{a.next}</p></article>)}
    </>}
  </section>;
}
