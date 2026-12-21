import {buildStudioPlan} from '@/lib/studio/production';
import {createQrArtwork} from '@/lib/bricks/ea-branded-qr';
import {sampleDestination,solutionStories,inquiryHref,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {SUPPORT_EMAIL} from '@/lib/landing-visuals';
import SolutionFinder from './SolutionFinder';
import SolutionProof from './SolutionProof';
import HeroScenarios from './HeroScenarios';
import ServiceCategories from './ServiceCategories';
import Pricing from './Pricing';
import FlagshipProducts from './FlagshipProducts';
import ExperienceGallery from './ExperienceGallery';
import {BrandPreviewProvider} from './BrandPreview';
import {samplesFor,cardSampleHref} from '@/lib/ea-storefront/experience-samples';
import {qrExamples,sampleHref} from '@/lib/ea-storefront/demo-scenarios';
import './customer-journey.css';
export const journeyBrief={
 title:'EA customer-first solution experience',projectType:'website' as const,requestedDirection:'luxury-editorial' as const,
 audience:'People and small business owners trying to find a practical next step',
 facts:['QR and website inquiries only','No online checkout or automated delivery','Five customer goals and existing approved catalog'],
 assets:[{id:'ea-logo',kind:'logo' as const,url:'/ea-logo.png',approved:true,label:'Official EA logo'},{id:'possibility-strip',kind:'photo' as const,url:'/client-experience/welcome-possibility-strip.png',approved:true,label:'Existing illustrative possibility artwork'},{id:'website-outcome',kind:'photo' as const,url:'/ea-outcomes/websites.jpg',approved:true,label:'Illustrative website outcome'},{id:'qr-outcome',kind:'photo' as const,url:'/ea-outcomes/qr.jpg',approved:true,label:'Illustrative connection outcome'}],
 referenceSignals:['Client-first 70/20/10 editorial approach','Goal-first progressive disclosure','Existing EA bright canvas and blue action color'],
 outputs:['desktop','mobile'],nonNegotiables:['No unverified customer results','No personal data required to explore','One clear action','Preserve existing availability and release boundaries']
};
export function Header({detail=false}:{detail?:boolean}){return <header className="ea-header-bar"><div className="ea-journey-wrap ea-header"><a href={detail?'/ea-storefront/launch':'#top'} className="ea-brand"><img src="/ea-logo.png" alt="" width={64} height={64}/><span>Efficiency Architects</span></a><nav className="ea-nav" aria-label="Main navigation"><a href={detail?'/ea-storefront/launch#offerings':'#offerings'}>Solutions</a><a href={detail?'/ea-storefront/launch#experience-gallery':'#experience-gallery'}>Examples</a><a href={detail?'/ea-storefront/launch#pricing':'#pricing'}>Pricing</a><a href="/contact">Contact</a></nav></div></header>;}
export function Footer(){return <footer className="ea-footer"><div className="ea-journey-wrap"><h2>Start with what matters to you.</h2><p>Share your goals, and we can discuss a practical next step.</p><a className="ea-primary" href="/contact">Start a conversation</a><div className="ea-legal-footer"><strong>Efficiency Architects</strong><p>© {new Date().getFullYear()} Efficiency Architects. All rights reserved.</p><nav aria-label="Legal and support"><a href="/legal/terms">Terms of service</a><a href="/legal/privacy">Privacy policy</a><a href="/legal/cookies">Cookie policy</a><a href="/legal/ai-disclosure">AI disclosure</a><a href="/legal/support">Support & service terms</a><a href="/legal/account-deletion">Account deletion</a></nav><p><a href={'mailto:'+SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a></p><small>Examples are illustrative. Custom scope, delivery and applicable terms are confirmed before engagement.</small></div></div></footer>;}
function Story({offering,qrPng,sampleCodes,sampleUrls,detail=false}:{offering:InquiryOffering;qrPng:string;sampleCodes?:Record<string,string>;sampleUrls?:Record<string,string>;detail?:boolean}){
 const s=solutionStories[offering];
 return <article className="ea-story" aria-labelledby={offering+'-title'}>
  <div className="ea-story-main"><div><p className="ea-eyebrow">{offering==='qr'?'QR solutions':'Website services'}</p>{detail?<h1 id={offering+'-title'}>{s.title}</h1>:<h3 id={offering+'-title'}>{s.title}</h3>}<p className="ea-story-lead">{s.outcome}</p><div className="ea-story-outcomes">{(offering==='websites'?['Showcase your brand','Help visitors understand your offer','Make it easy to get in touch']:['Put your logo at the center','Connect physical and digital experiences','Make your chosen destination easy to reach']).map(t=><span key={t}>{t}</span>)}</div><p className="ea-muted">{offering==='websites'?'Custom quote. Scope and hosting agreed before commitment.':'Free basic branded QR · Request yours. Delivery confirmed by EA.'}</p><div className="ea-actions"><a className="ea-primary" href={'#'+offering+'-demo'}>{offering==='websites'?'Explore sample websites':'Try branded QR examples'}</a>{!detail&&<a className="ea-text-link" href={'/ea-storefront/product/'+offering}>Explore details</a>}</div></div><figure><img src={'/ea-outcomes/'+s.image+'.jpg'} alt={offering==='qr'?'Illustrative business professionals connecting through a QR code':'Illustrative small business owner using a responsive website'} width={640} height={400} loading="lazy"/><figcaption>Illustrative outcome, not a client testimonial.</figcaption></figure></div>
  <SolutionProof offering={offering} qrPng={qrPng} sampleCodes={sampleCodes} sampleUrls={sampleUrls}/><div className="ea-story-next"><div><strong>Could this help you?</strong><p className="ea-muted">Tell us what you have in mind. We’ll confirm scope and availability together.</p></div><a className="ea-primary" href={inquiryHref(undefined,offering)}>{s.next}</a></div>
 </article>;
}
export function getSampleUrls(){
 const host=process.env.VERCEL_URL;
 const origin=process.env.VERCEL_ENV==='production'?'https://efficiencyarchitects.online':process.env.VERCEL_ENV==='preview'&&host&&/^[a-z0-9-]+\.vercel\.app$/.test(host)?'https://'+host:null;
 if(!origin)return {};
 return Object.fromEntries([...qrExamples.map(s=>[s.id,origin+sampleHref(s.id)]),...samplesFor('digital-card').map(s=>[s.id,origin+cardSampleHref(s.id)])]);
}
export async function getSampleCodes(urls:Record<string,string>){return Object.fromEntries(await Promise.all(Object.entries(urls).map(async ([id,url])=>[id,(await createQrArtwork(url)).png])));
}
export default async function CustomerJourney(){
 const plan=buildStudioPlan(journeyBrief);
 if(plan.status!=='READY_TO_RENDER')throw new Error('EA customer journey design brief incomplete');
 const qr=(await createQrArtwork(sampleDestination)).png;
 const sampleUrls=getSampleUrls();
 const sampleCodes=await getSampleCodes(sampleUrls);
 return <main className="ea-journey" id="top" data-studio-direction={plan.direction} data-review="pending">
 {process.env.VERCEL_ENV==='preview'&&<div className="ea-preview-note">Private review · Website and QR inquiries only</div>}
 <Header/>
 <section className="ea-hero"><div className="ea-journey-wrap ea-hero-grid"><div><p className="ea-eyebrow">Live YOUR Life™</p><h1>Bring your ideas <span>to life.</span></h1><p className="ea-intro">Make a stronger impression, reach more people and stay connected. Custom websites and portals help you connect with customers and simplify the way you work.</p><div className="ea-actions"><a className="ea-primary" href="#find-my-solution">Find my solution</a><a className="ea-text-link" href="#offerings">Explore the possibilities</a></div><p className="ea-muted" style={{marginTop:14}}>Explore freely. No sign-up or commitment.</p></div><HeroScenarios/></div></section>
 <FlagshipProducts/>
 <SolutionFinder/>
 <ServiceCategories/>
 <BrandPreviewProvider>
 <ExperienceGallery qrPng={qr} sampleCodes={sampleCodes} sampleUrls={sampleUrls}/>
 <section className="ea-stories" id="examples"><div className="ea-journey-wrap"><p className="ea-eyebrow">See what’s possible</p><h2>See what you could have.</h2><p className="ea-intro">Explore complete sample websites and branded QR experiences before discussing your own.</p><Story offering="websites" qrPng={qr}/><Story offering="qr" qrPng={qr} sampleCodes={sampleCodes} sampleUrls={sampleUrls}/></div></section>
 </BrandPreviewProvider>
 <Pricing/>
 <section className="ea-process" id="how-it-works"><div className="ea-journey-wrap"><p className="ea-eyebrow">No pressure. No guesswork.</p><h2>You bring the ambition. We help simplify the next step.</h2><div className="ea-step-grid">{[{n:'01',title:'Tell us your goal',body:'Share the situation in your own words. You do not need to know which technology fits.'},{n:'02',title:'Explore the possibilities',body:'Discuss examples, what you need and what would make a meaningful difference.'},{n:'03',title:'Decide together',body:'Confirm scope, pricing, timing, availability and responsibilities before committing.'}].map(step=><div className="ea-step" key={step.n}><p className="ea-eyebrow">{step.n}</p><strong>{step.title}</strong><p style={{marginTop:8}}>{step.body}</p></div>)}</div></div></section>
 <Footer/>
 </main>;
}
export async function CustomerSolutionDetail({offering}:{offering:InquiryOffering}){
 const qr=offering==='qr'?(await createQrArtwork(sampleDestination)).png:'';
 return <main className="ea-journey"><div id="top"/><Header detail/><div className="ea-journey-wrap ea-detail"><a className="ea-text-link" href="/ea-storefront/launch#offerings">Back to available services</a><Story offering={offering} qrPng={qr} sampleCodes={offering==='qr'?await getSampleCodes(getSampleUrls()):undefined} sampleUrls={getSampleUrls()} detail/></div><Footer/></main>;
}
