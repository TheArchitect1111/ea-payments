import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {clientWorkspaceForSession,workspaceFailure} from '@/lib/ea-client-workspace-session';
async function submitReview(slug:string,projectId:string){
 'use server';
 const path='/factory-preview/delivery/'+slug+'/'+projectId;
 let ok=false;
 try{const result=await clientWorkspaceForSession(slug,projectId,true);ok=result?.receipt?.state==='submitted'}catch(error){workspaceFailure(error)}
 if(ok){revalidatePath(path);redirect(path)}
 redirect(path+'?workspace=unavailable');
}
export default async function ClientWorkspace({slug,projectId,failed}:{slug:string;projectId:string;failed?:boolean}){
 let result:null|{receipt:null|{title:string;state:string}}=null;
 let failure=Boolean(failed);
 try{result=await clientWorkspaceForSession(slug,projectId,false)}catch(error){workspaceFailure(error);failure=true}
 return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Protected fictional workspace</p><h2 className="mt-2 text-xl font-semibold">Update Hub</h2><p className="mt-2 text-sm">Submit a fictional review request. Your receipt remains saved when you return. No actual client message is sent.</p>{result?.receipt?<div role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-emerald-900"><strong>{result.receipt.title}</strong><p>Saved · {result.receipt.state}</p></div>:result?<form action={submitReview.bind(null,slug,projectId)}><button type="submit" className="mt-4 rounded-xl bg-slate-900 px-5 py-3 text-white">Submit fictional review request</button></form>:<p role="alert" className="mt-3 text-red-700">Workspace authorization or storage unavailable.</p>}{failure&&result&&!result.receipt&&<p role="alert" className="mt-3 text-red-700">Request not saved. No release action was taken.</p>}</section>
}
