import {buildStudioPlan} from '@/lib/studio/production';
import {createQrArtwork} from '@/lib/bricks/ea-branded-qr';
import {sampleDestination,solutionStories,inquiryHref,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {SUPPORT_EMAIL} from '@/lib/landing-visuals';
import GuideCards from './GuideCards';
import FreeQrOffer from './FreeQrOffer';
import ConnectedSystemDemo from './ConnectedSystemDemo';
import SolutionProof from './SolutionProof';
import HeroScenarios from './HeroScenarios';
import ServiceCategories from './ServiceCategories';
import Pricing from './Pricing';
import FlagshipProducts from './FlagshipProducts';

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
export function Header({detail=false}:{detail?:boolean}){return <header className="ea-header-bar"><div className="ea-journey-wrap ea-header"><a href={detail?'/ea-storefront/launch':'#top'} className="ea-brand"><img src="/ea-logo.png" alt="" width={64} height={64}/><span>Efficiency Architects</span></a><nav className="ea-nav" aria-label="Main navigation"><a href="/ea-storefront/product/websites">Websites</a><a href="/ea-storefront/portals">Portals</a><a href={detail?'/ea-storefront/launch#offerings':'#offerings'}>Products</a><a href={detail?'/ea-storefront/launch#pricing':'#pricing'}>Pricing</a><a href="/contact">Contact</a><a className="ea-nav-free" href={inquiryHref('attract','qr')}>Free QR code</a></nav></div></header>;}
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
 return <main className="ea-journey ea-reset-storefront" id="top" data-studio-direction={plan.direction} data-review="pending">
 {process.env.VERCEL_ENV==='preview'&&<div className="ea-preview-note">Private review · Website and QR inquiries only</div>}
 <Header/>
 <section className="ea-hero"><div className="ea-journey-wrap ea-hero-grid"><div><p className="ea-eyebrow">Live YOUR Life™</p><h1>Your business should <span>work for you.</span></h1><p className="ea-intro">Help customers find you, make everyday work easier and get back to what matters. We'll help you find the right website, portal or digital solution.</p><div className="ea-actions"><a className="ea-primary" href="#flagships">Find the right solution</a><a className="ea-primary ea-free-cta" href={inquiryHref('attract','qr')}>Get a free QR code</a></div></div><HeroScenarios/></div></section>
 <FlagshipProducts/>
 <BrandPreviewProvider><FreeQrOffer plain={sampleCodes.restaurant||qr} destination={sampleUrls.restaurant||sampleDestination}/></BrandPreviewProvider>
 <GuideCards/>
 <section className="ea-connected-section"><div className="ea-journey-wrap"><BrandPreviewProvider><ConnectedSystemDemo/></BrandPreviewProvider><a className="ea-text-link" href="/ea-storefront/portals">Explore custom portals ›</a></div></section>
 <ServiceCategories/>
 <Pricing/>
 <Footer/>
 </main>;
}
export async function CustomerSolutionDetail({offering}:{offering:InquiryOffering}){
 const qr=offering==='qr'?(await createQrArtwork(sampleDestination)).png:'';
 return <main className="ea-journey"><div id="top"/><Header detail/><div className="ea-journey-wrap ea-detail"><a className="ea-text-link" href="/ea-storefront/launch#offerings">Back to available services</a><Story offering={offering} qrPng={qr} sampleCodes={offering==='qr'?await getSampleCodes(getSampleUrls()):undefined} sampleUrls={getSampleUrls()} detail/></div><Footer/></main>;
}
