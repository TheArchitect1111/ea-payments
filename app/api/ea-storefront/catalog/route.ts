import { NextResponse } from 'next/server';
import {
  getStorefrontFamilies,
  getStorefrontProducts,
  getStorefrontLaunchStatus
} from '@/lib/ea-storefront/catalog';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (process.env.VERCEL_ENV === 'production') {
    return new NextResponse(null, { status: 404 });
  }

  return NextResponse.json({
    families: getStorefrontFamilies(),
    products: getStorefrontProducts(),
    readiness: getStorefrontLaunchStatus()
  }, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow'
    }
  });
}
