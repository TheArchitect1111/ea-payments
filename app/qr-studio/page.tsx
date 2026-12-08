import {notFound} from 'next/navigation';
import QrGenerator from '../admin/qr-generator/QrGenerator';
export const dynamic='force-dynamic';
export default function QrStudio(){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/agent-manager-run2-20261208')notFound();
 return <QrGenerator staticOnly/>;
}
