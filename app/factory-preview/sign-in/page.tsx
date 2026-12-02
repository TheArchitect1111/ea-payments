import { notFound } from 'next/navigation';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import PreviewSignIn from './sign-in-form';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  if (!isFactoryPreviewStorageEnabled()) notFound();
  const { mode } = await searchParams;
  return <PreviewSignIn realm={mode === 'client' ? 'client' : 'admin'} />;
}
