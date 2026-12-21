'use client';
import {useState,type FormEvent} from 'react';
import {customerGoals,recommendGoal,recommendSituation,inquiryHref,solutionStories,type GoalId,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
type Selection={goal:GoalId|null;offering:InquiryOffering|null};
export default function SolutionFinder(){
 const [selection,setSelection]=useState<Selection|null>(null);
 const [text,setText]=useState('');
 const [source,setSource]=useState<'goal'|'text'>('goal');
 const choose=(id:GoalId)=>{setSource('goal');setSelection(recommendGoal(id));};
 const submit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setSource('text');setSelection(recommendSituation(text));};
 const goal=selection&&customerGoals.find(g=>g.id===selection.goal);
 const story=selection?.offering?solutionStories[selection.offering]:null;
 return <section className="ea-find" id="find-my-solution" aria-labelledby="ea-find-title">
  <div className="ea-journey-wrap"><p className="ea-eyebrow">Your goals come first</p><h2 id="ea-find-title">What matters to you right now?</h2><p className="ea-intro">Start wherever you are. There is no account, quiz or commitment required.</p>
  <form onSubmit={submit} className="ea-situation"><label htmlFor="ea-situation">Tell us what you would like to accomplish <span className="ea-muted">(optional)</span></label><div className="ea-search-row"><input id="ea-situation" value={text} onChange={e=>setText(e.target.value)} maxLength={180} placeholder="I need more customers…" autoComplete="off"/><button className="ea-primary" type="submit" disabled={!text.trim()}>Find a starting point</button></div><p className="ea-muted">Keep personal details out of this field. Your words stay on this page.</p></form>
  <div className="ea-goals" aria-label="Choose a goal">{customerGoals.map(g=><button className="ea-goal" key={g.id} type="button" aria-pressed={source==='goal'&&selection?.goal===g.id} onClick={()=>choose(g.id)}><img src={'/ea-outcomes/'+g.image+'.jpg'} alt="" width={300} height={190} loading="lazy"/><span><strong>{g.title}</strong><small>{g.description}</small><small className="ea-goal-status">{g.startingPoint?'Explore a starting point':'Talk through your goals'}</small></span></button>)}</div>
  {selection&&<div className="ea-recommendation" aria-live="polite" aria-atomic="true">
    <p className="ea-eyebrow">{goal?goal.title:'Let’s find your direction'}</p>
    {story&&selection.offering?<><h3>{story.title}</h3><p>{story.why}</p><p className="ea-muted">{story.scope}</p><div className="ea-actions"><a className="ea-primary" href={inquiryHref(selection.goal,selection.offering)}>{story.next}</a><a className="ea-text-link" href={'#'+selection.offering+'-demo'}>Try the demonstration</a></div></>:<><h3>Let’s start with a conversation.</h3><p>{goal?'We don’t have a verified offering to recommend for this goal yet. Tell us what matters, and we can discuss what is possible.':'We couldn’t confidently match that to an available service. Choose a goal above, browse current services, or tell us more.'}</p><a className="ea-primary" href={inquiryHref(selection.goal,undefined)}>Tell us what you need</a></>}
    <button className="ea-plain" type="button" onClick={()=>{setSelection(null);setText('');}}>Start again</button>
  </div>}
  </div>
 </section>;
}
