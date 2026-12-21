import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {qrExample} from '@/lib/ea-storefront/demo-scenarios';
import {inquiryHref} from '@/lib/ea-storefront/customer-journey';
import '../../launch/customer-journey.css';
export default async function DemoPage({params}:{params:Promise<{scenario:string}>}){
 const {scenario}=await params;const example=qrExample(scenario);
 if(!await marketingEnabled()||!example)notFound();
 return <main className="ea-journey"><header className="ea-header-bar"><div className="ea-journey-wrap ea-header"><a className="ea-brand" href="/ea-storefront/launch"><img src="/ea-logo.png" width={64} height={64} alt=""/>Efficiency Architects</a><a style={{color:'#fff'}} href="/ea-storefront/launch#free-qr">Back to QR examples</a></div></header><section className="ea-journey-wrap ea-detail ea-demo-page"><p className="ea-eyebrow">Illustrative QR destination · Not a real business</p><h1>{example.headline}</h1><div className="ea-example-preview" style={{'--example-accent':example.accent} as React.CSSProperties}><div className="ea-example-top"><strong>{example.brand}</strong><span>Design concept</span></div><div className="ea-example-image"><img src={'/ea-outcomes/'+example.image+'.jpg'} width={640} height={400} alt={example.alt}/></div><div className="ea-example-content">{example.items.map(([title,body])=><details key={title}><summary>{title}</summary><p>{body}</p></details>)}</div></div><p style={{marginTop:20}}>{example.benefit}</p><a className="ea-primary" href={inquiryHref(undefined,'qr')}>Request my free QR code</a></section></main>;
}
