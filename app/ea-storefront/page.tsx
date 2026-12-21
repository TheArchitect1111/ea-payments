import { bricksInquiryPreview } from '@/lib/ea-storefront/inquiry-scope';
import Link from 'next/link';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function StorefrontPage() {
  if (bricksInquiryPreview() || process.env.VERCEL_ENV === 'production') notFound();

  return (
    <div>
      <nav style={{padding:16}}>
        <Link href="/ea-storefront/catalog">Browse all EA offerings</Link>
      </nav>
    <iframe
      title="Efficiency Architects Storefront"
      src="/api/ea-storefront/design"
      sandbox="allow-scripts"
      style={{width:'100%', height:'100dvh', border:0}}
    />
    </div>
  );
}
