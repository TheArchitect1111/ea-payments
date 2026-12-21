import { bricksInquiryPreview } from '@/lib/ea-storefront/inquiry-scope';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (bricksInquiryPreview() || process.env.VERCEL_ENV === 'production') {
    return new Response('Not found', { status: 404 });
  }

  const html = await readFile(
    path.join(process.cwd(), 'design-baselines/ea-storefront-v1.html'),
    'utf8'
  );

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "sandbox allow-scripts; form-action 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"
    }
  });
}
