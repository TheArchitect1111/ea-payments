'use client';
import {useState} from 'react';
import {usePreviewBrand} from './BrandPreview';
import {contrastInk} from '@/lib/ea-storefront/preview-brand';
import ExperienceIcon from './ExperienceIcon';
const steps=['Request','Portal','Review','Update','Complete'];
const states=['Ready to request','Received','Assigned','Approved','Update ready','Complete'];
const messages=['Send a sample request to see both views change.','Request EA-104 received.','Task EA-104 assigned to staff.','Staff approved the sample response.','Customer can see the approved update.','Request complete in both views.'];
export default function ConnectedSystemDemo({compact=false}:{compact?:boolean}){
 const [stage,setStage]=useState(0),{brand}=usePreviewBrand();
 const name=brand.organizationName.trim()||'Juniper Services';
 const next=()=>setStage(v=>Math.min(5,v+1));
 const action=['Send sample request','Route to staff','Approve response','Publish sample update','Complete request'];
 return <div className={'ea-connected-demo'+(compact?' ea-connected-compact':'')} data-stack-component="EA-portal-preview" aria-label="Connected customer and admin portal simulation">
 <div className="ea-connected-top"><div><p className="ea-eyebrow">Custom systems & automation</p><h2>Less chasing. More living.</h2><p>Watch one request move from your customer to your team.</p></div><span className="ea-demo-label">Interactive sample</span></div>
 <ol className="ea-flow-track">{steps.map((s,i)=><li key={s} data-done={stage>i} data-current={stage===i}><span>{stage>i?'✓':String(i+1).padStart(2,'0')}</span><strong>{s}</strong></li>)}</ol>
 <div className="ea-flow-panels"><article className="ea-flow-window"><div className="ea-flow-window-head" style={{background:brand.primaryColor,color:contrastInk(brand.primaryColor)}}>{brand.logoPng?<img src={brand.logoPng} alt="Your selected logo" width={32} height={32}/>:<ExperienceIcon name="contact"/>}<div><strong>{name}</strong><small>Customer portal</small></div></div><div className="ea-flow-window-body"><small>My requests</small><h3>Website update</h3><p>Request EA-104</p><div className="ea-flow-status" data-complete={stage===5}>{stage===0?'Not submitted':stage<4?'In progress':stage===4?'Update available':'Complete'}</div><p className="ea-flow-note">{stage<4?'Your team will review your request.':'Your requested update has been reviewed.'}</p></div></article>
 <article className="ea-flow-window"><div className="ea-flow-window-head"><ExperienceIcon name="globe"/><div><strong>{name}</strong><small>Admin workspace</small></div></div><div className="ea-flow-window-body"><small>Work queue</small><h3>{stage===0?'No new requests':'Website update'}</h3><p>{stage===0?'Awaiting sample intake':'EA-104 · Customer request'}</p><div className="ea-flow-status" data-complete={stage===5}>{states[stage]}</div><p className="ea-flow-note">{stage===0?'New requests appear here.':stage<3?'Next step: '+(stage===1?'assign staff':'review request'):stage===3?'Next step: publish approved update':stage===4?'Next step: close task':'No outstanding action.'}</p></div></article></div>
 <div className="ea-flow-action"><p role="status">{messages[stage]}</p><button className="ea-primary" type="button" onClick={stage===5?()=>setStage(0):next}>{stage===5?'Run again':action[stage]}</button></div>
 <small className="ea-flow-disclaimer">Local simulation using fictional data. No real messages, provider actions or customer records.</small></div>;
}
