'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Data } from '@measured/puck';
import PrincipalSupervision from './PrincipalSupervision';
import PrincipalRuntime from './PrincipalRuntime';
import ExperiencePreview from '@/app/preview/experience/[slug]/[pageId]/ExperiencePreview';

type Assembly = {
  status: string;
  website: { compositionSignature: string; puckData: Data };
  portal: { headline: string; description: string; primaryColor: string; accentColor: string; bricks: {id:string;name:string;availability:string;requiredRole:string;href:string}[] };
  mapping: { missing: number[]; unsupportedInPreview: string[] };
  functionalVerification: boolean;
  visualFidelityVerified: boolean;
};
export default function PrincipalAssemblyPage() {
  const [projectId,setProjectId]=useState('');
  const [assembly,setAssembly]=useState<Assembly|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [executionStatus,setExecutionStatus]=useState('');
  const [supervisionRevision,setSupervisionRevision]=useState(0);
  const [tab,setTab]=useState<'website'|'portal'>('website');
  useEffect(()=>{setProjectId(new URLSearchParams(window.location.search).get('projectId')??'');},[]);
  const endpoint=()=>'/api/factory-preview/principal-assembly?projectId='+encodeURIComponent(projectId);
  const load=async()=>{
    if(busy)return;
    setBusy(true);setNotice('');setAssembly(null);
    try{
      const res=await fetch(endpoint(),{cache:'no-store'});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Draft unavailable');
      setAssembly(data.assembly);setSupervisionRevision(v=>v+1);
    }catch(e){setNotice(e instanceof Error?e.message:'Draft unavailable');}
    finally{setBusy(false);}
  };
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(busy)return;
    const form=new FormData(e.currentTarget);
    const reqs=String(form.get('businessRequirements')||'').split('\n').map(s=>s.trim()).filter(Boolean);
    form.set('businessRequirements',JSON.stringify(reqs));
    setBusy(true);setNotice('');setAssembly(null);
    try{
      const res=await fetch(endpoint(),{method:'POST',body:form});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Assembly blocked');
      setAssembly(data.assembly);setSupervisionRevision(v=>v+1);setNotice(data.replay?'Existing draft loaded.':'Draft assembled for review.');setExecutionStatus(data.executionStatus??'');
    }catch(e){setNotice(e instanceof Error?e.message:'Assembly blocked');}
    finally{setBusy(false);}
  };
  const resume=async()=>{
    if(busy||!projectId)return;
    setBusy(true);setExecutionStatus('');
    try{
      const res=await fetch('/api/factory-preview/principal-execution?projectId='+encodeURIComponent(projectId),{method:'POST'});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Execution unavailable');
      setExecutionStatus(data.result.status);setSupervisionRevision(v=>v+1);
    }catch(e){setExecutionStatus(e instanceof Error?e.message:'Execution unavailable');}
    finally{setBusy(false);}
  };
  return <main className="mx-auto max-w-5xl space-y-6 p-5">
    <header><h1 className="text-2xl font-semibold">EA Factory Principal</h1><p className="mt-2 text-sm">Synthetic Preview only. Assemble internal drafts; no publication, entitlements or client delivery.</p></header>
    <form onSubmit={submit} className="space-y-4 rounded-xl border p-4">
      <label className="block">Synthetic project ID<input required className="mt-1 block w-full rounded border p-2" value={projectId} onChange={e=>{setProjectId(e.target.value);setAssembly(null);setNotice('');}} pattern="proj-syn-[a-z0-9][a-z0-9-]{2,62}"/></label>
      <button type="button" disabled={busy||!projectId} onClick={load} className="rounded border px-4 py-2">Load existing draft</button>
      <label className="block">Fictional business name<input required name="businessName" maxLength={120} className="mt-1 block w-full rounded border p-2"/></label>
      <label className="block">Website design<input required type="file" name="website" accept="image/png,image/jpeg" className="mt-1 block w-full"/></label>
      <label className="block">Portal design<input required type="file" name="portal" accept="image/png,image/jpeg" className="mt-1 block w-full"/></label>
      <p className="text-xs">PNG or JPEG, up to 1.5 MB each. No real client information.</p>
      <label className="block">Business requirements (one per line)<textarea required name="businessRequirements" rows={5} className="mt-1 block w-full rounded border p-2"/></label>
      <label className="flex items-start gap-2"><input required type="checkbox" name="syntheticOnly" value="yes"/><span>These are fictional test designs and I authorize sending them to the configured vision provider for analysis.</span></label>
      <button disabled={busy} type="submit" className="w-full rounded bg-slate-900 px-4 py-3 text-white disabled:opacity-50">{busy?'Processing…':'Assemble draft'}</button>
    </form>
    {notice&&<p role="status">{notice}</p>}
    <section className="rounded-xl border p-4 space-y-2">
      <h2 className="font-semibold">Internal work orders</h2>
      <p className="text-sm">Resume durable structural checks and synthetic Chassis configuration. No live entitlements or publication.</p>
      <button type="button" disabled={busy||!projectId} onClick={resume} className="rounded border px-4 py-2">Resume work orders</button>
      {executionStatus&&<p role="status" className="text-sm">{executionStatus}</p>}
    </section>
    <PrincipalSupervision projectId={projectId} refreshKey={String(supervisionRevision)} />
    <PrincipalRuntime key={projectId} projectId={projectId} />
    {assembly&&<section className="space-y-4">
      <h2 className="text-xl font-semibold">Internal assembly review</h2>
      <p>Visual fidelity and functional verification are outstanding. This is not a certified or published solution.</p>
      {assembly.mapping.missing.length>0&&<p>Unmapped requirements: {assembly.mapping.missing.map(i=>i+1).join(', ')}</p>}
      {assembly.mapping.unsupportedInPreview.length>0&&<p>Additional integration required: {assembly.mapping.unsupportedInPreview.join(', ')}</p>}
      <div className="flex gap-2"><button type="button" aria-pressed={tab==='website'} onClick={()=>setTab('website')} className="rounded border px-4 py-2">Website</button><button type="button" aria-pressed={tab==='portal'} onClick={()=>setTab('portal')} className="rounded border px-4 py-2">Portal layout</button></div>
      {tab==='website'?<div className="rounded-xl border overflow-hidden"><ExperiencePreview title="Principal draft" data={assembly.website.puckData} footerLabel="Internal draft"/></div>:
      <div className="rounded-xl border overflow-hidden">
        <header className="p-5 text-white" style={{backgroundColor:assembly.portal.primaryColor}}><h3 className="text-xl font-semibold">{assembly.portal.headline}</h3><p>{assembly.portal.description}</p></header>
        <div className="grid gap-3 p-4 sm:grid-cols-2">{assembly.portal.bricks.map(brick=><article key={brick.id} className="rounded border p-3" style={{borderTopColor:assembly.portal.accentColor,borderTopWidth:3}}><h4 className="font-semibold">{brick.name}</h4><p className="text-sm">{brick.availability}</p><p className="text-xs">Required role: {brick.requiredRole}</p></article>)}</div>
      </div>}
    </section>}
  </main>;
}
