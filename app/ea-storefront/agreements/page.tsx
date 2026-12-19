import {notFound} from 'next/navigation';
import AgreementList from './AgreementList';

export const dynamic = 'force-dynamic';

export default function Page() {
  if (process.env.VERCEL_ENV === 'production') notFound();
  return <AgreementList/>;
}
