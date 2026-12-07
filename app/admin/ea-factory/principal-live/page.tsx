import {notFound} from 'next/navigation';
import {getAdminPageUser} from '@/lib/admin-page-auth';
import {livePrincipalEnabled} from '@/lib/ea-principal-live-policy';
import {adminCan} from '@/lib/admin-session-guard';
import AdminLogin from '@/app/admin/master/AdminLogin';
import LivePrincipalClient from './LivePrincipalClient';
export const dynamic='force-dynamic';
export default async function Page(){
 if(!livePrincipalEnabled())notFound();
 const admin=await getAdminPageUser();
 if(!admin)return <AdminLogin/>;
 if(!adminCan(admin,'admin:manage'))notFound();
 return <LivePrincipalClient/>;
}
