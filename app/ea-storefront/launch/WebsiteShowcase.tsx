import {inquiryHref} from '@/lib/ea-storefront/customer-journey';
export const studioWebsiteSamples=[
 {id:'shop',brand:'Willow Studio',industry:'Retail & small business',headline:'Gifts worth giving.',image:'/ea-outcomes/business-launch-kit.jpg',alt:'Shop owner showing her branded packaging',layout:'shop',action:'Shop the collection'},
 {id:'consultant',brand:'Jordan Advisory',industry:'Professional services',headline:'Find clarity. Move forward.',image:'/home/ch7-consultant.jpg',alt:'Business consultant leading a client discussion',layout:'consultant',action:'Explore our services'},
 {id:'trainer',brand:'Next Chapter Learning',industry:'Training & education',headline:'Make your next breakthrough.',image:'/ea-outcomes/presentations.jpg',alt:'Trainer presenting to colleagues',layout:'trainer',action:'View workshops'}
] as const;
export function WebsiteShowcase({heading=true}:{heading?:boolean}){return <section className="ea-website-showcase" aria-label="Three interactive sample websites">
 {heading&&<><h2>Picture your business online.</h2><p className="ea-intro">Three different businesses. Three different styles. Open a website and try it for yourself.</p></>}
 <div className="ea-website-portfolio">{studioWebsiteSamples.map(s=><article key={s.id} className="ea-portfolio-entry" data-sample-site={s.id}>
 <a className={'ea-portfolio-preview ea-preview-'+s.layout} href={'/ea-storefront/experience/website/'+s.id} aria-label={'Open '+s.brand+' sample website'}>
 <div className="ea-portfolio-browser"><span aria-hidden="true">● ● ●</span><span>Website sample</span></div>
 <div className="ea-portfolio-nav"><strong>{s.brand}</strong><span>{s.id==='shop'?'Collection':s.id==='trainer'?'Workshops':'Services'}</span></div>
 <div className="ea-portfolio-hero"><img src={s.image} alt={s.alt} width={640} height={400} loading="lazy"/><div><strong>{s.headline}</strong><span className="ea-portfolio-action">{s.action}</span></div></div>
 </a><div className="ea-portfolio-meta"><div><strong>{s.brand}</strong><small>{s.industry}</small></div><a href={'/ea-storefront/experience/website/'+s.id}>Visit site <span aria-hidden="true">↗</span></a></div>
 </article>)}</div>
 <p className="ea-samples-note">Fictional businesses built for demonstration. No real purchases or bookings.</p>
 <a className="ea-primary" href={inquiryHref('start','websites')}>Let's build your website</a>
 </section>;}
