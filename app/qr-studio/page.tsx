import {notFound} from 'next/navigation';
import {headers} from 'next/headers';
import {productAvailable} from '@/lib/ea-agent-qr-launch-scope';
import QrStudio from './QrStudio';
export const dynamic='force-dynamic';
export default async function Page(){
 if(!productAvailable('static-qr',(await headers()).get('host')||''))notFound();
 return <QrStudio/>;
}
