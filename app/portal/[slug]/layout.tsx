import EAAssistant from '@/app/components/ea-assistant/EAAssistant';
import { resolvePortalWorkspaceChrome } from '@/lib/platform/portal-workspace';
import AmandaCtaTracker from '@/app/portal/amanda-catherine/(engagement)/AmandaCtaTracker';
import { requirePortalModule } from '@/lib/modules/portal-modules';

type Props = {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
};

export default async function PortalRouteLayout({ children, params }: Props) {
  const { slug } = await params;
  await requirePortalModule(slug, 'dashboard');
  const chrome = await resolvePortalWorkspaceChrome(slug);

  const content = (
    <>
      {children}
      <EAAssistant surface="portal" workspaceAiContext={chrome.aiContext || undefined} />
    </>
  );
  return slug==='amanda-catherine'?<AmandaCtaTracker>{content}</AmandaCtaTracker>:content;
}
