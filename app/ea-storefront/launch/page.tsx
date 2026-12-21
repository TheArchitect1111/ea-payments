import CustomerJourney from './CustomerJourney';
import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import { inquiryOfferingAllowed, inquiryCopy } from '@/lib/ea-storefront/inquiry-scope';
import alt from '@/config/ea-storefront-image-alt.json';
import { notFound } from 'next/navigation';
import { getStorefrontFamilies, getStorefrontProducts } from '@/lib/ea-storefront/catalog';
import { SUPPORT_EMAIL } from '@/lib/landing-visuals';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'Efficiency Architects | Explore our offerings', robots: { index: false, follow: false } };
const BRANCH = 'ea/public-storefront-launch-preview-20261217';

function priceLabel(product: ReturnType<typeof getStorefrontProducts>[number]) {
  const price = product.approvedPrice;
  if (!price) return 'Price to be confirmed';
  if (price.mode === 'quote') return 'Custom quote';
  if (price.mode === 'free') return 'Free at launch';
  return typeof price.amountCents === 'number'
    ? new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', maximumFractionDigits:0, minimumFractionDigits:0}).format(price.amountCents / 100)
    : 'Price to be confirmed';
}
function inquiry(title: string) {
  return 'mailto:' + SUPPORT_EMAIL + '?subject=' + encodeURIComponent('EA inquiry: ' + title)
    + '&body=' + encodeURIComponent('Hello EA,\n\nI am interested in ' + title + '. Please let me know the next steps and availability.\n\nName: \nBusiness (optional): \n');
}

export default async function LaunchPreview() {
  const marketing = await marketingEnabled();
  if (!marketing && (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_TARGET_ENV === 'production' ||
      process.env.VERCEL_GIT_COMMIT_REF !== BRANCH)) notFound();
  if (marketing) return <CustomerJourney />;
  const products = getStorefrontProducts().filter(p => !marketing || inquiryOfferingAllowed(p.slug));
  const families = getStorefrontFamilies().filter(f => products.some(p => p.cats[0] === f.id));
  const images: Record<string,string> = alt;
  return (
    <main className="ea-public-launch">
      <style>{`
        .ea-public-launch{background:#fff;color:#17243a;min-height:100vh;font-family:Arial,sans-serif;line-height:1.55}
        .ea-public-launch *{box-sizing:border-box}
        .ea-public-launch a{color:inherit}
        .ea-public-launch .wrap{width:min(1160px,calc(100% - 40px));margin:auto}
        .ea-public-launch .nav{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px 0}
        .ea-public-launch .nav img{width:154px;height:auto;display:block}
        .ea-public-launch .notice{background:#eef5ff;padding:12px 20px;text-align:center;font-size:13px;color:#264b7f}
        .ea-public-launch .hero{padding:0;background:radial-gradient(ellipse at 80% 5%,#c9e9f2,transparent 48%),radial-gradient(ellipse at 100% 50%,#f8dfc4,transparent 45%),linear-gradient(180deg,#f5f9fd,#fff 96%);overflow:hidden}
        .ea-public-launch .hero-layout{display:grid;grid-template-columns:1fr 1.1fr;align-items:center;min-height:490px}
        .ea-public-launch .hero-copy{padding:54px 30px 54px 0;position:relative;z-index:1}
        .ea-public-launch .hero-visual{width:100%;height:100%;min-height:490px;position:relative;overflow:hidden}
        .ea-public-launch .hero-visual img{width:100%;height:100%;position:absolute;inset:0;object-fit:cover;object-position:center}
        .ea-public-launch .hero-visual img{object-fit:contain}
        .ea-public-launch h1,.ea-public-launch h2,.ea-public-launch h3{font-weight:750}
        .ea-public-launch .hero .lead{margin-bottom:16px}
        .ea-public-launch .hero .small,.ea-public-launch .tile .small{margin-top:12px}
        .ea-public-launch .tile h3{margin-bottom:10px}
        .ea-public-launch footer a:not(.cta){text-decoration:underline}
        .ea-public-launch .hero h1 span{display:block;color:#1858ba}
        .ea-public-launch :focus-visible{outline:3px solid #973b00;outline-offset:4px}
        .ea-public-launch .nav img{object-fit:contain;width:76px;height:76px}
        .ea-public-launch .brand{display:flex;align-items:center;gap:12px;font-weight:750;text-decoration:none;font-size:17px}
        @media(max-width:700px){.ea-public-launch .hero-layout{display:flex;flex-direction:column;width:100%;min-height:0}.ea-public-launch .hero-visual{order:-1;min-height:0;aspect-ratio:1024/614}.ea-public-launch .hero-copy{padding:14px 20px 34px;width:100%}.ea-public-launch .hero-copy h1{font-size:clamp(36px,10vw,52px)}.ea-public-launch .hero .lead{font-size:17px}.ea-public-launch .hero .cta{width:100%}.ea-public-launch .brand{font-size:14px}}
        .ea-public-launch h1{font-size:clamp(38px,6vw,72px);letter-spacing:-.055em;line-height:1.05;margin:12px 0 20px;max-width:800px}
        .ea-public-launch h2{font-size:clamp(28px,4vw,42px);line-height:1.15;letter-spacing:-.04em;margin:0 0 12px}
        .ea-public-launch h3{font-size:22px;line-height:1.25;margin:0 0 10px}
        .ea-public-launch .lead{font-size:20px;max-width:690px;color:#3f546b}
        .ea-public-launch .label{font-size:12px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#285a9e}
        .ea-public-launch .cta{display:inline-block;background:#1858ba;color:#fff;text-decoration:none;padding:13px 18px;border-radius:9px;font-weight:700;text-align:center}
        .ea-public-launch .secondary{display:inline-block;color:#1858ba;font-weight:700;text-decoration:underline;padding:12px 0}
        .ea-public-launch .family-nav{display:flex;gap:9px;flex-wrap:wrap;padding:20px 0}
        .ea-public-launch .family-nav a{padding:8px 13px;border:1px solid #c9d9ec;border-radius:20px;text-decoration:none;font-size:14px;font-weight:650}
        .ea-public-launch section.family{padding:44px 0;border-bottom:1px solid #e4eaf2;scroll-margin-top:20px}
        .ea-public-launch .intro{max-width:690px;color:#42566c}
        .ea-public-launch .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:22px;margin-top:24px}
        .ea-public-launch .tile{border:1px solid #dce5ef;border-radius:18px;overflow:hidden;box-shadow:0 8px 24px #1833590a;display:flex;flex-direction:column}
        .ea-public-launch .tile img{width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;background:#edf2f8}
        .ea-public-launch .tilebody{padding:23px;display:flex;flex-direction:column;flex:1}
        .ea-public-launch .price{font-size:20px;font-weight:700;color:#1858ba;margin:8px 0}
        .ea-public-launch details{margin:10px 0 20px;color:#34495f}
        .ea-public-launch summary{cursor:pointer;font-weight:700;color:#1d4d8c}
        .ea-public-launch .tile .cta{margin-top:auto}
        .ea-public-launch .small{font-size:13px;color:#526679}
        .ea-public-launch footer{padding:34px 0;background:#f4f8fd}
        @media(max-width:600px){.ea-public-launch .hero{padding:0}.ea-public-launch section.family{padding:30px 0}.ea-public-launch .nav img{width:56px;height:56px}.ea-public-launch .tilebody{padding:18px}}
      `}</style>
      {process.env.VERCEL_ENV === 'preview' && <div className="notice">Preview · Inquiries only. No checkout or automatic delivery.</div>}
      <header className="wrap nav">
        <a className="brand" href="#main-storefront" aria-label="Efficiency Architects homepage">
          <img src="/ea-logo.png" alt="" width={76} height={76} />
          <span>Efficiency Architects</span>
        </a>
        <a className="secondary" href="#offerings">Explore all offerings</a>
      </header>
      <section className="hero" id="main-storefront" aria-labelledby="storefront-title">
        <div className="wrap hero-layout">
          <div className="hero-copy">
            <div className="label">Live YOUR Life™</div>
            <h1 id="storefront-title">Build your dreams.<span>Live your life.</span></h1>
            <p className="lead">Reclaim time. Reduce costs. Maximize output. Fuel growth.</p>
            <p className="lead">Build your business, advance your career, simplify your work and celebrate your life. {marketing ? 'Explore QR codes and website services. Ask us about availability.' : 'Explore 22 digital offerings designed around what matters to you.'}</p>
            <a className="cta" href="#offerings">Explore our solutions</a>
            <p className="small">{marketing ? 'Inquiries only. No checkout or automatic delivery.' : 'Introductory prices in USD. Contact us to confirm scope and availability before ordering.'}</p>
          </div>
          <div className="hero-visual">
            <img src="/client-experience/welcome-possibility-strip.png" alt="People from different backgrounds pursuing work, wellness and creative interests" fetchPriority="high" />
          </div>
        </div>
      </section>
      <div className="wrap" id="offerings">
        <nav className="family-nav" aria-label="Offering families">
          {families.map(family => <a key={family.id} href={'#'+family.id}>{family.name}</a>)}
        </nav>
        {families.map(family => (
          <section className="family" id={family.id} key={family.id}>
            <div className="label">{family.name}</div>
            <h2>{family.title}</h2><p className="intro">{family.desc}</p>
            <div className="grid">
              {products.filter(p => p.cats[0] === family.id).map(p => (
                <article className="tile" key={p.slug} id={p.slug}>
                  <img src={'/ea-outcomes/'+p.slug+'.jpg'} alt={images[p.slug]} width={640} height={400} loading="lazy" />
                  <div className="tilebody">
                    <h3>{p.title}</h3><p>{marketing && inquiryOfferingAllowed(p.slug) ? inquiryCopy(p.slug).desc : p.desc}</p>
                    <p className="price">{marketing ? 'Ask about availability' : priceLabel(p)}</p>
                    <details>
                      <summary>What you receive</summary>
                      <ul>{(marketing && inquiryOfferingAllowed(p.slug) ? inquiryCopy(p.slug).includes : p.includes).map(item => <li key={item}>{item}</li>)}</ul>
                      <p>{marketing && inquiryOfferingAllowed(p.slug) ? inquiryCopy(p.slug).delivery : p.delivery}</p>
                      <p className="small">Designed for: {p.who}.</p>
                    </details>
                    <a className="cta" href={'/ea-storefront/product/'+p.slug} aria-label={(p.slug === 'qr' && !marketing ? 'Create your QR code' : 'Explore') + ': ' + p.title}>{p.slug === 'qr' && !marketing ? 'Create your QR code' : 'Explore'}</a>
                    <p className="small">{p.slug==='qr' && !marketing ? 'Static QR code with PNG and SVG downloads.' : 'Review the details and discuss your goals with us.'}</p>
                    <a className="secondary" href={marketing ? '/contact?offering='+p.slug : inquiry(p.title)} aria-label={'Ask a question about '+p.title}>Ask a question</a>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      <footer><div className="wrap"><h2>Start with what matters to you.</h2>
        <p>Not sure which offering fits? Tell us what you want to accomplish.</p>
        <a className="cta" href={marketing ? '/contact' : inquiry('finding the right EA solution')}>{marketing ? 'Tell us what you need' : 'Draft a general inquiry'}</a>
        <p className="small">© Efficiency Architects · <a href="/legal/terms">Terms</a> · <a href="/legal/privacy">Privacy</a> · <a href="/legal/support">Support</a> · <a href={inquiry('general support')}>{SUPPORT_EMAIL}</a></p>
      </div></footer>
    </main>
  );
}
