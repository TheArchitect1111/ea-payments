import { notFound } from 'next/navigation';
import QrGenerator from './QrGenerator';

export const dynamic = 'force-dynamic';

export default function BrandedQrPreview() {
  if (process.env.VERCEL_ENV !== 'preview' && process.env.NODE_ENV !== 'development') notFound();
  return <QrGenerator />;
}
