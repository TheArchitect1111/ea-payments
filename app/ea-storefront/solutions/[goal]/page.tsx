import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {goalFor,inquiryHref,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {productRank} from '@/lib/ea-storefront/product-priority';
import {goalExperienceFor,goalHref} from '@/lib/ea-storefront/goal-experiences';
import {MAGNIFI_TEMPLATES} from '@/lib/ea-template-registry';
import {EA_THEME} from '@/lib/design-system/theme';
import {buildStudioPlan} from '@/lib/studio/production';
import {inquiryOfferingAllowed} from '@/lib/ea-storefront/inquiry-scope';
import {createQrArtwork} from '@/lib/bricks/ea-branded-qr';
import {sampleDestination} from '@/lib/ea-storefront/customer-journey';
import {Header,Footer,getSampleUrls,getSampleCodes} from '../../launch/CustomerJourney';
import {BrandPreviewProvider} from '../../launch/BrandPreview';
import ExperienceGallery from '../../launch/ExperienceGallery';
import '../../launch/customer-journey.css';

export default async function GoalPage({params,searchParams}:{params:Promise<{goal:string}>;searchParams:Promise<{example?:string|string[]}>}){
 const {goal}=await params;const {example}=await searchParams;const g=goalFor(goal),e=goalExperienceFor(goal);
 if(!await marketingEnabled()||!g||!e)notFound();
 const theme=MAGNIFI_TEMPLATES[e.template].theme;
 const relevant=Array.from(new Set<string>([...g.offerings,...e.features.map(f=>f.slug)]));
 const features=[...e.features].sort((a,b)=>productRank(a.slug)-productRank(b.slug));
 const initial=typeof example==='string'&&relevant.includes(example)?example:e.initial;
 const plan=buildStudioPlan({title:e.label,projectType:'website',requestedDirection:e.direction,audience:g.description,facts:[e.availability,'Fictional examples, no promised outcomes or orders'],assets:[{id:'ea-logo',kind:'logo',approved:true,label:'Official EA logo',url:'/ea-logo.png'},{id:g.id+'-hero',kind:'photo',approved:true,label:e.alt,url:'/ea-outcomes/'+e.image+'.jpg'},...e.features.map(f=>({id:f.slug+'-proof',kind:'photo' as const,approved:true,label:'Existing illustrative '+f.title,url:'/ea-outcomes/'+f.slug+'.jpg'}))],referenceSignals:['EA premium chassis tokens','Existing Magnifi theme '+e.template,'Customer-first editorial story'],outputs:['desktop','mobile'],nonNegotiables:['No fake client evidence','No new orders','Availability accurate','Image-led proof']});
 if(plan.status!=='READY_TO_RENDER')throw Error('Incomplete goal experience brief');
 const qr=(await createQrArtwork(sampleDestination)).png;const sampleUrls=getSampleUrls(),sampleCodes=await getSampleCodes(sampleUrls);
 const offering:InquiryOffering|undefined=g.id==='start'?'websites':g.id==='attract'?'qr':undefined;
 return <main className={'ea-journey ea-goal-page ea-skin-'+e.skin} data-goal={g.id} data-studio-direction={plan.direction} data-studio-template={e.template} data-review="pending" style={{'--goal-navy':theme.navy,'--goal-gold':theme.gold,'--goal-cream':theme.cream,'--goal-accent':theme.accent,'--goal-base':EA_THEME.colors.navy} as React.CSSProperties}>
 {process.env.VERCEL_ENV==='preview'&&<div className="ea-preview-note">Private review · Website and QR inquiries only</div>}<Header detail/>
 <div className="ea-journey-wrap ea-goal-back"><a href="/ea-storefront/launch#find-my-solution">‹ All goals</a><span>{e.label}</span></div>
 <section className="ea-path-hero"><div className="ea-journey-wrap ea-path-hero-grid"><div className="ea-path-hero-copy"><p className="ea-eyebrow">{e.label}</p><h1>{e.headline}</h1><p>{e.intro}</p><a className="ea-primary" href="#experience-gallery">{e.cta}</a><p className="ea-path-availability">{e.availability}</p></div><figure><img src={'/ea-outcomes/'+e.image+'.jpg'} alt={e.alt} width={640} height={400} fetchPriority="high"/><figcaption>Illustrative possibility · Make it your own</figcaption></figure></div></section>
 <div className="ea-path-benefits"><div className="ea-journey-wrap">{e.takeaways.map((t,i)=><div key={t}><span aria-hidden="true">0{i+1}</span><strong>{t}</strong></div>)}</div></div>
 <section className="ea-journey-wrap ea-path-proof" aria-labelledby="ea-path-proof-title"><p className="ea-eyebrow">Explore what you could create</p><h2 id="ea-path-proof-title">{e.proofTitle}</h2><p className="ea-intro">{e.proofIntro}</p><div className="ea-path-features">{features.map((f,i)=><article key={f.slug} data-offering={f.slug} className={i===0?'ea-path-feature ea-path-feature-lead':'ea-path-feature'}><a className="ea-path-feature-link" href={goalHref(g.id)+'?example='+f.slug+'#experience-gallery'}><div className="ea-path-number" aria-hidden="true">{String(i+1).padStart(2,'0')}</div><div><p className="ea-path-status">{inquiryOfferingAllowed(f.slug)?'Inquiries open':'Explore concept'}</p><h3>{f.title}</h3><p>{f.benefit}</p><span>{['websites','qr','digital-card','portals','automation'].includes(f.slug)?'Try the example':'Explore the design direction'} <span aria-hidden="true">›</span></span></div></a></article>)}</div><p className="ea-muted">Illustrative designs and sample experiences, not verified client projects.</p></section>
 <BrandPreviewProvider><ExperienceGallery key={g.id+initial} qrPng={qr} sampleCodes={sampleCodes} sampleUrls={sampleUrls} offeringSlugs={relevant} initialSlug={initial} goal={g.id}/></BrandPreviewProvider>
 <section className="ea-path-next"><div className="ea-journey-wrap"><p className="ea-eyebrow">Your next step</p><h2>{e.nextTitle}</h2><p>{e.nextBody}</p>{offering&&<p className="ea-path-price">{offering==='websites'?'Website: customized quotation.':'QR: free basic branded code by request.'} Scope and availability confirmed before commitment.</p>}<a className="ea-primary" href={inquiryHref(g.id,offering)}>{e.nextAction}</a><a className="ea-text-link" href="/ea-storefront/launch#pricing">See pricing and availability</a></div></section>
 <Footer/></main>;
}
