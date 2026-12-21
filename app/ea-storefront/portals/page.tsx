import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {inquiryHref} from '@/lib/ea-storefront/customer-journey';
import {Header,Footer} from '../launch/CustomerJourney';
import {BrandPreviewProvider,BrandEditor} from '../launch/BrandPreview';
import StackPortalProof from '../launch/StackPortalProof';
import ConnectedSystemDemo from '../launch/ConnectedSystemDemo';
import '../launch/customer-journey.css';
export const metadata={title:'Custom Customer & Admin Portals | Efficiency Architects',description:'Explore how a custom portal could give your customers and team one place to find information, manage requests and stay connected.'};
export default async function PortalsPage(){
 if(!await marketingEnabled())notFound();
 return <main className="ea-journey ea-portal-product" id="top"><Header detail/>
 <section className="ea-path-hero"><div className="ea-journey-wrap ea-path-hero-grid"><div className="ea-path-hero-copy"><p className="ea-eyebrow">Custom customer & admin portals</p><h1>Give everyone one place to go.</h1><p>Instead of answering the same questions and searching through messages, give customers and staff a branded space for information, updates and next steps.</p><a className="ea-primary" href="#portal-examples">Explore portal examples</a><p className="ea-muted">Custom scope and quote. No online ordering.</p></div><figure><img src="/home/portal-pulse.png" alt="Existing EA Pulse portal concept shown on desktop and phone" width={960} height={600}/><figcaption>Existing EA design sample, not a live client system.</figcaption></figure></div></section>
 <section className="ea-journey-wrap ea-portal-benefits"><p className="ea-eyebrow">Make everyday work simpler</p><h2>Less chasing. More clarity.</h2><div className="ea-step-grid">{[{title:'Customers & members',body:'Find information, resources, schedules and updates in one place.'},{title:'Staff & administrators',body:'Organize requests, review tasks and manage the next step.'},{title:'Business owners',body:'See what needs attention without digging through separate inboxes.'}].map(x=><article key={x.title} className="ea-step"><h3>{x.title}</h3><p>{x.body}</p></article>)}</div><p className="ea-muted">Features depend on your needs, approved access and integrations.</p></section>
 <section className="ea-journey-wrap ea-portal-benefits" id="portal-examples"><p className="ea-eyebrow">See the experience</p><h2>Built around the people you serve.</h2><p>Choose an organization to view an existing EA portal design. Try your own name and logo on the preview heading.</p><BrandPreviewProvider><ConnectedSystemDemo compact/><StackPortalProof/><BrandEditor/></BrandPreviewProvider></section>
 <section className="ea-path-next"><div className="ea-journey-wrap"><h2>Let's discuss your portal.</h2><p>We’ll identify the people, information, access, integrations and support you need before preparing a scope and quote.</p><a className="ea-primary" href={inquiryHref('simplify',undefined)}>Discuss my portal needs</a><p className="ea-muted">General discovery inquiry. No account, checkout or portal activation.</p></div></section><Footer/></main>;
}
