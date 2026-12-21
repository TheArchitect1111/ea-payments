import { inquiryContext } from '@/lib/ea-storefront/customer-journey';
import { getStorefrontProduct } from '@/lib/ea-storefront/catalog';
import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import { inquiryOfferingAllowed } from '@/lib/ea-storefront/inquiry-scope';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import ContactForm from './ContactForm';
import { buildStudioPlan } from '@/lib/studio/production';
import './premium-contact.css';

export const metadata = {
  title: 'Contact — Efficiency Architects',
  description: 'Contact Efficiency Architects for a discovery conversation, assessment support, or partnership inquiry.',
};

export default async function ContactPage({searchParams}:{searchParams:Promise<{offering?:string;goal?:string}>}) {
  const params = await searchParams;
  const slug = params.offering;
  const marketing = await marketingEnabled();
  if (marketing && slug !== undefined && !inquiryOfferingAllowed(slug)) notFound();
  const product = marketing && inquiryOfferingAllowed(slug) ? getStorefrontProduct(slug) : null;
  const context = marketing ? inquiryContext(params.goal,slug) : {message:''};
  if (marketing) {
    // Draft composition: existing approved storefront assets and Studio plan.
    // READY_TO_RENDER is not approval or independent premium certification.
    const imageSlug=product?.slug==='websites'?'websites':'qr';
    const assets = [
      {id:'ea-logo',kind:'logo' as const,url:'/ea-logo.png',label:'Efficiency Architects',approved:true},
      {id:'ea-connection',kind:'photo' as const,url:'/ea-outcomes/'+imageSlug+'.jpg',label: imageSlug==='websites'?'Illustrative business owner using a responsive website':'Illustrative business professionals connecting in a modern workspace',approved:true},
    ];
    const plan = buildStudioPlan({
      title:'EA relationship-first contact experience',
      projectType:'website',
      requestedDirection:'luxury-editorial',
      audience:'People and business owners exploring EA offerings',
      referenceSignals:['Approved EA storefront: bright canvas, blue action color, documentary outcome imagery','Editorial hierarchy and intimate relationship-first invitation'],
      facts:['QR and website services inquiries','Contact inquiries are sent to EA for follow-up'],
      assets,
      outputs:['desktop','mobile'],
      nonNegotiables:['Preserve inquiry form and offering context','No checkout','Do not collect sensitive data'],
    });
    if (plan.status === 'READY_TO_RENDER') return (
      <main className="ea-contact-premium ea-contact-studio" data-studio-direction={plan.direction} data-review="pending">
        <style>{`
          .ea-contact-studio{--contact-blue:#1858ba;--contact-ink:#17243a;--contact-muted:#42566c;background:#fff;color:var(--contact-ink)}
          .ea-contact-studio .studio-wrap{width:min(1120px,calc(100% - 40px));margin-inline:auto}
          .ea-contact-studio .studio-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid #e4eaf2}
          .ea-contact-studio .studio-brand{display:flex;align-items:center;gap:10px;font-weight:750;color:var(--contact-ink);text-decoration:none}
          .ea-contact-studio .studio-brand img{width:56px;height:56px;object-fit:contain;position:static;flex-shrink:0}
          .ea-contact-studio .studio-back{font-weight:700;font-size:14px}
          .ea-contact-studio .studio-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,5vw,72px);padding-block:48px 64px;align-items:start}
          .ea-contact-studio .studio-intro{padding-top:12px}
          .ea-contact-studio .studio-kicker{font-size:12px;font-weight:750;letter-spacing:.12em;text-transform:uppercase;color:var(--contact-blue);margin:0 0 12px}
          .ea-contact-studio h1{font-size:clamp(40px,5vw,65px);letter-spacing:-.055em;line-height:1.04;margin:0 0 18px}
          .ea-contact-studio h1 span{display:block;color:var(--contact-blue)}
          .ea-contact-studio .studio-lead{font-size:18px;line-height:1.55;color:var(--contact-muted);margin:0 0 24px;max-width:40ch}
          .ea-contact-studio .studio-visual{margin:0;overflow:hidden;border-radius:16px;background:#eef5ff}
          .ea-contact-studio .studio-visual img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}
          .ea-contact-studio .studio-caption{padding:12px 16px;font-size:14px;color:var(--contact-muted);line-height:1.5}
          .ea-contact-studio .studio-links{display:flex;gap:16px;flex-wrap:wrap;padding-block:20px;font-size:14px;font-weight:700}
          .ea-contact-studio .studio-form{min-width:0;background:#f4f8fd;border:1px solid #dce5ef;border-radius:20px;padding:24px}
          .ea-contact-studio .studio-form h2{font-size:25px;letter-spacing:-.025em;margin:0 0 5px}
          .ea-contact-studio .studio-note{font-size:14px;line-height:1.5;color:var(--contact-muted);margin:0 0 20px}
          .ea-contact-studio .studio-form .pl-contact-form,.ea-contact-studio .studio-form .pl-contact-success{background:transparent;border:0;box-shadow:none;padding:0;border-radius:0;gap:14px}
          .ea-contact-studio .studio-form label{gap:6px}
          .ea-contact-studio .studio-form input,.ea-contact-studio .studio-form select,.ea-contact-studio .studio-form textarea{background:#fff;padding:10px 12px;min-height:44px}
          .ea-contact-studio .studio-form textarea{min-height:96px}
          .ea-contact-studio .studio-form .pl-contact-alt{margin:0}
          @media(max-width:760px){
            .ea-contact-studio .studio-wrap{width:calc(100% - 32px)}
            .ea-contact-studio .studio-nav{padding:8px 0}
            .ea-contact-studio .studio-brand{font-size:13px}
            .ea-contact-studio .studio-brand img{width:42px;height:42px}
            .ea-contact-studio .studio-back{font-size:12px}
            .ea-contact-studio .studio-layout{grid-template-columns:minmax(0,1fr);gap:18px;padding-block:24px 32px}
            .ea-contact-studio .studio-intro{display:contents}
            .ea-contact-studio .studio-heading{grid-row:1}
            .ea-contact-studio .studio-form{grid-row:2;padding:18px 16px;border-radius:14px}
            .ea-contact-studio .studio-visual{grid-row:3}
            .ea-contact-studio .studio-links{grid-row:4;padding:0}
            .ea-contact-studio h1{font-size:clamp(36px,9vw,48px);margin-bottom:10px}
            .ea-contact-studio .studio-lead{font-size:16px;margin-bottom:0}
          }
        `}</style>
        <header className="studio-wrap studio-nav">
          <Link href="/ea-storefront/launch" className="studio-brand" aria-label="Efficiency Architects storefront">
            <img src={assets[0].url} alt="" width={56} height={56}/><span>Efficiency Architects</span>
          </Link>
          <Link className="studio-back" href="/ea-storefront/launch#find-my-solution">Change my goal</Link>
        </header>
        <div className="studio-wrap studio-layout">
          <section className="studio-intro">
            <div className="studio-heading">
              <p className="studio-kicker">Live YOUR Life™</p>
              <h1>Tell us your vision.<span>Let's talk.</span></h1>
              <p className="studio-lead">{product?<>Interested in <strong>{product.title}</strong>? Tell us what you want to accomplish.</>:'You don’t need to have everything figured out. Tell us what you want to accomplish.'}</p>
            </div>
            <figure className="studio-visual">
              <img src={assets[1].url} alt={assets[1].label} width={640} height={400}/>
              <figcaption className="studio-caption">Your goals come first. We can discuss the right solution together.</figcaption>
            </figure>
            <nav className="studio-links" aria-label="Other ways to connect">
              <Link href="/ea-storefront/launch#how-it-works">See how it works</Link>
              <Link href="/ea-storefront/launch#offerings">Explore current services</Link>
            </nav>
          </section>
          <section className="studio-form" aria-labelledby="studio-form-title">
            <h2 id="studio-form-title">Start a conversation</h2>
            <p className="studio-note">Share a little about your goals. We will discuss scope and pricing before any commitment. Please leave out sensitive information and private files.</p>
            <ContactForm key={product?.slug+'|'+context.message} offering={product?.slug} initialMessage={context.message} marketing/>
          </section>
        </div>
      </main>
    );
  }
  return (
    <main className="ea-contact-premium">
      <header className="pl-nav pl-nav-light">
        <Link href="/" className="pl-brand" aria-label="Efficiency Architects home">
          <img src="/ea-logo.png" width={54} height={54} alt="" style={{borderRadius:0}} />
          <span>Efficiency Architects</span>
        </Link>
        <Link href="/assessment" className="pl-nav-link">
          Assessment
        </Link>
      </header>
      <section className="pl-contact-shell">
        <p className="pl-kicker" style={{color:'#24518c'}}>Contact Us</p>
        <h1>Start with a conversation.</h1>
        <p className="pl-contact-lead">
          {product ? <>Tell us your goals for <strong>{product.title}</strong>. Leave out sensitive information and private files. <Link style={{textDecoration:'underline'}} href={'/ea-storefront/product/'+product.slug}>Back to details</Link></> : 'Tell us what you want to accomplish and how we can help.'}
        </p>
        <div className="pl-contact-grid">
          <ContactForm key={product?.slug} offering={product?.slug} />
          <aside className="pl-contact-aside">
            <h2>Other ways to connect</h2>
            <ul>
              <li>
                <strong>Discovery call</strong>
                <span>Share your context in the form and we will schedule time together.</span>
              </li>
              <li>
                <strong>Operational MRI&trade;</strong>
                <Link href="/assessment">Begin the assessment →</Link>
              </li>
              <li>
                <strong>Client stories</strong>
                <Link href="/story/selena">See a transformation story →</Link>
              </li>
            </ul>
          </aside>
        </div>
      </section>
    </main>
  );
}
