import {notFound} from 'next/navigation';
import {marketingEnabled} from '@/lib/ea-storefront/marketing';
import {inquiryOfferingAllowed} from '@/lib/ea-storefront/inquiry-scope';
import {CustomerSolutionDetail} from '../../launch/CustomerJourney';
export default async function ProductPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 if(!await marketingEnabled()||!inquiryOfferingAllowed(slug))notFound();
 return <CustomerSolutionDetail offering={slug}/>;
}
