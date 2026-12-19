import { notFound } from 'next/navigation';
import AgreementReview from './AgreementReview';

export const dynamic = 'force-dynamic';

export default async function Page({
  params
}: {params:Promise<{id:string}>}) {
  if (process.env.VERCEL_ENV === 'production') notFound();
  const {id} = await params;
  return <AgreementReview id={id}/>;
}
