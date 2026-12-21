import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import { inquiryOfferingAllowed, inquiryCopy } from '@/lib/ea-storefront/inquiry-scope';
import { intakeRequirements } from '@/lib/ea-storefront/intake-requirements';
import OfferingIntake from '../OfferingIntake';
import GuidedIntakeDraft from '../GuidedIntakeDraft';
import { resolveOfferingWorkflow } from '@/lib/ea-storefront/workflow';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStorefrontProduct } from '@/lib/ea-storefront/catalog';

export const dynamic = 'force-dynamic';

export default async function ProductPage({
  params
}: {
  params: Promise<{slug:string}>
}) {
  const marketing = await marketingEnabled();
  if (!marketing && process.env.VERCEL_ENV === 'production') notFound();

  const { slug } = await params;
  if (marketing && !inquiryOfferingAllowed(slug)) notFound();
  const product = getStorefrontProduct(slug);

  if (!product) notFound();
  const brief = intakeRequirements(slug);
  const copy = marketing && inquiryOfferingAllowed(slug) ? inquiryCopy(slug) : product;
  const browse = marketing || process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217';

  return (
    <main className="ea-product-detail" style={{maxWidth:900,margin:'auto',padding:'clamp(16px,4vw,32px)',color:'#17243a',background:'#fff',minHeight:'100vh'}}>
      <style>{'.ea-product-detail{line-height:1.6;overflow-wrap:anywhere}.ea-product-detail h1{font-size:2rem;font-weight:750;margin:1em 0 .25em}.ea-product-detail h2{font-size:1.3rem;font-weight:700;margin-top:1em}.ea-product-detail ul{list-style:disc;padding-left:1.4em}.ea-product-detail a,.ea-product-detail summary{display:inline-block;color:#1858ba;text-decoration:underline;padding:12px 0;cursor:pointer}.ea-product-detail summary{display:list-item}'}</style>
      <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
        <Link href={browse ? '/ea-storefront/launch' : '/ea-storefront'} style={{display:'flex',gap:10,alignItems:'center',textDecoration:'none',fontWeight:700,color:'#17243a'}}>
          <img src="/ea-logo.png" alt="" width={54} height={54} style={{objectFit:'contain'}}/>
          Efficiency Architects
        </Link>
        <Link href={browse ? '/ea-storefront/launch#offerings' : '/ea-storefront'}>Explore all offerings</Link>
      </header>
      <h1>{product.title}</h1>
      <p>{copy.desc}</p>
      <p>{marketing ? 'Ask about availability' : product.approvedPrice?.mode==='fixed' ? '</p>
      <h2>Who it is for</h2>
      <p>{product.who}</p>
      <h2>What is included</h2>
      <ul>
        {copy.includes.map(item => <li key={item}>{item}</li>)}
      </ul>
      <h2>What we need from you</h2>
      <ul>
        {product.inputs.map(item => <li key={item}>{item}</li>)}
      </ul>
      <h2>What you receive</h2>
      <p>{copy.delivery}</p>
      {marketing ? <section>
        {brief && <details><summary>Prepare for your consultation</summary>
          <ul>{brief.questions.map(q=><li key={q}>{q}</li>)}</ul>
          <p>Keep files and sensitive details private until you receive secure intake instructions.</p>
        </details>}
        <p><Link href={'/contact?offering='+slug}>Discuss this offering</Link></p>
        <p>We’ll confirm scope and availability before any order. No payment is collected here.</p>
      </section> : process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217' && slug!=='qr' ? <>
        <GuidedIntakeDraft slug={slug} title={product.title}/>
        {resolveOfferingWorkflow(slug) && <details style={{marginTop:24}}><summary>Existing limited manufacturing rehearsal (authorized testing only)</summary><p>This separate rehearsal accepts the older inputs and one image. It does not use the detailed draft or its files.</p><OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/></details>}
      </> : resolveOfferingWorkflow(slug) && <OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/>}
      {!marketing && slug==='qr' && <p><Link href="/qr-studio">Open QR Studio for named downloads</Link></p>}
      {process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/dual-launch-integration-20261215' && !['qr','digital-card'].includes(slug) && <p><Link href={'/ea-storefront/product/'+slug+'/sandbox'}>Authorized sandbox checkout</Link></p>}
      {!marketing && <p>Preview only. Purchasing has not been activated.</p>}
    </main>
  );
}
+product.price+' USD' : product.price}</p>
      <h2>Who it is for</h2>
      <p>{product.who}</p>
      <h2>What is included</h2>
      <ul>
        {product.includes.map(item => <li key={item}>{item}</li>)}
      </ul>
      <h2>What we need from you</h2>
      <ul>
        {product.inputs.map(item => <li key={item}>{item}</li>)}
      </ul>
      <h2>What you receive</h2>
      <p>{product.delivery}</p>
      {marketing ? <section>
        {brief && <details><summary>Prepare for your consultation</summary>
          <ul>{brief.questions.map(q=><li key={q}>{q}</li>)}</ul>
          <p>Keep files and sensitive details private until you receive secure intake instructions.</p>
        </details>}
        <p><Link href={'/contact?offering='+slug}>Discuss this offering</Link></p>
        <p>We’ll confirm scope and availability before any order. No payment is collected here.</p>
      </section> : process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217' && slug!=='qr' ? <>
        <GuidedIntakeDraft slug={slug} title={product.title}/>
        {resolveOfferingWorkflow(slug) && <details style={{marginTop:24}}><summary>Existing limited manufacturing rehearsal (authorized testing only)</summary><p>This separate rehearsal accepts the older inputs and one image. It does not use the detailed draft or its files.</p><OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/></details>}
      </> : resolveOfferingWorkflow(slug) && <OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/>}
      {!marketing && slug==='qr' && <p><Link href="/qr-studio">Open QR Studio for named downloads</Link></p>}
      {process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/dual-launch-integration-20261215' && !['qr','digital-card'].includes(slug) && <p><Link href={'/ea-storefront/product/'+slug+'/sandbox'}>Authorized sandbox checkout</Link></p>}
      {!marketing && <p>Preview only. Purchasing has not been activated.</p>}
    </main>
  );
}
