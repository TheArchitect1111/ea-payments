import { notFound } from 'next/navigation';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import PreviewSignIn from './sign-in-form';

export const dynamic = 'force-dynamic';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string | string[] }>;
}) {
  if (!isFactoryPreviewStorageEnabled()) notFound();
  const { mode, next } = await searchParams;
  const safeNext = mode === 'client' && typeof next === 'string' &&
    /^\/factory-preview\/delivery\/[a-z0-9][a-z0-9-]{1,62}\/proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(next)
    ? next
    : undefined;
  return <PreviewSignIn realm={mode === 'client' ? 'client' : 'admin'} next={safeNext} />;
}
