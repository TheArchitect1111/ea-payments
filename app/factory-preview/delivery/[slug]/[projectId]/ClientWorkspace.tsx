'use client';
import {useState,useEffect} from 'react';
type Receipt={title:string;state:string};
export default function ClientWorkspace({projectId}:{projectId:string}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const endpoint='/api/factory-preview/client-workspace?projectId='+encodeURIComponent(projectId);
 useEffect(()=>{const c=new AbortController();fetch(endpoint,{cache:'no-store',signal:c.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error('Workspace unavailable');if(!c.signal.aborted){setReceipt(d.receipt);setLoaded(true)}}).catch(()=>{if(!c.signal.aborted)setError('Workspace unavailable.')});return()=>c.abort()},[endpoint]);
 async function submit(){if(busy)return;setBusy(true);setError('');try{const r=await fetch(endpoint,{method:'POST',cache:'no-store'});const d=await r.json();if(!r.ok)throw Error('Request could not be saved');setReceipt(d.receipt)}catch(e){setError(e instanceof Error?e.message:'Request failed')}finally{setBusy(false)}}
 return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Protected fictional workspace</p><h2 className="mt-2 text-xl font-semibold">Update Hub</h2><p className="mt-2 text-sm">Submit a fictional review request and verify that it remains saved when you return. No actual client message is sent.</p>{receipt?<div role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-emerald-900"><strong>{receipt.title}</strong><p>Saved · {receipt.state}</p></div>:<button type="button" disabled={!loaded||busy} onClick={()=>void submit()} className="mt-4 rounded-xl bg-slate-900 px-5 py-3 text-white disabled:opacity-50">{busy?'Saving…':'Submit fictional review request'}</button>}{error&&<p role="alert" className="mt-3 text-red-700">{error}</p>}</section>
}
