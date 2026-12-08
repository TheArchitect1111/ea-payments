import { notFound } from 'next/navigation';
import { getAdminPageUser } from '@/lib/admin-page-auth';
import { adminCan } from '@/lib/admin-session-guard';
import AdminLogin from '@/app/admin/master/AdminLogin';

export const dynamic = 'force-dynamic';
const repo = 'https://github.com/TheArchitect1111/ea-central-operations';
const issue = (title: string, body: string) => repo+'/issues/new?title='+encodeURIComponent('[EA Assignment] '+title)+'&body='+encodeURIComponent(body);

export default async function AgentManagerPage() {
  if (process.env.VERCEL_ENV !== 'preview' || !['ea/agent-manager-run1-20261208','ea/agent-manager-run2-20261208'].includes(process.env.VERCEL_GIT_COMMIT_REF||'')) notFound();
  const admin = await getAdminPageUser();
  if (!admin) return <AdminLogin />;
  if (!adminCan(admin, 'admin:manage')) notFound();
  const jobs = [
    {title:'Verify system',description:'Run the agent framework, Principal regression and independent quality checks.',body:'Run the approved EA baseline verification assignment. Preserve Production.'},
    {title:'Build status module',description:'Create the checkpoint summary source, verify its behavior and retain the output.',body:'Run the approved scoped development assignment. Preserve Production.'},
  ];
  return (
    <main className="mx-auto max-w-xl space-y-5 p-4 sm:p-6">
      <header><p className="text-xs font-medium uppercase tracking-wide opacity-70">EA Factory · Preview</p><h1 className="text-3xl font-semibold">Agent Manager</h1><p className="mt-2 text-sm opacity-80">Choose a supported objective. Submit it in the private operations queue, then the hosted workers execute and report the result. No terminal needed.</p></header>
      <div className="rounded-xl border p-4 text-sm">Preview only. The queue requires your authorized GitHub owner account. Do not include passwords, credentials or client records. Production release is not authorized.</div>
      {jobs.map(job=><section key={job.title} className="space-y-3 rounded-xl border p-4"><h2 className="text-lg font-medium">{job.title}</h2><p className="text-sm opacity-80">{job.description}</p><a className="block min-h-12 rounded-lg border bg-slate-900 px-4 py-3 text-center font-medium text-white" href={issue(job.title,job.body)} rel="noreferrer">Submit objective</a></section>)}
      {process.env.VERCEL_GIT_COMMIT_REF==='ea/agent-manager-run2-20261208'&&<a className="block min-h-12 rounded-lg border px-4 py-3 text-center text-sm font-medium" href="/admin/qr-generator">Open QR Studio campaigns</a>}
      <a className="block min-h-12 rounded-lg border px-4 py-3 text-center text-sm font-medium" href={repo+'/issues?q=is%3Aissue+%22EA+Assignment%22'} rel="noreferrer">View assignments and results</a>
    </main>
  );
}
