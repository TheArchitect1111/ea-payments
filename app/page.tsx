import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import CustomerJourney from './ea-storefront/launch/CustomerJourney';
import LiveYourLifeExperience from '@/app/components/experience/LiveYourLifeExperience';
import './live-your-life/live-your-life.css';

export default async function HomePage() {
  if(await marketingEnabled())return <CustomerJourney/>;
  return <LiveYourLifeExperience />;
}
