'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {customerGoals,recommendSituation,inquiryHref,solutionStories,type GoalId,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {goalExperiences,goalHref} from '@/lib/ea-storefront/goal-experiences';
type Selection={goal:GoalId|null;offering:InquiryOffering|null};
export default function SolutionFinder(){
 const [selection,setSelection]=useState<Selection|null>(null),[text,setText]=useState('');
 const result=useRef<HTMLHeadingElement>(null),input=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!selection)return;result.current?.focus({preventScroll:true});result.current?.closest('#ea-recommendation')?.scrollIntoView({block:'start',behavior:'instant'});},[selection]);
 const submit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();setSelection(recommendSituation(text));};
 const reset=()=>{setSelection(null);setText('');input.current?.focus();};
 const path=selection?.goal?goalExperiences[selection.goal]:null;
 const story=selection?.offering?solutionStories[selection.offering]:null;
 return <section className="ea-find" id="find-my-solution" aria-labelledby="ea-find-title"><div className="ea-journey-wrap"><p className="ea-eyebrow">Your goals come first</p><h2 id="ea-find-title">What would you love to accomplish?</h2><p className="ea-intro">Choose your goal. We'll show you relevant examples, possibilities and where to begin.</p>
 <div className="ea-goals" aria-label="Choose a goal">{customerGoals.map(g=><a className="ea-goal ea-goal-link" key={g.id} href={goalHref(g.id)}><img src={'/ea-outcomes/'+g.image+'.jpg'} alt="" width={300} height={190} loading="lazy"/><span><strong>{g.title}</strong><small>{g.description}</small><small className="ea-goal-status">Explore your path</small></span><span className="ea-goal-arrow" aria-hidden="true">›</span></a>)}</div>
 <form onSubmit={submit} className="ea-situation"><label htmlFor="ea-situation">Prefer to tell us what you need?</label><div className="ea-search-row"><input ref={input} id="ea-situation" value={text} onChange={e=>{setText(e.target.value);setSelection(null);}} maxLength={180} placeholder="I need more customers…" autoComplete="off" aria-describedby="ea-finder-privacy"/><button className="ea-primary" type="submit" disabled={!text.trim()}>Find my solution</button></div><p className="ea-muted" id="ea-finder-privacy">Optional. Your words stay on this page; leave out personal details.</p></form>
 {selection&&<div className="ea-recommendation ea-result-visual" id="ea-recommendation" aria-live="polite" aria-atomic="true">
 <div className="ea-result-copy"><p className="ea-eyebrow">{path?.label||'Let’s find your direction'}</p>{story&&selection.offering?<><h3 ref={result} tabIndex={-1}>{story.title}</h3><p>{story.why}</p><p className="ea-muted">{story.scope}</p><div className="ea-actions"><a className="ea-primary" href={'#'+selection.offering+'-demo'}>See how it works</a><a className="ea-text-link" href={inquiryHref(selection.goal,selection.offering)}>{story.next}</a></div>{selection.goal&&<a className="ea-text-link" href={goalHref(selection.goal)}>Explore your full solution path</a>}</>:path&&selection.goal?<><h3 ref={result} tabIndex={-1}>{path.headline}</h3><p>{path.intro}</p><p className="ea-muted">{path.availability}</p><a className="ea-primary" href={goalHref(selection.goal)}>{path.cta}</a></>:<><h3 ref={result} tabIndex={-1}>Find the right place to begin.</h3><p>Explore the five paths above or tell us what matters to you. No need to choose a technology first.</p><a className="ea-primary" href="#offerings">Explore solutions</a></>}
 <button className="ea-plain ea-reset" type="button" onClick={reset}>Change my goal</button></div>
 <figure><img src={'/ea-outcomes/'+(story?.image||path?.image||'business-launch-kit')+'.jpg'} alt={path?.alt||'Illustrative business possibilities'} width={640} height={400}/><figcaption>Illustrative example</figcaption></figure></div>}
 </div></section>;
}
