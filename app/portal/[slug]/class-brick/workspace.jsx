'use client';
import {useEffect,useState} from 'react';
const names={student:'Student learning',instructor:'Instructor studio',admin:'Organization learning'};
export default function ClassWorkspace({slug}){
 const [data,setData]=useState(null),[status,setStatus]=useState('Loading your learning workspace…'),[busy,setBusy]=useState(false),[detail,setDetail]=useState(null);
 const [title,setTitle]=useState(''),[lessonCount,setLessonCount]=useState('1');
 const url='/api/portal/'+encodeURIComponent(slug)+'/class-brick';
 async function load(){try{const res=await fetch(url,{cache:'no-store'});const body=await res.json();if(!res.ok){setData(null);setStatus(body.error||'Workspace unavailable');return}setData(body);setStatus('')}catch{setData(null);setStatus('Workspace unavailable')}}
 useEffect(()=>{void load()},[slug]);
 async function action(input){setBusy(true);setDetail(null);setStatus('');try{const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const body=await res.json();if(!res.ok){setStatus(body.error||'Request could not be completed');return}await load();if(input.action==='welcome-kit'||input.action==='certificate')setDetail(body.result);else setStatus('Saved.');}catch{setStatus('Request could not be completed')}finally{setBusy(false)}}
 return <main className="mx-auto max-w-5xl px-5 py-8 text-slate-900">
 <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">EA Class Brick · Protected preview</p>
 <h1 className="mt-3 text-3xl font-semibold">{data?names[data.role]:'Academy workspace'}</h1>
 <p className="mt-2 text-sm text-slate-600">Develop skills, track progress and prepare for the next step.</p>
 <p role="status" className="my-4 text-sm">{status}</p>
 {data&&data.role!=='student'&&<form className="mb-6 rounded-xl border bg-white p-4" onSubmit={e=>{e.preventDefault();const n=Number(lessonCount);if(!Number.isInteger(n)||n<1||n>50||!title.trim())return;void action({action:'save-course',course:{id:crypto.randomUUID(),title,lessonIds:Array.from({length:n},(_,i)=>'lesson-'+(i+1))}})}}>
 <h2 className="font-semibold">Create a course draft</h2>
 <label className="mt-3 block text-sm">Course title<input required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} className="mt-1 block w-full rounded-lg border p-2"/></label>
 <label className="mt-3 block text-sm">Number of lessons<input type="number" min="1" max="50" required value={lessonCount} onChange={e=>setLessonCount(e.target.value)} className="mt-1 block w-full rounded-lg border p-2"/></label>
 <button disabled={busy} className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-white">Save draft</button></form>}
 {data&&data.courses.length===0&&<p className="rounded-xl border p-5">No courses are available in this workspace yet.</p>}
 <section aria-label="Courses" className="grid gap-4 sm:grid-cols-2">{data?.courses.map(c=><article key={c.id} className="rounded-xl border bg-white p-5">
 <h2 className="text-xl font-semibold">{c.title}</h2><p className="mt-1 text-sm text-slate-500">{c.lessonCount} lessons · {c.published?'Published':'Draft'}</p>
 {data.role==='student'?<><p className="my-3 text-sm">Enrollment: {c.enrollment}</p>{c.enrollment==='not-enrolled'&&<button disabled={busy} onClick={()=>action({action:'request-enrollment',courseId:c.id})} className="rounded-lg bg-slate-900 px-4 py-2 text-white">Request enrollment</button>}
 {c.enrollment==='active'&&<><ul className="my-3 space-y-2">{c.lessons.map((l,i)=><li key={l.id} className="flex items-center justify-between gap-2 text-sm"><span>Lesson {i+1}</span><span>{l.completed?'Complete':'Awaiting learning content'}</span></li>)}</ul><button disabled={busy} onClick={()=>action({action:'welcome-kit',courseId:c.id})} className="mr-2 rounded-lg border px-3 py-2">Welcome kit</button><button disabled={busy} onClick={()=>action({action:'certificate',courseId:c.id})} className="rounded-lg border px-3 py-2">Check certificate</button></>}</>:<><dl className="my-4 grid grid-cols-2 gap-2 text-sm">{Object.entries(c.counts).map(([k,v])=><div key={k}><dt className="capitalize text-slate-500">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>)}</dl>{!c.published&&<button disabled={busy} onClick={()=>action({action:'publish-course',courseId:c.id})} className="rounded-lg border px-4 py-2">Publish in preview</button>}</>}
 </article>)}</section>
 {detail&&<section className="mt-6 rounded-xl border bg-white p-5"><h2 className="font-semibold">{detail.kind==='certificate-of-completion'?'Certificate record':'Welcome kit'}</h2><p className="mt-2">{detail.title||detail.courseTitle}</p>{detail.overview&&<p className="mt-2">{detail.overview}</p>}{detail.objectives&&<ul className="mt-2 list-disc pl-5">{detail.objectives.map((x,i)=><li key={i}>{x}</li>)}</ul>}{detail.schedule&&<p className="mt-2">Schedule: {detail.schedule}</p>}{detail.issuedAt&&<p>Issued: {detail.issuedAt}</p>}<p className="mt-2 text-sm text-slate-500">Preview record only. No email or PDF has been issued.</p></section>}
 </main>
}
