'use client';
import {useState,useRef} from 'react';
import catalog from '@/config/ea-storefront-catalog.json';
import {rankProducts} from '@/lib/ea-storefront/product-priority';
import StackPortalProof from './StackPortalProof';
import {samplesFor,websiteSampleHref,type Sample} from '@/lib/ea-storefront/experience-samples';
import {customerGoals,inquiryHref,sampleDestination,type GoalId} from '@/lib/ea-storefront/customer-journey';
import {goalExperiences} from '@/lib/ea-storefront/goal-experiences';
import {inquiryOfferingAllowed} from '@/lib/ea-storefront/inquiry-scope';
import {sampleHref} from '@/lib/ea-storefront/demo-scenarios';
import {brandName,contrastInk} from '@/lib/ea-storefront/preview-brand';
import {BrandEditor,usePreviewBrand} from './BrandPreview';
import BrandedQr from './BrandedQr';
import StackDigitalCard,{CardThumbnail} from './StackDigitalCard';
import ExperienceIcon from './ExperienceIcon';
// Use the existing EA product proof routes and Connect Brick. The remaining
// catalog references are design directions, not replacement product renderers.
const readyProofs=['websites','qr','digital-card'];
const walkthroughs=['portals','automation'];
const goalCopy:Record<GoalId,{title:string;intro:string}> = {
 start:{title:'Launch with a look that feels like you.',intro:'Choose what you need to get your business off the ground. See the website and QR experiences you can try today.'},
 attract:{title:'Make your next customer connection count.',intro:'Help people discover you, remember you and reach you. Choose a solution below to see what it looks like and how it works.'},
 simplify:{title:'Make the everyday easier.',intro:'See how a portal can organize information and how a connected workflow can move a request forward.'},
 career:{title:'Show people what you bring to the table.',intro:'Choose the professional materials you need for your next opportunity.'},
 celebrate:{title:'Make the moment your own.',intro:'Choose the designs that fit your celebration, memories or personal goals.'}
};
export function SampleCanvas({sample,qrPng,sampleCodes,sampleUrls}:{sample:Sample;qrPng:string;sampleCodes:Record<string,string>;sampleUrls:Record<string,string>}){
 const {brand}=usePreviewBrand();
 const name=brandName(brand,sample.brand),primary=brand.organizationName||brand.logoPng||brand.primaryColor!=='#24486a'?brand.primaryColor:sample.accent;
 const secondary=brand.secondaryColor,img=brand.photoPng||'/ea-outcomes/'+sample.image+'.jpg';
 const mark=brand.logoPng?<img className="ea-sample-logo" src={brand.logoPng} alt="Your selected logo" width={56} height={56}/>:<span className="ea-sample-mark" style={{background:secondary,color:contrastInk(secondary)}}>{name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span>;
 if(sample.mode==='card')return <div className="ea-sample-canvas ea-stack-card-canvas" data-sample-mode="card"><StackDigitalCard sample={sample} qrPng={qrPng} sampleCodes={sampleCodes} sampleUrls={sampleUrls}/></div>;
 if(sample.mode!=='website'&&sample.mode!=='qr')return null;
 return <div className="ea-sample-canvas ea-stack-proof" data-sample-mode={sample.mode} style={{'--sample-primary':primary,'--sample-secondary':secondary,'--sample-ink':contrastInk(primary),'--sample-secondary-ink':contrastInk(secondary),fontFamily:brand.typography||'system-ui'} as React.CSSProperties}>
 <div className="ea-sample-top">{mark}<strong>{name}</strong><span>Fictional sample</span></div>
 {sample.mode==='qr'?<div className="ea-qr-showcase"><div className="ea-qr-poster" style={{background:primary,color:contrastInk(primary)}}><img className="ea-qr-context" src={img} alt="Illustrative use case" width={640} height={400}/><h3>{sample.headline}</h3><BrandedQr destination={sampleUrls[sample.id]||sampleDestination} plain={sampleCodes[sample.id]||qrPng} name={name} accent={primary}/><small>Scan to explore {sampleUrls[sample.id]?'the sample destination':'EA’s homepage'}</small></div><div><h3>{sample.subline}</h3><p>{brand.missionStatement||'Put your logo inside the code and give customers a simple way to reach the right information.'}</p><a className="ea-primary" href={sampleHref(sample.id)} target="_blank" rel="noopener">Open the sample destination</a><p className="ea-muted">Sample link only. Protected Preview access may be required.</p></div></div>:<><div className="ea-sample-web-hero"><img src={img} alt="Illustrative website design imagery" width={640} height={400}/><div className="ea-sample-banner"><h3>{sample.headline}</h3><p>{brand.missionStatement||sample.subline}</p><a className="ea-sample-action" href={websiteSampleHref(sample.id)} target="_blank" rel="noopener">{brand.preferredCta||'Open full sample website'}</a></div></div><div className="ea-sample-sections">{sample.parts.map((p,i)=><article key={p}><small>0{i+1}</small><h4>{p}</h4></article>)}</div><p className="ea-muted">The full example uses its fictional brand. Your local customization is shown here.</p></>}
 </div>;
}
export default function ExperienceGallery({qrPng,sampleCodes={},sampleUrls={},offeringSlugs,initialSlug='websites',goal}:{qrPng:string;sampleCodes?:Record<string,string>;sampleUrls?:Record<string,string>;offeringSlugs?:string[];initialSlug?:string;goal?:GoalId}){
 const allowed=(s:string)=>!offeringSlugs||offeringSlugs.includes(s);
 const initial=allowed(initialSlug)?initialSlug:offeringSlugs?.[0]||'websites';
 const [slug,setSlug]=useState(initial),[idx,setIdx]=useState(0),[family,setFamily]=useState<GoalId>(customerGoals.find(g=>g.offerings.some(s=>s===initial))?.id||'attract');
 const proof=useRef<HTMLDivElement>(null);
 const select=(s:string)=>{setSlug(s);setIdx(0);requestAnimationFrame(()=>proof.current?.scrollIntoView({block:'start'}));};
 const samples=samplesFor(slug),sample=samples[idx]||samples[0],product=catalog.products.find(p=>p.slug===slug);
 const choices=rankProducts(offeringSlugs?catalog.products.filter(p=>allowed(p.slug)):catalog.products.filter(p=>customerGoals.find(g=>g.id===family)?.offerings.some(s=>s===p.slug)));
 const demonstrated=readyProofs.includes(slug),walkthrough=walkthroughs.includes(slug),copy=goal?goalCopy[goal]:{title:'See what your business or life could look like.',intro:'Choose a goal, then a product. Explore the examples we have and see what is currently available.'};
 return <section className="ea-gallery ea-stack-gallery" id="experience-gallery" aria-labelledby="ea-gallery-title" data-stack-route="UNIVERSAL_FACTORY_EXPERIENCE_QA_DEPLOY_RECOVERY"><div className="ea-journey-wrap">
 <div className="ea-gallery-opening"><div><p className="ea-eyebrow">Explore solutions</p><h2 id="ea-gallery-title">{copy.title}</h2><p className="ea-intro">{copy.intro}</p></div><div className="ea-gallery-opening-icons" aria-hidden="true"><ExperienceIcon name="globe"/><ExperienceIcon name="contact"/><ExperienceIcon name="mail"/></div></div>
 {!goal&&<div className="ea-gallery-families" aria-label="Choose a category">{customerGoals.map(g=><button type="button" key={g.id} className="ep-btn ep-btn-secondary" aria-pressed={family===g.id} onClick={()=>{setFamily(g.id);setSlug(g.offerings[0]);setIdx(0);}}>{g.title}</button>)}</div>}
 <p className="ea-gallery-instruction"><strong>Choose a solution</strong> <span>Tap an example to see what you could get.</span></p>
 <div className="ea-gallery-choices" aria-label="Choose a product or service">{choices.map(p=><button type="button" key={p.slug} data-offering={p.slug} aria-pressed={slug===p.slug} className="ea-gallery-choice" onClick={()=>select(p.slug)}><div className="ea-product-symbol" aria-hidden="true"><ExperienceIcon name={p.slug==='websites'||p.slug==='portals'?'globe':p.slug==='digital-card'||p.slug==='qr'?'contact':'mail'}/></div><div><strong>{p.title}</strong><small>{p.desc}</small><span>{readyProofs.includes(p.slug)||walkthroughs.includes(p.slug)?'Try an example':'Explore design direction'} <b aria-hidden="true">›</b></span></div></button>)}</div>
 <div className="ea-gallery-featured" ref={proof} data-selected-offering={slug}>
 <p className="ea-eyebrow">{demonstrated?'Try the experience':walkthrough?'Explore a workflow or portal':'Design direction'}</p><h3>{product?.title}</h3><p>{product?.desc}</p>
 {demonstrated?<><div className="ea-example-picker ea-stack-scenario-picker" aria-label="Choose a sample style">{samples.map((s,i)=><button type="button" key={s.id} aria-pressed={idx===i} onClick={()=>setIdx(i)}>{s.mode==='card'?<CardThumbnail sample={s}/>:<div className="ea-product-symbol" aria-hidden="true"><ExperienceIcon name={s.mode==='qr'?'contact':'globe'}/></div>}<strong>{s.label}</strong></button>)}</div><SampleCanvas key={slug+'-'+sample.id} sample={sample} qrPng={qrPng} sampleCodes={sampleCodes} sampleUrls={sampleUrls}/><BrandEditor/></>:walkthrough?<><StackPortalProof automation={slug==='automation'}/><BrandEditor/></>:<div className="ea-stack-reference"><div className="ea-product-symbol" aria-hidden="true"><ExperienceIcon name="globe"/></div><div><h4>Picture the possibilities.</h4><p>A finished product demonstration is not yet approved for this offering. The service description above explains the intended result.</p><p className="ea-muted">In development. No ordering available.</p></div></div>}
 {inquiryOfferingAllowed(slug)?<div className="ea-gallery-next"><div><strong>Ready to discuss your own?</strong><p className="ea-muted">We will confirm your needs, price, scope and timing before any commitment.</p></div><a className="ea-primary" href={inquiryHref(goal,slug)}>{slug==='qr'?'Request my free QR code':'Discuss my website'}</a></div>:slug==='portals'?<div className="ea-gallery-next"><div><strong>See what a portal could do for your organization.</strong><p className="ea-muted">Discuss your needs before agreeing scope or price.</p></div><a className="ea-primary" href="/ea-storefront/portals">Explore custom portals</a></div>:<p className="ea-muted">This service is in development and is not currently available to order.</p>}
 </div></div></section>;
}
