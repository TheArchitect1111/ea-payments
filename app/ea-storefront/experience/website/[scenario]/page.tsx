import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {websiteExamples} from '@/lib/ea-storefront/demo-scenarios';
import {inquiryHref} from '@/lib/ea-storefront/customer-journey';
import WebsiteDemo from '../../../launch/WebsiteDemo';
import {BrandPreviewProvider,BrandEditor} from '../../../launch/BrandPreview';
import '../../../launch/customer-journey.css';
export const metadata={robots:{index:false,follow:false}};
export default async function WebsiteExperience({params}:{params:Promise<{scenario:string}>}){
 const {scenario}=await params;const e=websiteExamples.find(x=>x.id===scenario);
 if(!await marketingEnabled()||!e)notFound();
 return <main className="ea-journey ea-full-site"><div className="ea-site-demo-note"><a href="/ea-storefront/launch#flagships"><img src="/ea-logo.png" alt="Efficiency Architects" width={40} height={40}/> Back to EA</a><span>Fictional interactive website</span></div><div className="ea-journey-wrap ea-live-full"><BrandPreviewProvider><WebsiteDemo scenario={e.id} full/><BrandEditor/></BrandPreviewProvider><div className="ea-live-next"><a className="ea-primary" href={inquiryHref(undefined,'websites')}>I want a website like this</a></div></div></main>;
}
