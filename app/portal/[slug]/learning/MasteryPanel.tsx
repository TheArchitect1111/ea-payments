'use client';
import {useEffect,useRef,useState} from 'react';

type Step = {status:'completed';completed:number;total:number;version:number} |
  {status:'active';completed:number;total:number;version:number;phase:'baseline'|'practice';
   node:{id:string;title:string;lesson?:string;sources:{label:string;reference:string}[]};
   question:{id:string;prompt:string;options:{id:string;text:string}[]}};
type View = {title:string;step:Step|null;feedback?:{correct:boolean;phase:string}};
type Command = {action:'enroll'} | {action:'answer';eventId:string;questionId:string;choiceId:string;confidence:'low'|'medium'|'high';expectedVersion:number};
export default function MasteryPanel({slug}:{slug:string}) {
 const [view,setView]=useState<View|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [choice,setChoice]=useState(''),[confidence,setConfidence]=useState<'low'|'medium'|'high'>('medium');
 const pending=useRef<Command|null>(null),locked=useRef(false);
 const endpoint='/api/portal/'+encodeURIComponent(slug)+'/mastery';
 async function load(command?:Command) {
   if(locked.current)return;
   locked.current=true;setBusy(true);setError('');
   try {
     const res=await fetch(endpoint,command?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command),cache:'no-store'}:{cache:'no-store'});
     const data=await res.json();
     if(!res.ok)throw Error(typeof data.error==='string'?data.error:'Learning is unavailable.');
     setView(data as View);setChoice('');setConfidence('medium');pending.current=null;
   } catch(e) {setError(e instanceof Error?e.message:'Unable to load your progress.');}
   finally {locked.current=false;setBusy(false);}
 }
 useEffect(()=>{void load(); // eslint-disable-next-line react-hooks/exhaustive-deps
 },[endpoint]);
 const send=(command:Command)=>{pending.current=command;void load(command)};
 const step=view?.step;
 return <section className="mb-8 rounded-2xl border border-neutral-200 bg-white p-5 text-neutral-900 shadow-sm" aria-label="EA Mastery">
   <p className="text-xs font-bold uppercase tracking-wider text-blue-700">EA Mastery · Preview</p>
   <h2 className="mt-2 text-xl font-semibold">{view?.title??'Your personal learning workspace'}</h2>
   <p className="mt-2 text-sm text-neutral-600">Short checks, practical examples and progress saved to your account.</p>
   {busy&&<p role="status" className="mt-4 text-sm">Checking your progress…</p>}
   {error&&<div role="alert" className="mt-4 rounded-lg border border-amber-300 p-3 text-sm">
      <p>{error}</p><div className="mt-3 flex flex-wrap gap-3">
        {pending.current&&<button disabled={busy} className="rounded-lg bg-blue-700 px-4 py-3 text-white" onClick={()=>void load(pending.current??undefined)}>Retry same request</button>}
        <button disabled={busy} className="rounded-lg border px-4 py-3" onClick={()=>{pending.current=null;void load()}}>Refresh saved progress</button>
      </div>
   </div>}
   {!error&&!busy&&view&&!step&&<button className="mt-4 w-full rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white sm:w-auto" onClick={()=>send({action:'enroll'})}>Start learning</button>}
   {step&&<div className="mt-5">
     <p className="text-sm font-medium">{step.completed} of {step.total} topics completed</p>
     <progress className="mt-2 h-3 w-full" value={step.completed} max={step.total} aria-label="Topics completed"/>
     {view?.feedback&&<p role="status" className="mt-3 text-sm font-semibold">{view.feedback.correct?'Correct. Keep going.':'Not quite. Review the explanation and try a different check.'}</p>}
     {step.status==='completed'?<div className="mt-5"><h3 className="text-lg font-semibold">Course completed</h3><p className="mt-2 text-sm">You completed the supplied practice checks. This is not an accredited credential.</p></div>:<>
       <h3 className="mt-5 text-lg font-semibold">{step.node.title}</h3>
       <p className="mt-1 text-sm text-neutral-600">{step.phase==='baseline'?'Knowledge check':'Apply your understanding'}</p>
       {step.node.lesson&&<p className="mt-3 rounded-xl bg-blue-50 p-4 text-sm leading-relaxed">{step.node.lesson}</p>}
       <fieldset disabled={busy||!!error} className="mt-4 space-y-3">
         <legend className="font-semibold">{step.question.prompt}</legend>
         {step.question.options.map(o=><label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm"><input type="radio" name="mastery-answer" checked={choice===o.id} onChange={()=>setChoice(o.id)}/>{o.text}</label>)}
       </fieldset>
       <label className="mt-4 block text-sm">How confident are you?
         <select value={confidence} disabled={busy||!!error} onChange={e=>setConfidence(e.target.value as typeof confidence)} className="mt-2 block w-full rounded-lg border bg-white p-3">
           <option value="low">Not sure</option><option value="medium">Somewhat confident</option><option value="high">Very confident</option>
         </select>
       </label>
       <button disabled={busy||!!error||!choice} className="mt-4 w-full rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50" onClick={()=>send({action:'answer',eventId:crypto.randomUUID(),questionId:step.question.id,choiceId:choice,confidence,expectedVersion:step.version})}>Check answer</button>
       <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Source references</summary>{step.node.sources.map(s=><p key={s.reference} className="mt-2 break-words">{s.label} · {s.reference}</p>)}</details>
     </>}
   </div>}
 </section>;
}
