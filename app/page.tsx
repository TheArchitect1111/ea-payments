import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import Storefront from './ea-storefront/launch/page';
import LiveYourLifeExperience from '@/app/components/experience/LiveYourLifeExperience';
import './live-your-life/live-your-life.css';

export default async function HomePage() {
  if (await marketingEnabled()) return <Storefront />;
  return <LiveYourLifeExperience />;
}
