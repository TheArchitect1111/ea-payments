'use client';
import {useState} from 'react';
import {roleScenes,possibleOutcomes,pulseMockup} from '@/lib/landing-experience';
import {usePreviewBrand} from './BrandPreview';
import {contrastInk} from '@/lib/ea-storefront/preview-brand';
import ExperienceIcon from './ExperienceIcon';
const scenarios=roleScenes.filter(x=>['business','school','coach','pastor','creator'].includes(x.id));
export default function StackPortalProof({automation=false}:{automation?:boolean}){
 const [index,setIndex]=useState(0),[step,setStep]=useState(0);
 const {brand}=usePreviewBrand(),scene=scenarios[index];
 const steps=[['Receive a request','A customer finds the information and submits a request.'],['Organize the work','A connected system can put the request in the right work queue.'],['Review and respond','The owner sees what needs attention and approves the next step.']];
 const choose=(i:number)=>{setIndex(i);setStep(0);};
 return <div className="ea-operation-proof" data-stack-component="landing-experience">
 <div className="ea-operation-heading" style={{background:brand.primaryColor,color:contrastInk(brand.primaryColor)}}>{brand.logoPng&&<img src={brand.logoPng} width={48} height={48} alt="Your selected logo"/>}<strong>{brand.organizationName||scene.role.replace('The ','')+' experience'}</strong></div>
 <div className="ea-operation-tabs" aria-label="Choose an organization">{scenarios.map((s,i)=><button className="ep-btn ep-btn-secondary" key={s.id} type="button" aria-pressed={index===i} onClick={()=>choose(i)}>{s.role.replace('The ','')}</button>)}</div>
 <div className="ea-operation-grid"><div><p className="ea-eyebrow">{automation?'From repeated work to a clear next step':'One place to stay informed'}</p><h4>{scene.headline}</h4><p>{scene.narrative}</p>{automation&&<><div className="ea-operation-steps">{steps.map(([title,body],i)=><article key={title} data-current={step===i}><strong>{i+1}. {title}</strong>{step===i&&<p>{body}</p>}</article>)}</div><button className="ea-primary" type="button" onClick={()=>setStep(s=>s===3?0:s+1)}>{step===3?'Run the sample again':step===2?'Complete sample workflow':'Continue sample workflow'}</button><p role="status">{step===3?'Sample complete. No external actions were performed.':'Illustrative workflow step '+(step+1)+' of 3'}</p></>}</div><figure><img src={scene.mockup!} alt={scene.mockupAlt!} width={640} height={700}/><figcaption>Existing EA portal design sample. Not a live customer workspace.</figcaption></figure></div>
 {automation&&<div className="ea-operation-outcome"><img src={possibleOutcomes[0].image} alt={possibleOutcomes[0].alt} width={480} height={300}/><div><h4>Make room for life outside work.</h4><p>Less time chasing information is the goal. Actual time savings depend on the workflow, integrations and approvals you need.</p></div></div>}
 <p className="ea-muted">{automation?'This walkthrough illustrates a possible connected workflow; it does not run production automation.':'Explore the existing EA portal mockups. Real access, integrations and delivery scope must be agreed before deployment.'}</p></div>;
}
