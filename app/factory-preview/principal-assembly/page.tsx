import { notFound } from 'next/navigation';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import PrincipalAssemblyClient from './PrincipalAssemblyClient';
export const dynamic = 'force-dynamic';
export default async function PrincipalAssemblyPage({searchParams}:{searchParams:Promise<{projectId?:string|string[]}>}) {
  if (!isFactoryPreviewStorageEnabled() || process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED !== '1') notFound();
  const params=await searchParams;
  const id=typeof params.projectId==='string'&&/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(params.projectId)?params.projectId:'';
  return <PrincipalAssemblyClient initialProjectId={id} />;
}
