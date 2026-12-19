import {notFound} from 'next/navigation';
import {isFactoryPreviewStorageEnabled} from '@/lib/factory-synthetic-project-access.mjs';
import Review from './Review';
export const dynamic='force-dynamic';
export default function Page(){
 if(!isFactoryPreviewStorageEnabled()) notFound();
 return <Review/>;
}
