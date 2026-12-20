import { notFound } from 'next/navigation';
import { paymentRelease } from '@/lib/run6/payment-identity';
import SignIn from './sign-in';
export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default function Page() {
  if (!paymentRelease()) notFound();
  return <main style={{maxWidth:520,margin:'auto',padding:24}}>
    <h1>EA sandbox payment operator</h1>
    <p>Existing synthetic test account only. Password and email verification are required. This does not create a customer portal session, authorize a payment, or grant owner privileges.</p>
    <SignIn />
  </main>;
}
