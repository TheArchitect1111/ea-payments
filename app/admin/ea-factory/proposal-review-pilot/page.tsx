import { notFound } from 'next/navigation';
import { isClientFirstReleasePilot } from '@/lib/discovery/proposal-release-pilot';
import ProposalReviewPilot from './ProposalReviewPilot';

export const dynamic = 'force-dynamic';

export default function Page() {
  if (process.env.EA_FACTORY_PREVIEW_STORAGE !== '1' || !isClientFirstReleasePilot({
    VERCEL_ENV: process.env.VERCEL_ENV, VERCEL_GIT_COMMIT_REF: process.env.VERCEL_GIT_COMMIT_REF,
  })) notFound();
  return <main style={{ maxWidth: 760, margin: 'auto', padding: 20 }}>
    <h1>Proposal review rehearsal</h1>
    <p>Protected Preview only. Uses an example proposal, not a client’s record. Nothing is sent, published, or billed.</p>
    <ProposalReviewPilot />
  </main>;
}
