import {buildStudioPlan} from '@/lib/studio/production';
import {createQrArtwork} from '@/lib/bricks/ea-branded-qr';
import {sampleDestination,inquiryHref,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {SUPPORT_EMAIL} from '@/lib/landing-visuals';
import GuideCards from './GuideCards';
import FreeQrOffer from './FreeQrOffer';
import ConnectedSystemDemo from './ConnectedSystemDemo';
import ExperienceGallery from './ExperienceGallery';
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
 const qr=(await createQrArtwork(sampleDestination)).png, sampleUrls=getSampleUrls(),sampleCodes=await getSampleCodes(sampleUrls);
 return <main className="ea-journey"><div id="top"/><Header detail/><section className="ea-journey-wrap ea-compact-goal"><a className="ea-text-link" href="/ea-storefront/launch#offerings">‹ All products</a><h1>{offering==='websites'?'Make it easy for customers to choose you.':'Your logo. Your link. Free.'}</h1><p>{offering==='websites'?'Try an example website, then picture it with your own brand.':'See how a branded QR code connects people to your chosen destination.'}</p></section><BrandPreviewProvider><ExperienceGallery qrPng={qr} sampleCodes={sampleCodes} sampleUrls={sampleUrls} offeringSlugs={[offering]} initialSlug={offering} goal={offering==='websites'?'start':'attract'}/></BrandPreviewProvider><Footer/></main>;
}
