import { notFound } from 'next/navigation';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import PrincipalAssemblyClient from './PrincipalAssemblyClient';
export const dynamic = 'force-dynamic';
export default function PrincipalAssemblyPage() {
  if (!isFactoryPreviewStorageEnabled() || process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED !== '1') notFound();
  return <PrincipalAssemblyClient />;
}
