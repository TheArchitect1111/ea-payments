import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { CLIENT_WORDS_QUESTIONS } from '../lib/discovery/client-words.ts';
import { ProposalDiscoveryInput } from '../lib/discovery/proposal-intake.ts';
import { CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED, isClientFirstReleasePilot } from '../lib/discovery/proposal-release-pilot.ts';

const require = createRequire(import.meta.url);
const origin = 'https://protected-preview.example.test';
function controller<T>(path: string, deps: Record<string, unknown>): T {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  runInNewContext(js, {
    module, exports: module.exports, Response, console,
    process: { env: { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'ea/client-first-proposal-discovery-20261220' } },
    require(name: string) {
      if (name in deps) return deps[name];
      if (name === 'next/server') return { NextResponse: { json: (x: unknown, options?: ResponseInit) => Response.json(x, options) } };
      if (name === '@/lib/discovery/proposal-release-pilot') return { CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED, isClientFirstReleasePilot };
      if (name === 'crypto') return require('node:crypto');
      if (name === '@/lib/analysis-engine') return { OPERATIONAL_CHALLENGES: [] };
      if (name.startsWith('@/')) return new Proxy({}, { get() { return () => { throw new Error('Unmocked backend side effect: ' + name); }; } });
      throw new Error('Unexpected dependency: ' + name);
    },
  }, { filename: path });
  return module.exports as T;
}

function portalFixture(options: { denied?: boolean; altered?: boolean } = {}) {
  const events: string[] = [];
  const exports = controller<{ POST: (req: unknown) => Promise<Response> }>('app/api/portal/forms/submit/route.ts', {
    '@/lib/bricks/access': { guardBrick: async (_r: unknown, slug: string) => {
      events.push('scope');
      if (slug !== 'tenant-one' || options.denied) return { ok: false, response: Response.json({}, { status: 403 }) };
      return { ok: true, session: { email: 'fixture@example.test' } };
    }},
    '@/lib/discovery/client-words': { CLIENT_WORDS_QUESTIONS },
    '@/lib/discovery/proposal-intake': { ProposalDiscoveryInput },
    '@/lib/bricks/durable': { brickHash: () => 'synthetic' },
    '@/lib/bricks/capture-entry-bridge': { resolveCaptureTenant: async () => ({ organizationId: 'recSynthetic' }), bridgeCapturedRecord: async (value: unknown) => {
      assert.ok(!JSON.stringify(value).includes('proposalDiscovery'));
      events.push('bridge');
    }},
    '@/lib/portal-forms/store': { createPortalFormSubmission: async (input: { payload: { proposalDiscovery: unknown }; requireDurable: boolean }) => {
      assert.equal(input.requireDurable, true);
      events.push('write');
      return { id: 'fixture-id', status: 'submitted', payload: { proposalDiscovery: options.altered ? { priority: 'different' } : input.payload.proposalDiscovery } };
    }},
    '@/lib/portal-notify': { notifyPortal: async (value: unknown) => {
      assert.ok(!JSON.stringify(value).includes('proposalDiscovery'));
      events.push('notify');
    }},
    '@/lib/portal-forms/types': {},
    '@/lib/platform-store': { syntheticOrgId: (slug: string) => slug },
    '@/lib/ctp-asset-store': { parseAssetUploads: () => undefined },
    '@/lib/amanda-catherine/config': { AMANDA_PORTAL_FORMS: [] },
    '@/lib/ai/rate-limit': { checkRateLimit: () => ({ ok: true }) },
  });
  const send = (overrides: Record<string, unknown> = {}) => exports.POST({
    json: async () => ({
      slug: 'tenant-one', kind: 'intake', name: 'Synthetic Client', email: 'fixture@example.test',
      payload: { proposalDiscovery: { priority: '  “Where does it go?”\nWe get stuck after that. ' } },
      ...overrides,
    }),
    headers: new Headers({ origin }), nextUrl: new URL(origin),
  });
  return { events, send };
}

test('actual portal handler proves verbatim durable readback and does not echo or notify the wording', async () => {
  const t = portalFixture(); const r = await t.send();
  assert.equal(r.status, 200);
  assert.deepEqual(t.events, ['scope', 'write', 'bridge', 'notify']);
  assert.deepEqual((await r.json()).submission, { id: 'fixture-id', status: 'submitted' });
});

test('actual portal handler stops cross-tenant and wrong-account attempts before writes', async () => {
  for (const override of [{ slug:'tenant-two' }, { email:'another@example.test' }]) {
    const t=portalFixture();
    assert.equal((await t.send(override)).status, 403);
    assert.deepEqual(t.events, ['scope']);
  }
});

test('actual portal handler does not notify or acknowledge altered storage', async () => {
  const t=portalFixture({ altered:true });
  assert.equal((await t.send()).status,503);
  assert.deepEqual(t.events,['scope','write']);
});

test('actual admin handler holds an authenticated proposal before any mutation or email', async () => {
  const route = controller<{ PATCH: (req: unknown, ctx: unknown) => Promise<Response> }>('app/api/admin/proposals/[id]/route.ts', {
    '@/lib/platform-authorization': { requireAdminActionFromRequest: async () => ({ ok: true }) },
  });
  for (const action of ['approve', 'discovery', 'mark_complete', 'send_reveal']) {
    const result = await route.PATCH({ json: async () => ({ action }) }, { params: Promise.resolve({ id:'synthetic-proposal' }) });
    assert.equal(result.status, 409);
    assert.equal((await result.json()).code,'CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED');
  }
});

test('actual assessment handler does not read public intake body in this pilot', async () => {
  const route = controller<{ POST: (req: unknown) => Promise<Response> }>('app/api/assessment/submit/route.ts', {});
  const result = await route.POST({ text: async () => { throw new Error('Should not read data'); } });
  assert.equal(result.status, 409);
  assert.equal((await result.json()).code,'CLIENT_FIRST_PROPOSAL_INTAKE_ONLY');
});


test('authenticated CTP commercial desk action and its shared sender hold the pilot before any data access or delivery', async () => {
  const desk = controller<{ sendCtpProposalFromDesk: (id: string) => Promise<unknown> }>('lib/ctp-commercial-desk.ts', {});
  const exec = controller<{ runCtpExecutiveAction: (id: string, action: string) => Promise<unknown> }>('lib/ctp-executive-actions.ts', {
    '@/lib/ctp-commercial-desk': desk,
  });
  const route = controller<{ POST: (req: unknown, ctx: unknown) => Promise<Response> }>('app/api/admin/ctp/submissions/[id]/action/route.ts', {
    '@/lib/ctp-commercial-desk': desk,
    '@/lib/ctp-executive-actions': exec,
    '@/lib/api/admin-route': { guardAdminApi: async () => ({ ok: true }) },
  });
  const direct = await desk.sendCtpProposalFromDesk('synthetic-proposal');
  assert.equal((direct as { code: string }).code, CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED);
  const response = await route.POST({ json: async () => ({ action: 'send_proposal' }) }, { params: Promise.resolve({ id: 'synthetic-proposal' }) });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED);
});

test('the final email transport holds direct pilot calls before rendering or delivery',async()=>{
  let calls=0;
  const sender=controller<{sendProposalEmail:(proposal:object)=>Promise<{ok:boolean;error?:string}>}>('lib/email.ts',{
    './discovery/proposal-release-pilot':{isClientFirstReleasePilot,CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED},
    './platform-urls':{EA_PLATFORM_URL:origin,canonicalPlatformOrigin:()=>origin},
    './integration-env':{getAdminNotificationEmail:()=>null},
    '@ea/portal-chassis/email':{sendEmail:()=>{calls++;throw Error('no delivery permitted');}},
  });
  const result=await sender.sendProposalEmail({email:'pilot@example.invalid'});
  assert.equal(result.ok,false);
  assert.equal(result.error,CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED);
  assert.equal(calls,0);
  assert.equal(isClientFirstReleasePilot({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/issue-32-narrative'}),true);
  assert.equal(isClientFirstReleasePilot({VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'ea/issue-32-narrative'}),false);
});
