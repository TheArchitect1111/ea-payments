import { NextResponse } from 'next/server';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function check() {
  try {
    const store = await factoryPreviewStoreFromEnvironment();
    await store.close();
    return { ready: true, check: 'factory-preview-storage' };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? '';
    const phase = /CERT|TLS/.test(code) ? 'tls'
      : code === '28P01' || code === '28000' ? 'database-authentication'
      : ['ENETUNREACH', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND'].includes(code) ? 'network'
      : 'storage-readiness';
    return { ready: false, check: 'factory-preview-storage', phase };
  }
}

let pending: ReturnType<typeof check> | undefined;

export async function GET() {
  if (!isFactoryPreviewStorageEnabled()) {
    return NextResponse.json({ ready: false }, { status: 404 });
  }
  pending ??= check().finally(() => { pending = undefined; });
  const result = await pending;
  return NextResponse.json(result, {
    status: result.ready ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
