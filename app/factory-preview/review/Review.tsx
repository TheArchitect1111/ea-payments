'use client';
import {useState} from 'react';
type Delivery={artifact:string;sha256:string;status:string};
export default function Review(){
 const [tenant,setTenant]=useState('Alpha');
 const [project,setProject]=useState('proj-syn-1796423140129-7xoero');
 const [delivery,setDelivery]=useState<Delivery|null>(null);
 const [scope,setScope]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const path=()=>'/api/admin/factory/synthetic-projects/'+encodeURIComponent(project)+'/delivery';
 async function createProject(){
 setBusy(true);setDelivery(null);setScope('');setMessage('');
 try{
 const selected=await fetch('/api/factory-preview/tenant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:'recEaFactoryPreviewBeta'})});
 if(!selected.ok)throw Error('Beta administrator authorization required.');
 const result=await fetch('/api/admin/factory/synthetic-projects',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:project})});
 const data=await result.json();
 if(!result.ok)throw Error(data.error||'Project creation denied');
 if(data.project?.projectId!==project||data.project?.portalSlug!=='ea-factory-preview-beta')throw Error('Unexpected project scope');
 setMessage('Beta project created: '+project);
 }catch(e){setMessage(e instanceof Error?e.message:'Project creation failed');}finally{setBusy(false);}
 }
 async function load(){
 setBusy(true);setDelivery(null);setMessage('');
 try{
 const response=await fetch('/api/factory-preview/tenant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:'recEaFactoryPreview'+tenant})});
 if(!response.ok)throw Error('Tenant selection denied. Sign in with an authorized Preview administrator.');
 const result=await fetch(path(),{cache:'no-store',credentials:'same-origin'});
 const data=await result.json();
 if(!result.ok)throw Error(data.error||'Review unavailable');
 if(data.tenant!=='org_preview_ea-factory-'+tenant.toLowerCase())throw Error('Tenant mismatch');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.delivery.artifact)))).map(x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==data.delivery.sha256)throw Error('Artifact integrity check failed');
 setScope(data.tenant);setDelivery(data.delivery);
 }catch(e){setMessage(e instanceof Error?e.message:'Review failed');}finally{setBusy(false);}
 }
 async function act(action:'approve'|'publish'){
 if(!delivery)return;
 setBusy(true);setMessage('');
 try{
 const selected=await fetch('/api/factory-preview/tenant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({organizationId:'recEaFactoryPreview'+tenant})});
 if(!selected.ok)throw Error('Tenant selection denied');
 if(scope!=='org_preview_ea-factory-'+tenant.toLowerCase())throw Error('Tenant mismatch');
 const result=await fetch(path(),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,sha256:delivery.sha256})});
 const data=await result.json();
 if(!result.ok)throw Error(data.error||'Action denied');
 setDelivery(data.delivery);
 }catch(e){setMessage(e instanceof Error?e.message:'Action failed');}finally{setBusy(false);}
 }
 return <main className="mx-auto max-w-2xl space-y-4 p-6"><h1 className="text-2xl font-bold">Preview Delivery Approval</h1>
 <a className="underline" href="/factory-preview/sign-in?mode=admin">Administrator sign-in</a>
 <label className="block">Tenant <select disabled={busy} value={tenant} onChange={e=>{setTenant(e.target.value);setProject(e.target.value==='Beta'?'proj-syn-beta-cert-20261206':'proj-syn-1796423140129-7xoero');setDelivery(null);setScope('');setMessage('');}}><option>Alpha</option><option>Beta</option></select></label>
 <label className="block">Project ID <input className="w-full border p-2" disabled={busy} value={project} onChange={e=>{setProject(e.target.value);setDelivery(null);setScope('');}}/></label>
 <button className="rounded bg-slate-800 px-4 py-2 text-white" disabled={busy} onClick={load}>Review prepared delivery</button>
 {tenant==='Beta'&&<button className="rounded border px-4 py-2" disabled={busy} onClick={createProject}>Create Beta certification project</button>}
 {message&&<p role="alert">{message}</p>}
 {delivery&&<section className="space-y-3 border p-4"><p>Tenant: {scope}</p><p>Status: {delivery.status}</p><h2 className="text-xl font-bold">{JSON.parse(delivery.artifact).title}</h2>{(JSON.parse(delivery.artifact).documents as {key:string;title:string;body:string}[]).map(doc=><article key={doc.key} className="space-y-2 border-t pt-3"><h3 className="font-semibold">{doc.title}</h3><p className="whitespace-pre-wrap">{doc.body}</p></article>)}<p className="break-all text-sm">Verified SHA-256: {delivery.sha256}</p>
 {delivery.status==='awaiting-approval'&&<button className="rounded bg-slate-800 px-4 py-2 text-white" disabled={busy} onClick={()=>act('approve')}>Approve this exact artifact</button>}
 {delivery.status==='approved'&&<button className="rounded bg-slate-800 px-4 py-2 text-white" disabled={busy} onClick={()=>act('publish')}>Publish approved delivery</button>}</section>}</main>;
}
