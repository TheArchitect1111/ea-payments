import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {samplesFor} from '@/lib/ea-storefront/experience-samples';
import {createQrArtwork} from '@/lib/bricks/ea-branded-qr';
import {sampleDestination} from '@/lib/ea-storefront/customer-journey';
import {getSampleUrls,getSampleCodes} from '../../../launch/CustomerJourney';
import StackDigitalCard from '../../../launch/StackDigitalCard';
import '../../../launch/customer-journey.css';
export const metadata={title:'EA Connect sample digital card',robots:{index:false,follow:false}};
export default async function CardExperience({params}:{params:Promise<{scenario:string}>}){
 const {scenario}=await params;const sample=samplesFor('digital-card').find(s=>s.id===scenario);
 if(!await marketingEnabled()||!sample)notFound();
 const urls=getSampleUrls(),codes=await getSampleCodes(urls),plain=(await createQrArtwork(sampleDestination)).png;
 return <main className="ea-journey"><div className="ea-site-demo-note"><a href="/ea-storefront/launch#experience-gallery"><img src="/ea-logo.png" alt="Efficiency Architects" width={40} height={40}/> Back to EA examples</a><span>Fictional sample card</span></div><section className="ea-journey-wrap ea-card-standalone"><h1 className="ea-card-route-title">EA Connect</h1><StackDigitalCard sample={sample} qrPng={plain} sampleCodes={codes} sampleUrls={urls} standalone/></section></main>;
}
