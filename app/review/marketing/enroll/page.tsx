import MarketingReviewerEnrollmentForm from './MarketingReviewerEnrollmentForm';

export default async function MarketingReviewerEnrollPage({
  searchParams,
}: {
  searchParams: Promise<{ invitation?: string }>;
}) {
  const { invitation } = await searchParams;
  return <MarketingReviewerEnrollmentForm invitation={invitation ?? ''} />;
}
