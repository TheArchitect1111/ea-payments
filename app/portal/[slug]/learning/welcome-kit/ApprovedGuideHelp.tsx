'use client';
import {useState} from 'react';
import Link from 'next/link';
import {searchApprovedGuide,approvedGuideHelp} from '@/lib/client-delivery/approved-guide-help.mjs';
type Task={title:string;route:string;steps:string[];expected:string};
export default function ApprovedGuideHelp({guide,support,release,supportHref}:{guide:Task[];support:string;release:string;supportHref?:string}){
 const [query,setQuery]=useState(''),[question,setQuestion]=useState(''),[answer,setAnswer]=useState<ReturnType<typeof approvedGuideHelp>|null>(null),[step,setStep]=useState(0);
 const matches=query.trim()?searchApprovedGuide(guide,query).map(r=>r.task):guide;
 return <>
 <section className="ep-module-card space-y-3">
 <h2 className="ep-section-title">Ask Eva about this guide</h2>
 <p>Answers use only your approved instructions. Do not enter passwords, account numbers or private client information.</p>
 <form onSubmit={e=>{e.preventDefault();setAnswer(approvedGuideHelp(guide,question));setStep(0);}}>
 <label className="block" htmlFor="guide-question">What are you trying to do?</label>
 <input id="guide-question" className="block w-full rounded border p-3" value={question} maxLength={500} onChange={e=>{setQuestion(e.target.value);setAnswer(null);}}/>
 <button className="rounded border px-4 py-2" disabled={!question.trim()} type="submit">Find instructions</button>
 </form>
 {answer?.status==='guided'&&answer.task?<div role="status" className="space-y-2">
 <h3>{answer.task.title}</h3><p>Step {step+1} of {answer.task.steps.length}</p><p>{answer.task.steps[step]}</p>
 <Link href={answer.task.route}>Open task</Link>
 {step+1<answer.task.steps.length?<button className="block rounded border px-4 py-2" onClick={()=>setStep(s=>s+1)}>Next step</button>:<p>Expected result: {answer.task.expected}</p>}
 <p className="text-xs break-all">Source: approved guide, release {release}</p>
 </div>:answer?<div role="status"><p>{answer.reason}</p><p>{support}</p>{supportHref&&<Link href={supportHref}>Open support request</Link>}</div>:null}
 </section>
 <h2 className="ep-section-title">Search the user guide</h2>
 <label htmlFor="guide-search">Find a task</label>
 <input id="guide-search" className="block w-full rounded border p-3" value={query} maxLength={200} onChange={e=>setQuery(e.target.value)} placeholder="Search tasks or instructions"/>
 <p role="status">{matches.length} matching tasks</p>
 <div className="ep-module-list">{matches.map((task,i)=><details className="ep-module-card" key={task.title+':'+i}>
 <summary className="ep-module-card-title">{task.title}</summary>
 <Link href={task.route}>Open task</Link>
 <ol className="list-decimal pl-6">{task.steps.map((s,j)=><li key={j}>{s}</li>)}</ol><p>Expected result: {task.expected}</p>
 </details>)}</div>
 </>;
}
