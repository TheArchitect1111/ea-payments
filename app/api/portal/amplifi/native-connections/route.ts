import { NextRequest, NextResponse } from 'next/server';
import { guardPortalApi, portalApiUnauthorized } from '@/lib/api/portal-route';
import { loadAmplifiConnections } from '@/lib/amplifi-connection-store';
import { providerConfigs } from '@/lib/amplifi-native-social';
import { getGatewayConnections, getAyrshareProfileKey, isAyrshareConfigured } from '@/lib/amplifi-publishing-gateway';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await guardPortalApi(req, { realm: 'simplifi' });
  if (!auth.ok) return portalApiUnauthorized(auth);
  const connections = await loadAmplifiConnections(auth.session.slug);

  // Only durable tenant-scoped connections are trusted.

  const providers = providerConfigs().map((config) => {
    const accounts = connections.filter((account) => account.provider === config.provider);
    return { ...config, accounts: accounts.map(({ accessToken: _accessToken, refreshToken: _refreshToken, ...account }) => account) };
  });
  const nativeAccounts = providers.flatMap((item) => item.accounts);

  const gatewayPlatforms = await getGatewayConnections(auth.session.slug);
  const gatewayProfileKey = isAyrshareConfigured()
    ? await getAyrshareProfileKey(auth.session.slug, false)
    : '';
  const gatewayAccounts = gatewayPlatforms.map((platform) => ({
    id: `gateway:${platform}`,
    platform,
    name: platform,
    provider: 'gateway',
  }));

  // Amplifi creation, research, approvals, and calendar work remain available
  // without a publishing connection. This workspace entry is deliberately not
  // publishable; the publish endpoint still requires a real connected account.
  const usableConnections = gatewayAccounts.length || nativeAccounts.length
    ? [...gatewayAccounts, ...nativeAccounts]
    : [{ id: 'amplifi-draft-mode', platform: 'amplifi', name: 'Draft & approval mode', provider: 'workspace' }];

  return NextResponse.json({
    ok: true,
    providers,
    connections: usableConnections,
    publishing: {
      gateway: Boolean(gatewayProfileKey),
      gatewayAvailable: isAyrshareConfigured(),
      connectedPlatforms: gatewayPlatforms,
      mode: gatewayPlatforms.length ? 'gateway' : nativeAccounts.length ? 'native' : 'draft',
    },
  });
}
