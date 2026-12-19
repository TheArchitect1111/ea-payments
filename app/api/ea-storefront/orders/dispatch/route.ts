import { NextRequest, after } from 'next/server';
import { processOrder, processWithRetries } from '@/lib/ea-storefront/process-order';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const result = await processOrder(req, body?.orderId, body?.preview === true);
  if (result.status === 503 && !body?.preview)
    after(async () => {
      await processWithRetries(req, body?.orderId);
    });
  return result;
}
