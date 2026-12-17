import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { getStorefrontFamilies, getStorefrontProducts } from '@/lib/ea-storefront/catalog';
import { SUPPORT_EMAIL } from '@/lib/landing-visuals';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const metadata = { title: 'Efficiency Architects | Explore our offerings', robots: { index: false, follow: false } };
const BRANCH = 'ea/public-storefront-launch-preview-20261217';

type Asset = { src: string; alt: string };
async function approvedImages(): Promise<Record<string, Asset>> {
  const html = await readFile(path.join(process.cwd(), 'design-baselines/ea-storefront-v1.html'), 'utf8');
  const line = html.split('\n').find(line => line.startsWith('const outcomeAssets='));
  if (!line?.endsWith(';')) throw new Error('Approved storefront images unavailable');
  const assets = JSON.parse(line.slice('const outcomeAssets='.length, -1)) as Record<string, Asset>;
  for (const product of getStorefrontProducts()) {
    const asset = assets[product.slug];
    if (!asset || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(asset.src) || !asset.alt)
      throw new Error('Approved offering image missing');
  }
  return assets;
}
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
  // This review candidate cannot be served in production or on another branch.
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_TARGET_ENV === 'production' ||
      process.env.VERCEL_GIT_COMMIT_REF !== BRANCH) notFound();
  const families = getStorefrontFamilies();
  const products = getStorefrontProducts();
  const images = await approvedImages();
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
        .ea-public-launch .hero{padding:64px 0;background:radial-gradient(ellipse at 85% 10%,#d4edf6,transparent 55%),linear-gradient(135deg,#f3f6ff,#fff)}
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
        .ea-public-launch .tile img{width:100%;aspect-ratio:16/10;object-fit:cover;background:#edf2f8}
        .ea-public-launch .tilebody{padding:23px;display:flex;flex-direction:column;flex:1}
        .ea-public-launch .price{font-size:20px;font-weight:700;color:#1858ba;margin:8px 0}
        .ea-public-launch details{margin:10px 0 20px;color:#34495f}
        .ea-public-launch summary{cursor:pointer;font-weight:700;color:#1d4d8c}
        .ea-public-launch .tile .cta{margin-top:auto}
        .ea-public-launch .small{font-size:13px;color:#526679}
        .ea-public-launch footer{padding:34px 0;background:#f4f8fd}
        @media(max-width:600px){.ea-public-launch .hero{padding:36px 0}.ea-public-launch section.family{padding:30px 0}.ea-public-launch .nav img{width:128px}.ea-public-launch .tilebody{padding:18px}}
      `}</style>
      <div className="notice">Launch review preview. No orders, payments or automatic delivery are enabled.</div>
      <header className="wrap nav">
        <img src="/ea-logo.png" alt="Efficiency Architects" />
        <a className="secondary" href="#offerings">Explore all offerings</a>
      </header>
      <section className="hero">
        <div className="wrap">
          <div className="label">Efficiency Architects · Live YOUR Life</div>
          <h1>Make more possible.</h1>
          <p className="lead">Build your business, advance your career, simplify your work and celebrate your life. Explore 22 digital offerings designed around what matters to you.</p>
          <a className="cta" href="#offerings">Find your solution</a>
          <p className="small">Introductory pricing for review. Availability and final scope are confirmed before any purchase.</p>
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
                  <img src={images[p.slug].src} alt={images[p.slug].alt} loading="lazy" />
                  <div className="tilebody">
                    <h3>{p.title}</h3><p>{p.desc}</p>
                    <p className="price">{priceLabel(p)}</p>
                    <details>
                      <summary>What you receive</summary>
                      <ul>{p.includes.map(item => <li key={item}>{item}</li>)}</ul>
                      <p>{p.delivery}</p>
                      <p className="small">Designed for: {p.who}.</p>
                    </details>
                    <a className="cta" href={inquiry(p.title)} aria-label={'Draft an inquiry about '+p.title}>Ask about this offering</a>
                    <p className="small">Opens an email draft. Nothing is sent automatically.</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      <footer><div className="wrap"><h2>Start with what matters to you.</h2>
        <p>Not sure which offering fits? Tell us what you want to accomplish.</p>
        <a className="cta" href={inquiry('finding the right EA solution')}>Draft a general inquiry</a>
        <p className="small">© Efficiency Architects. Preview only. No live checkout or fulfillment.</p>
      </div></footer>
    </main>
  );
}
