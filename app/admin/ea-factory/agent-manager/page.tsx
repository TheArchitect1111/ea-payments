import {notFound} from 'next/navigation';
import {headers,cookies} from 'next/headers';
import {explicitOwner} from '@/lib/ea-agent-manager-owner';
import {getAdminPageUser} from '@/lib/admin-page-auth';
import {productAvailable} from '@/lib/ea-agent-qr-launch-scope';
import AdminLogin from '@/app/admin/master/AdminLogin';
export const dynamic='force-dynamic';
const repo='https://github.com/TheArchitect1111/ea-central-operations';
const objectives=[
 ['Verify system','Run the registered EA verification and independent QA checks.'],
 ['Build status module','Execute the approved scoped development assignment.'],
 ['Generate verified AI code','Execute the registered constrained AI development and independent QA assignment.'],
];
export default async function Page(){
 if(!productAvailable('agent-manager',(await headers()).get('host')||''))notFound();
 const admin=await getAdminPageUser();
 if(!admin)return <AdminLogin/>;
 if(!explicitOwner((await cookies()).get('ea_admin_session')?.value,process.env.ADMIN_SESSION_SECRET))notFound();
 return <main className="mx-auto max-w-xl space-y-5 p-4 sm:p-6"><h1 className="text-3xl font-semibold">Agent Manager</h1><p>Submit a supported objective to the authorized GitHub owner queue. Workers execute automatically and report evidence.</p><p>Never include credentials or client records. Assignments have no Production release authority.</p>{objectives.map(([title,description])=><section key={title} className="space-y-3 rounded-xl border p-4"><h2 className="text-lg font-medium">{title}</h2><p>{description}</p><a className="block min-h-12 rounded-lg border bg-slate-900 p-3 text-center text-white" href={repo+'/issues/new?title='+encodeURIComponent('[EA Assignment] '+title)+'&body='+encodeURIComponent(description+' Preserve Production.')} rel="noreferrer">Submit objective</a></section>)}<a className="block min-h-12 rounded-lg border p-3 text-center" href={repo+'/issues?q=is%3Aissue+%22EA+Assignment%22'} rel="noreferrer">View assignments and results</a><a href="/qr-studio" className="block min-h-12 rounded-lg border p-3 text-center">Open QR Studio</a></main>;
}
