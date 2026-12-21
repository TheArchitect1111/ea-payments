'use client';
import {useState} from 'react';
import BrandedQr from './BrandedQr';
import {websiteSampleHref} from '@/lib/ea-storefront/experience-samples';
import {sampleDestination,type InquiryOffering} from '@/lib/ea-storefront/customer-journey';
import {websiteExamples,qrExamples,sampleHref} from '@/lib/ea-storefront/demo-scenarios';
export default function SolutionProof({offering,qrPng,sampleCodes={},sampleUrls={}}:{offering:InquiryOffering;qrPng:string;sampleCodes?:Record<string,string>;sampleUrls?:Record<string,string>}){
 const [selected,setSelected]=useState(0);
 const qr=offering==='qr',examples=qr?qrExamples:websiteExamples,example=examples[selected]||examples[0];
 return <section className="ea-proof ea-rich-proof" id={offering+'-demo'} tabIndex={-1} aria-label={qr?'QR demonstrations':'Website concepts'}>
  <div className="ea-proof-heading"><p className="ea-eyebrow">{qr?'One scan. So many possibilities.':'Picture your business online.'}</p><h4>{qr?'Make the moment count.':'See your business come to life.'}</h4><p>{qr?'Choose a situation, then try the experience your customers could have.':'Explore a few different website styles. Choose the one that feels closest to your goals.'}</p></div>
  <div className="ea-example-picker" aria-label="Choose a demonstration">{examples.map((s,i)=><button key={s.id} type="button" aria-pressed={selected===i} onClick={()=>setSelected(i)}><span className="ea-example-number" aria-hidden="true">{String(i+1).padStart(2,'0')}</span><strong>{s.label}</strong></button>)}</div>
  <div className="ea-example-stage">
   <div className="ea-example-preview" style={{'--example-accent':example.accent} as React.CSSProperties}>
    <div className="ea-example-top"><strong>{example.brand}</strong><span>Design concept</span></div>
    <div className="ea-example-image"><img src={'/ea-outcomes/'+example.image+'.jpg'} alt={example.alt} width={640} height={400}/><div><strong>{example.headline}</strong></div></div>
    <div className="ea-example-content"><p>{example.benefit}</p></div>
   </div>
   <div className="ea-example-description"><h4>{example.benefit}</h4>{qr?<><div className="ea-scan-card"><BrandedQr destination={sampleUrls[example.id]||sampleDestination} plain={sampleCodes[example.id]||qrPng} name={example.brand} accent={example.accent}/><div><strong>{sampleCodes[example.id]?'Try this scan':'Try a real scan'}</strong><p>{sampleCodes[example.id]?'Opens this sample page. Protected previews require access.':'This QR opens EA’s current homepage. Open the scenario separately below.'}</p></div></div><a className="ea-primary" href={sampleHref(example.id)}>Open the sample on this device</a>{!sampleCodes[example.id]&&<a className="ea-text-link" href={sampleDestination}>Open the QR destination</a>}</>:<><p>Explore the complete sample website, including its services, introduction and next step.</p><a className="ea-primary" href={websiteSampleHref(example.id)}>Explore a sample website</a></>}<p className="ea-muted">Illustrative design concept, not a client project or live business. No transactions or reservations.</p></div>
  </div>
 </section>;
}
