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
 const defaults:Record<string,string>={start:'websites',attract:'qr',simplify:'portals',career:'career-kit',celebrate:'invitations'};
 const initial=typeof example==='string'&&relevant.includes(example)?example:defaults[g.id];
 const plan=buildStudioPlan({title:e.label,projectType:'website',requestedDirection:e.direction,audience:g.description,facts:[e.availability,'Fictional examples, no promised outcomes or orders'],assets:[{id:'ea-logo',kind:'logo',approved:true,label:'Official EA logo',url:'/ea-logo.png'},{id:g.id+'-hero',kind:'photo',approved:true,label:e.alt,url:'/ea-outcomes/'+e.image+'.jpg'},...e.features.map(f=>({id:f.slug+'-proof',kind:'photo' as const,approved:true,label:'Existing illustrative '+f.title,url:'/ea-outcomes/'+f.slug+'.jpg'}))],referenceSignals:['EA premium chassis tokens','Existing Magnifi theme '+e.template,'Customer-first editorial story'],outputs:['desktop','mobile'],nonNegotiables:['No fake client evidence','No new orders','Availability accurate','Image-led proof']});
 if(plan.status!=='READY_TO_RENDER')throw Error('Incomplete goal experience brief');
 const qr=(await createQrArtwork(sampleDestination)).png;const sampleUrls=getSampleUrls(),sampleCodes=await getSampleCodes(sampleUrls);
 const offering:InquiryOffering|undefined=g.id==='start'?'websites':g.id==='attract'?'qr':undefined;
 return <main className={'ea-journey ea-goal-page ea-skin-'+e.skin} data-goal={g.id} data-studio-direction={plan.direction} data-studio-template={e.template} data-review="pending" style={{'--goal-navy':theme.navy,'--goal-gold':theme.gold,'--goal-cream':theme.cream,'--goal-accent':theme.accent,'--goal-base':EA_THEME.colors.navy} as React.CSSProperties}>
 {process.env.VERCEL_ENV==='preview'&&<div className="ea-preview-note">Private review · Website and QR inquiries only</div>}<Header detail/>
 <div className="ea-journey-wrap ea-goal-back"><a href="/ea-storefront/launch#find-my-solution">‹ All goals</a><span>{e.label}</span></div>
 <section className="ea-journey-wrap ea-compact-goal"><h1>{e.headline}</h1><p>{({start:'Explore a website, brand and free QR code for your business.',attract:'Help customers find you and stay connected.',simplify:'Try a portal or see how a request moves through a workflow.',career:'Explore materials that present your experience.',celebrate:'Explore designs for the moments that matter.'})[g.id]}</p></section>
 <BrandPreviewProvider><ExperienceGallery key={g.id+initial} qrPng={qr} sampleCodes={sampleCodes} sampleUrls={sampleUrls} offeringSlugs={relevant} initialSlug={initial} goal={g.id}/></BrandPreviewProvider>
 <Footer/></main>;
}
