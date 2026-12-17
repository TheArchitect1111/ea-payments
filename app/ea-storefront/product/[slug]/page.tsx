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
  if (process.env.VERCEL_ENV === 'production') notFound();

  const { slug } = await params;
  const product = getStorefrontProduct(slug);

  if (!product) notFound();

  return (
    <main style={{maxWidth:900,margin:'auto',padding:'clamp(16px,4vw,32px)',color:'#17243a',background:'#fff',minHeight:'100vh'}}>
      <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
        <Link href={process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217' ? '/ea-storefront/launch' : '/ea-storefront'} style={{display:'flex',gap:10,alignItems:'center',textDecoration:'none',fontWeight:700,color:'#17243a'}}>
          <img src="/ea-logo.png" alt="" width={54} height={54} style={{objectFit:'contain'}}/>
          Efficiency Architects
        </Link>
        <Link href={process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217' ? '/ea-storefront/launch#offerings' : '/ea-storefront'}>Explore all offerings</Link>
      </header>
      <h1>{product.title}</h1>
      <p>{product.desc}</p>
      <p>{product.price}</p>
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
      {process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/public-storefront-launch-preview-20261217' && slug!=='qr' ? <>
        <GuidedIntakeDraft slug={slug} title={product.title}/>
        {resolveOfferingWorkflow(slug) && <details style={{marginTop:24}}><summary>Existing limited manufacturing rehearsal (authorized testing only)</summary><p>This separate rehearsal accepts the older inputs and one image. It does not use the detailed draft or its files.</p><OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/></details>}
      </> : resolveOfferingWorkflow(slug) && <OfferingIntake workflow={resolveOfferingWorkflow(slug)!}/>} 
      {slug==='qr' && <p><Link href="/qr-studio">Open QR Studio for named downloads</Link></p>}
      {process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='ea/dual-launch-integration-20261215' && !['qr','digital-card'].includes(slug) && <p><Link href={'/ea-storefront/product/'+slug+'/sandbox'}>Authorized sandbox checkout</Link></p>}
      <p>Preview only. Purchasing has not been activated.</p>
    </main>
  );
}
