'use client';
import {useEffect,useState,type FormEvent} from 'react';
import type {Data} from '@measured/puck';
import PrincipalSupervision from './PrincipalSupervision';
import PrincipalRuntime from './PrincipalRuntime';
import PrincipalNativeBricks from './PrincipalNativeBricks';
import PrincipalPortalPreview,{type PortalDesign,type NativePreview} from './PrincipalPortalPreview';
import ExperiencePreview from '@/app/preview/experience/[slug]/[pageId]/ExperiencePreview';
import s from './principal.module.css';
import {fictionalReference} from './fictional-references';

type Assembly={
 status:string;
 website:{compositionSignature:string;puckData:Data;presentation?:{layout:string;tone:string;density:string}|null};
 portal:PortalDesign;
 mapping:{missing:number[];unsupportedInPreview:string[]};
 functionalVerification:boolean;visualFidelityVerified:boolean;
};
type Stage='build'|'review'|'verify';
function DesignUpload({name,title,description}:{name:string;title:string;description:string}){
 const [file,setFile]=useState<File|null>(null);
 const [preview,setPreview]=useState('');
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url);},[file]);
 return <label className={s.upload}>
  {preview?<img src={preview} alt={title+' reference'} className={s.uploadImage}/>:<span className={s.uploadEmpty}>Add design reference</span>}
  <strong>{title}</strong><small>{description}</small>
  {file&&<small role="status">{(file.size/1000000).toFixed(2)} MB · {file.size>1500000?'Too large: maximum 1.5 MB':file.size===0?'Empty file':!['image/png','image/jpeg'].includes(file.type)?'Unsupported file type':'Ready'}</small>}
  <input required type="file" name={name} accept="image/png,image/jpeg" onChange={e=>setFile(e.target.files?.[0]??null)}/>
 </label>;
}
function Studio({projectId,onChangeProject}:{projectId:string;onChangeProject:(id:string)=>void}){
 const [assembly,setAssembly]=useState<Assembly|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[executionStatus,setExecutionStatus]=useState(''),[revision,setRevision]=useState(0);
 const [stage,setStage]=useState<Stage>('build'),[tab,setTab]=useState<'website'|'portal'>('website');
 const [candidate,setCandidate]=useState(projectId);
 const [native,setNative]=useState<NativePreview|null>(null);
 const [viewport,setViewport]=useState<'desktop'|'mobile'>('desktop');
 const valid=/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(projectId);
 const endpoint='/api/factory-preview/principal-assembly?projectId='+encodeURIComponent(projectId);
 useEffect(()=>{
  if(!valid)return;const controller=new AbortController();
  fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async res=>res.ok?res.json():null).then(data=>{if(!controller.signal.aborted&&data){setNative(data.nativePreview??null);if(data.assembly)setAssembly(old=>old??data.assembly);}}).catch(()=>{});
  return()=>controller.abort();
 },[endpoint,valid,revision]);
 const load=async()=>{
  if(busy||!valid)return;
  setBusy(true);setNotice('');
  try{
   const res=await fetch(endpoint,{cache:'no-store'});
   const data=await res.json();if(!res.ok)throw new Error(data.error||'Draft unavailable');
   setAssembly(data.assembly);setNative(data.nativePreview??null);setRevision(v=>v+1);
   if(data.assembly){setStage('review');setNotice('Existing draft loaded.');}else{setNotice('No draft yet. Add your design references.');}
  }catch(e){setNotice(e instanceof Error?e.message:'Draft unavailable');}
  finally{setBusy(false);}
 };
 const sendAssembly=async(form:FormData)=>{
  setNotice('Designs received. The Factory is analyzing both references…');
  const res=await fetch(endpoint,{method:'POST',body:form,signal:AbortSignal.timeout(195000)});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data?.assembly)throw new Error(data?.error||'Assembly request failed (HTTP '+res.status+').');
  setAssembly(data.assembly);setRevision(v=>v+1);setStage('review');
  setNotice(data.replay?'Existing draft loaded.':'Draft assembled for independent review.');setExecutionStatus(data.executionStatus??'');
 };
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(busy||!valid)return;
  const form=new FormData(e.currentTarget);
  for(const [name,label] of [['website','Website design'],['portal','Portal design']]){
   const file=form.get(name);
   if(!(file instanceof File)||file.size===0){setNotice(label+': choose a PNG or JPEG.');return;}
   if(!['image/png','image/jpeg'].includes(file.type)){setNotice(label+': unsupported file type. Choose PNG or JPEG.');return;}
   if(file.size>1500000){setNotice(label+': '+(file.size/1000000).toFixed(2)+' MB exceeds the 1.5 MB limit.');return;}
  }
  if(!String(form.get('businessName')||'').trim()){setNotice('Enter a fictional business name.');return;}
  const reqs=String(form.get('businessRequirements')||'').split('\n').map(v=>v.trim()).filter(Boolean);
  if(!reqs.length||reqs.length>20||reqs.some(v=>v.length>300)){setNotice('Enter 1–20 requirements, up to 300 characters each.');return;}
  if(form.get('syntheticOnly')!=='yes'){setNotice('Confirm that the designs are fictional and authorize vision analysis.');return;}
  form.set('businessRequirements',JSON.stringify(reqs));
  setBusy(true);setNotice('Preparing assembly…');
  try{await sendAssembly(form);}
  catch(e){setNotice(e instanceof Error?e.message:'Assembly blocked');}
  finally{setBusy(false);}
 };
 const runFictionalSample=async()=>{
  if(busy||!valid)return;
  setBusy(true);setNotice('Preparing two fictional test designs…');
  try{
   const [website,portal]=await Promise.all([fictionalReference('website'),fictionalReference('portal')]);
   const form=new FormData();
   form.set('website',website);form.set('portal',portal);
   form.set('businessName','Alpha Certification Studio');
   form.set('businessRequirements',JSON.stringify(['Provide a centralized dashboard.','Create and review internal marketing drafts.','Display project updates and progress.']));
   form.set('syntheticOnly','yes');
   await sendAssembly(form);
  }catch(e){setNotice(e instanceof Error?e.message:'Fictional sample failed');}
  finally{setBusy(false);}
 };
 const resume=async()=>{
  if(busy||!valid)return;setBusy(true);setExecutionStatus('');
  try{const res=await fetch('/api/factory-preview/principal-execution?projectId='+encodeURIComponent(projectId),{method:'POST'});const data=await res.json();if(!res.ok)throw new Error(data.error||'Execution unavailable');setExecutionStatus(data.result.status);setRevision(v=>v+1);}
  catch(e){setExecutionStatus(e instanceof Error?e.message:'Execution unavailable');}finally{setBusy(false);}
 };
 return <>
  <div className={s.progress} aria-label="Workspace stages">
   {([{id:'build',name:'Design intake',desc:'Define the experience'},{id:'review',name:'Review draft',desc:'Inspect the assembly'},{id:'verify',name:'Verify',desc:'Review evidence'}] as const).map((item,i)=><button key={item.id} type="button" className={s.step} aria-current={stage===item.id?'step':undefined} disabled={busy||(item.id==='review'&&!assembly)||(!valid&&item.id!=='build')} onClick={()=>setStage(item.id)}><span className={s.stepNum}>{i+1}</span><span><strong>{item.name}</strong><small>{item.desc}</small></span></button>)}
  </div>
  <div className={s.layout} data-stage={stage}>
   <div className={s.stack}>
    <section className={s.panel}>
     <div className={s.between}><div><p className={s.eyebrow}>Your project</p><h2>{valid?'Preview workspace':'Select your project'}</h2></div><span className={s.pill}>Internal only</span></div>
     {valid&&<p className={s.muted}><code>{projectId}</code></p>}
     <details className={s.detail} open={!valid?true:undefined}><summary>Change project reference</summary>
      <form onSubmit={e=>{e.preventDefault();if(!busy)onChangeProject(candidate.trim());}}>
       <label className={s.field}>Synthetic project ID<input required value={candidate} pattern="proj-syn-[a-z0-9][a-z0-9-]{2,62}" onChange={e=>setCandidate(e.target.value)} disabled={busy}/></label>
       <button className={s.secondary} type="submit" disabled={busy}>Open project</button>
      </form>
     </details>
     <div className={s.row} style={{marginTop:14}}><button className={s.secondary} type="button" disabled={busy||!valid} onClick={load}>Load existing draft</button></div>
    </section>
    {stage!=='build'&&notice&&<div className={s.status} role="status">{notice}</div>}
    <section className={s.panel} hidden={stage!=='build'}>
     <p className={s.eyebrow}>01 · Design intake</p><h2>What are we building?</h2>
     <p className={s.muted}>Give the Factory two visual references and the outcomes your fictional business needs.</p>
     <form onSubmit={submit} noValidate>
      <label className={s.field}>Fictional business name<input required name="businessName" maxLength={120} placeholder="e.g. Alpha Certification Studio" disabled={busy}/></label>
      <div className={s.uploads}>
       <DesignUpload name="website" title="Website design" description="Public-facing experience"/>
       <DesignUpload name="portal" title="Portal design" description="Private workspace experience"/>
      </div>
      <p className={s.muted}>PNG or JPEG · 1.5 MB each · Fictional content only</p>
      <label className={s.field}>Business requirements<textarea required name="businessRequirements" rows={5} placeholder={'One requirement per line\nExample: Review internal draft messages'} disabled={busy}/></label>
      <label className={s.consent}><input required type="checkbox" name="syntheticOnly" value="yes" disabled={busy}/><span>These are fictional test designs. I authorize sending them to the configured vision provider for analysis.</span></label>
      <button className={s.primary+' '+s.full} disabled={busy||!valid} type="submit">{busy?'Processing…':'Assemble draft'}</button>
      {notice&&<p className={s.status} role="status" aria-live="polite" style={{marginTop:12}}>{notice}</p>}
     </form>
     <div className={s.detail}>
      <h3>Quick certification test</h3>
      <p className={s.muted}>Use two built-in fictional designs instead of uploading files. Clicking below authorizes sending only those generated sample images to the configured vision provider. No selected client images are sent.</p>
      <button type="button" className={s.secondary+' '+s.full} disabled={busy||!valid} onClick={()=>void runFictionalSample()}>{busy?'Processing…':'Run fictional assembly test'}</button>
      {notice&&<p className={s.status} role="status" style={{marginTop:12}}>{notice}</p>}
     </div>
    </section>
    {stage==='review'&&assembly&&<section className={s.panel}>
     <p className={s.eyebrow}>02 · Review</p><h2>Explore your draft</h2><p className={s.muted}>Inspect the draft before functional, visual and security acceptance.</p>
     {assembly.mapping.missing.length>0&&<p className={s.hold}>Unmapped requirements: {assembly.mapping.missing.map(i=>i+1).join(', ')}</p>}
     {assembly.mapping.unsupportedInPreview.length>0&&<p className={s.hold}>Integration required: {assembly.mapping.unsupportedInPreview.join(', ')}</p>}
     <div className={s.row}><button className={tab==='website'?s.primary:s.secondary} type="button" aria-pressed={tab==='website'} onClick={()=>setTab('website')}>Website</button><button className={tab==='portal'?s.primary:s.secondary} type="button" aria-pressed={tab==='portal'} onClick={()=>setTab('portal')}>Portal layout</button></div>
     <div className={s.previewToolbar}><span>{tab==='website'?(assembly.website.presentation?'Reference-directed website':'Original website draft'):(assembly.portal.presentation?'Reference-directed portal':'Enhanced legacy portal preview')}</span><div className={s.row}><button type="button" aria-pressed={viewport==='desktop'} onClick={()=>setViewport('desktop')}>Desktop</button><button type="button" aria-pressed={viewport==='mobile'} onClick={()=>setViewport('mobile')}>Mobile</button></div></div>
     <div className={s.previewStage} data-viewport={viewport}>
      {tab==='website'?<div className={s.websiteFrame} data-layout={assembly.website.presentation?.layout??'centered'} data-tone={assembly.website.presentation?.tone??'light'} data-density={assembly.website.presentation?.density??'comfortable'}><ExperiencePreview title="Principal draft" data={assembly.website.puckData} footerLabel="Internal draft"/></div>:<PrincipalPortalPreview portal={assembly.portal} native={native} onVerify={()=>setStage('verify')}/>}
     </div>
     <p className={s.muted} style={{marginTop:12}}>{assembly.website.presentation&&assembly.portal.presentation?'Layout attributes derived from submitted references.':'This saved draft predates detailed reference extraction. Presentation is improved, but the original references must be re-analyzed in a new approved project to verify fidelity.'} Independent visual acceptance is still required.</p>
     <button className={s.primary+' '+s.full} type="button" style={{marginTop:16}} onClick={()=>setStage('verify')}>Continue to verification</button>
    </section>}
    {stage==='verify'&&<>
     <section className={s.panel}><p className={s.eyebrow}>03 · Verification</p><h2>Execution and acceptance</h2><p className={s.muted}>Continue persisted internal work. This does not publish a site or activate live Bricks.</p>
      <button className={s.secondary} type="button" disabled={busy||!valid} onClick={resume}>Resume work orders</button>
      {executionStatus&&<p className={s.status} role="status" style={{marginTop:12}}>{executionStatus.replaceAll('-',' ')}</p>}
     </section>
     <PrincipalNativeBricks projectId={projectId} onVerified={()=>setRevision(v=>v+1)}/>
     <PrincipalRuntime projectId={projectId}/>
    </>}
   </div>
   <aside className={s.stack} aria-label="Project assurance"><PrincipalSupervision projectId={projectId} refreshKey={String(revision)}/></aside>
  </div>
 </>;
}
export default function PrincipalAssemblyPage({initialProjectId=''}:{initialProjectId?:string}){
 const [projectId,setProjectId]=useState(initialProjectId);
 return <main className={s.workspace}><div className={s.shell}>
  <div className={s.masthead}><div className={s.wordmark}><span className={s.mark} aria-hidden="true">EA</span> Efficiency Architects</div><a className={s.back} href="/admin/ea-factory/launches">Back to Factory launches</a></div>
  <header className={s.hero}><div><p className={s.eyebrow}>EA Factory · Principal</p><h1>From vision to workspace.</h1><p>One guided experience to assemble, review and verify a synthetic website and portal.</p></div><span className={s.pill}>Protected Preview</span></header>
  <Studio key={projectId} projectId={projectId} onChangeProject={setProjectId}/>
 </div></main>;
}
