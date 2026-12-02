import { NextResponse } from 'next/server';
import { tarrisConfig } from '@/src/clients/tarris/chassis.config';

export async function GET(_request: Request, context: { params: Promise<{ client: string }> }) {
  if (process.env.VERCEL_ENV !== 'preview' &&
      !(process.env.VERCEL_ENV === undefined && process.env.NODE_ENV === 'development')) {
    return NextResponse.json({ error: 'Not available' }, { status: 404 });
  }
  const { client } = await context.params;
  if (client !== 'tarris') return NextResponse.json({ error: 'Unknown client' }, { status: 404 });
  const [offer, cents] = Object.entries(tarrisConfig.prices)[0] ?? [];
  const headers = { 'Cache-Control': 'no-store' };
  if (!offer || !Number.isSafeInteger(cents) || cents <= 0) {
    return NextResponse.json({ error: 'TB3 contract price unavailable' }, { status: 503, headers });
  }
  const reference = `tb3-preview-${offer}`;
  return NextResponse.json({
    verificationType: 'CONTRACT ONLY',
    productionEligible: false,
    client,
    cents,
    portal: '/tarris/future',
    payment: { sessionId: reference, entitlement: `${reference}-modeled` },
    delivery: {
      successPage: 'Modeled payment confirmation',
      accessLink: 'Modeled learning access',
      emailId: `${reference}-email`,
      receiptPdf: `${reference}-receipt.pdf`,
      nextSteps: 'No payment, email, PDF or entitlement was created.',
    },
  }, { headers });
}
