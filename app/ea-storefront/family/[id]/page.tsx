import { bricksInquiryPreview } from '@/lib/ea-storefront/inquiry-scope';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStorefrontFamilies } from '@/lib/ea-storefront/catalog';

export const dynamic = 'force-dynamic';

export default async function FamilyPage({
  params
}: {
  params: Promise<{id:string}>
}) {
  if (bricksInquiryPreview() || process.env.VERCEL_ENV === 'production') notFound();

  const { id } = await params;
  const family = getStorefrontFamilies().find(f => f.id === id);

  if (!family) notFound();

  return (
    <main style={{maxWidth:1120,margin:'auto',padding:32}}>
      <Link href="/ea-storefront">Explore EA</Link>
      <h1>{family.name}</h1>
      <h2>{family.title}</h2>
      <p>{family.desc}</p>
      <section style={{
        display:'grid',
        gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',
        gap:20
      }}>
        {family.products.map(product => (
          <article key={product.slug} style={{
            padding:24,
            border:'1px solid #dce3ed',
            borderRadius:16
          }}>
            <h2>{product.title}</h2>
            <p>{product.desc}</p>
            <p>{product.price}</p>
            <Link href={'/ea-storefront/product/'+product.slug}>
              Explore offering
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
