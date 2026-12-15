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
    <main style={{maxWidth:900,margin:'auto',padding:32}}>
      <Link href="/ea-storefront">Explore EA</Link>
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
      <button disabled>Not yet available</button>
      <p>Preview only. Purchasing has not been activated.</p>
    </main>
  );
}
