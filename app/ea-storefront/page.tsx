import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function StorefrontPage() {
  if (process.env.VERCEL_ENV === 'production') notFound();

  return (
    <iframe
      title="Efficiency Architects Storefront"
      src="/api/ea-storefront/design"
      sandbox="allow-scripts"
      style={{width:'100%', height:'100dvh', border:0}}
    />
  );
}
