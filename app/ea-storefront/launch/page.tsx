import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import CustomerJourney from './CustomerJourney';
export default async function LaunchPage(){
 if(!await marketingEnabled())notFound();
 return <CustomerJourney/>;
}
