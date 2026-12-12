'use client';
import {useState} from 'react';
import WelcomeKitReview from './WelcomeKitReview';
import ExperiencePreview from '@/app/preview/experience/[slug]/[pageId]/ExperiencePreview';
export default function LivePrincipalClient(){
 const [org,setOrg]=useState(''),[project,setProject]=useState(''),[review,setReview]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[checked,setChecked]=useState(false);
 async function call(action:string,data?:FormData|object){
  setBusy(true);setError('');try{
   const url='/api/admin/factory/principal-live?'+new URLSearchParams({organizationId:org,projectId:project,action});
   const r=await fetch(url,data?{method:'POST',headers:data instanceof FormData?{}:{'Content-Type':'application/json'},body:data instanceof FormData?data:JSON.stringify(data)}:{cache:'no-store'});
   const v=await r.json();if(!r.ok)throw Error(v.error||'Operation unavailable');
   setReview(v.review);setChecked(false);
  }catch(e){setError(e instanceof Error?e.message:'Operation unavailable')}finally{setBusy(false)}
 }
 return <main className="mx-auto max-w-6xl space-y-6 p-6">
  <h1 className="text-3xl font-semibold">EA Factory · Live Principal</h1><p>Manufacture for an already onboarded, authorized client. A separate tenant administrator must review the exact design and module plan before release.</p>
  <div className="grid gap-3 sm:grid-cols-2"><label>Organization record ID<input className="block w-full rounded border p-2" value={org} onChange={e=>{setOrg(e.target.value);setReview(null)}}/></label><label>Factory project ID<input className="block w-full rounded border p-2" value={project} onChange={e=>{setProject(e.target.value);setReview(null)}}/></label></div>
  <button disabled={busy||!org||!project} className="rounded border px-4 py-2" onClick={()=>call('load')}>Load reviewed solution</button>
  {!review&&<form className="space-y-4 rounded border p-4" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);f.set('requirements',JSON.stringify(String(f.get('requirements')).split('\n').map(s=>s.trim()).filter(Boolean)));call('assemble',f)}}>
    <label className="block">Website reference<input required name="website" type="file" accept="image/png,image/jpeg"/></label>
    <label className="block">Portal reference<input required name="portal" type="file" accept="image/png,image/jpeg"/></label>
    <label className="block">Approved business requirements, one per line<textarea required name="requirements" className="block w-full rounded border p-2" rows={5}/></label>
    <label className="block"><input required name="authorizedDesigns" type="checkbox" value="yes"/> I have authority to send these references and requirements to the configured vision provider. No sensitive client data.</label>
    <button disabled={busy||!org||!project} className="rounded bg-slate-900 px-4 py-2 text-white">Assemble live review package</button>
  </form>}
  {error&&<p role="alert" className="rounded border border-red-300 p-3 text-red-700">{error}</p>}
  {review&&<section className="space-y-4"><h2 className="text-xl font-semibold">{review.record.status}</h2><p className="break-all text-xs">Review digest: {review.record.digest}</p><p>Experience Director: {review.director.approvalStatus}</p>{review.director.requiredImprovements.map((v:string)=><p key={v}>{v}</p>)}<div className="overflow-hidden rounded border"><ExperiencePreview data={review.website} title={review.record.payload.solution.website.brand} footerLabel="Review before release"/></div>
   <h2 className="text-xl font-semibold">{review.record.payload.solution.portal.headline}</h2><p>{review.record.payload.solution.portal.description}</p><p>Certified module plan: {review.record.payload.admitted.join(', ')}</p>
   {review.record.status==='prepared'&&<><label className="block"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> I independently reviewed the website, portal copy, module plan and client scope shown above.</label><button disabled={busy||!checked||review.director.approvalStatus!=='Approved'} className="rounded border px-4 py-2" onClick={()=>call('approve',{digest:review.record.digest,reviewed:true})}>Approve exact solution</button></>}
   {['approved','publishing'].includes(review.record.status)&&<button disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-white" onClick={()=>call('release',{digest:review.record.digest})}>Release approved solution</button>}
   {review.record.status==='published'&&<><a href={review.record.siteUrl}>Open published site</a><WelcomeKitReview key={org+':'+project} organizationId={org} projectId={project}/></>}
  </section>}
 </main>
}
