'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {customerGoals,recommendGoal,recommendSituation,inquiryHref,solutionStories,type GoalId,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
type Selection={goal:GoalId|null;offering:InquiryOffering|null};
export default function SolutionFinder(){
 const [selection,setSelection]=useState<Selection|null>(null);
 const [text,setText]=useState('');
 const [source,setSource]=useState<'goal'|'text'>('goal');
 const result=useRef<HTMLHeadingElement>(null);
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  if(!selection)return;
  result.current?.focus({preventScroll:true});
  result.current?.closest('#ea-recommendation')?.scrollIntoView({block:'start',behavior:'instant'});
 },[selection]);
 const choose=(id:GoalId)=>{setSource('goal');setText('');setSelection(recommendGoal(id));};
 const submit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setSource('text');setSelection(recommendSituation(text));};
 const reset=()=>{setSelection(null);setText('');input.current?.focus();};
 const goal=selection&&customerGoals.find(g=>g.id===selection.goal);
 const story=selection?.offering?solutionStories[selection.offering]:null;
 return <section className="ea-find" id="find-my-solution" aria-labelledby="ea-find-title">
  <div className="ea-journey-wrap"><p className="ea-eyebrow">Your goals come first</p><h2 id="ea-find-title">What matters to you right now?</h2><p className="ea-intro">Choose a goal or tell us what you have in mind. No sign-up needed.</p>
  <form onSubmit={submit} className="ea-situation"><label htmlFor="ea-situation">What would you like to accomplish?</label><div className="ea-search-row"><input ref={input} id="ea-situation" value={text} onChange={e=>{setText(e.target.value);setSelection(null);}} maxLength={180} placeholder="I need more customers…" autoComplete="off" aria-describedby="ea-finder-privacy"/><button className="ea-primary" type="submit" disabled={!text.trim()}>Find my solution</button></div><p className="ea-muted" id="ea-finder-privacy">Optional. Your words stay on this page; leave out personal details.</p></form>
  <div className="ea-goals" aria-label="Choose a goal">{customerGoals.map(g=><button className="ea-goal" key={g.id} type="button" aria-pressed={source==='goal'&&selection?.goal===g.id} onClick={()=>choose(g.id)}><img src={'/ea-outcomes/'+g.image+'.jpg'} alt="" width={300} height={190} loading="lazy"/><span><strong>{g.title}</strong><small>{g.description}</small><small className="ea-goal-status">{g.startingPoint?'Explore a starting point':'Discuss your goal'}</small></span><span className="ea-goal-arrow" aria-hidden="true">›</span></button>)}</div>
  {selection&&<div className="ea-recommendation" id="ea-recommendation" aria-live="polite" aria-atomic="true">
    <p className="ea-eyebrow">{goal?goal.title:'Let’s find your direction'}</p>
    {story&&selection.offering?<><h3 ref={result} tabIndex={-1}>{story.title}</h3><p>{story.why}</p><p className="ea-muted">{story.scope}</p><div className="ea-actions"><a className="ea-primary" href={'#'+selection.offering+'-demo'}>See how it works</a><a className="ea-text-link" href={inquiryHref(selection.goal,selection.offering)}>{story.next}</a></div></>:<><h3 ref={result} tabIndex={-1}>Let’s start with a conversation.</h3><p>{goal?'We don’t have a service available to recommend for this goal yet. Tell us what matters, and we can discuss what is possible.':'We couldn’t confidently match that to a current service. Choose a goal above, browse current services, or tell us more.'}</p><div className="ea-actions"><a className="ea-primary" href={inquiryHref(selection.goal,undefined)}>Tell us what you need</a><a className="ea-text-link" href="#offerings">Browse current services</a></div></>}
    <button className="ea-plain ea-reset" type="button" onClick={reset}>Change my goal</button>
  </div>}
  </div>
 </section>;
}
