import { bricksInquiryPreview } from '@/lib/ea-storefront/inquiry-scope';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStorefrontFamilies } from '@/lib/ea-storefront/catalog';

export const dynamic = 'force-dynamic';

export default function CatalogPage() {
  if (bricksInquiryPreview() || process.env.VERCEL_ENV === 'production') notFound();

  return (
    <main style={{
      background:'#f7faff',
      color:'#17243a',
      minHeight:'100vh',
      padding:'40px 24px'
    }}>
      <div style={{maxWidth:1200,margin:'auto'}}>
        <Link href="/ea-storefront">Efficiency Architects</Link>
        <h1>Explore EA offerings</h1>
        <p>Find the right solution for your business, career or life.</p>
        <div style={{
          display:'grid',
          gridTemplateColumns:'repeat(auto-fit,minmax(250px,1fr))',
          gap:24
        }}>
          {getStorefrontFamilies().map(family => (
            <article key={family.id} style={{
              background:'white',
              padding:28,
              borderRadius:20,
              border:'1px solid #dce5ef'
            }}>
              <h2>{family.name}</h2>
              <h3>{family.title}</h3>
              <p>{family.desc}</p>
              <Link href={'/ea-storefront/family/'+family.id}>
                Explore offerings
              </Link>
            </article>
          ))}
        </div>
        <p>Preview catalog. Commercial activation pending certification.</p>
      </div>
    </main>
  );
}
