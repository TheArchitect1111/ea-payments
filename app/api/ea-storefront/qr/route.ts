import { bricksInquiryPreview } from '@/lib/ea-storefront/inquiry-scope';
import { NextRequest } from 'next/server';
import {
  renderConnectQrPng,
  renderConnectQrSvg
} from '@/lib/connect-qr-render';

export const dynamic = 'force-dynamic';

export async function GET(req:NextRequest) {
  if (bricksInquiryPreview() || process.env.VERCEL_ENV === 'production')
    return new Response('Not found',{status:404});

  const raw = req.nextUrl.searchParams.get('url') || '';
  let url:URL;

  try {
    if (!raw || raw.length > 1500) throw new Error();
    url = new URL(raw);
    if (!['http:','https:'].includes(url.protocol) ||
        url.username || url.password) throw new Error();
  } catch {
    return Response.json({error:'Invalid website URL'},{status:400});
  }

  const format = req.nextUrl.searchParams.get('format') === 'svg'
    ? 'svg' : 'png';

  try {
    const body = format === 'svg'
      ? await renderConnectQrSvg(url.href,'EA Connect')
      : new Uint8Array(await renderConnectQrPng(url.href));

    return new Response(body,{
      headers:{
        'Content-Type':format === 'svg'
          ? 'image/svg+xml' : 'image/png',
        'Content-Disposition':'attachment; filename="ea-connect-qr.'+format+'"',
        'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; sandbox"
      }
    });
  } catch {
    return Response.json({error:'QR rendering unavailable'},{status:503});
  }
}
