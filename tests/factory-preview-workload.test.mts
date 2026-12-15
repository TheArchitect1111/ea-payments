import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/portal/[slug]/factory-projects/[projectId]/delivery/route';
import { FACTORY_PREVIEW_WORKLOAD_HEADER, resolveFactoryPreviewClientWorkload } from '@/lib/factory-preview-workload';

test('signed Preview workloads are tenant-bound on the normal delivery route', async (context) => {
  const host = 'ea-payments-test-team.vercel.app';
  const sha = 'a'.repeat(40);
  const ref = 'refs/heads/ea/final-release-preview-20261205';
  const repo = 'TheArchitect1111/ea-payments';
  const issuer = 'https://token.actions.githubusercontent.com';
  const projectId = 'proj-syn-workload-fixture';
  const dedicatedEnvironment = 'ea-factory-preview-alpha';
  const audience = `https://${host}/factory-preview/workload/${sha}`;
  const values = {
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    VERCEL_URL: host,
    VERCEL_GIT_COMMIT_REF: ref.slice('refs/heads/'.length),
    VERCEL_GIT_COMMIT_SHA: sha,
    EA_FACTORY_PREVIEW_STORAGE: '1',
    EA_FACTORY_PREVIEW_DATABASE_URL: '',
    EA_FACTORY_PREVIEW_CONTEXT_SECRET: '',
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({
      recEaFactoryPreviewAlpha: 'org_preview_ea-factory-alpha',
      recEaFactoryPreviewBeta: 'org_preview_ea-factory-beta',
    }),
  };
  const keys = [...Object.keys(values), 'EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS', 'EA_FACTORY_PREVIEW_READBACK_CLIENTS'];
  const previous = keys.map((key) => [key, process.env[key]] as const);
  context.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, values);
  delete process.env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS;
  delete process.env.EA_FACTORY_PREVIEW_READBACK_CLIENTS;

  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  const fetchKeys = context.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(input, `${issuer}/.well-known/jwks`);
    return Response.json({ keys: [{ ...jwk, kid: 'fixture', alg: 'RS256', use: 'sig' }] });
  });

  const now = Math.floor(Date.now() / 1000);
  const common = {
    iss: issuer,
    aud: audience,
    jti: 'fixture-token-id',
    nbf: now - 10,
    iat: now - 10,
    exp: now + 60,
    repository: repo,
    repository_id: '1270398262',
    repository_owner_id: '282250447',
    ref,
    ref_protected: 'true',
    sha,
    workflow_ref: `${repo}/.github/workflows/ea-factory-preview-acceptance.yml@${ref}`,
    event_name: 'push',
    environment: dedicatedEnvironment,
    sub: `repo:${repo}:environment:${dedicatedEnvironment}`,
  };
  const sign = (claims = {}, key = privateKey) => new SignJWT({ ...common, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
    .sign(key);
  function request(token?: string, slug = dedicatedEnvironment, origin = host) {
    const route = `https://${origin}/api/portal/${slug}/factory-projects/${projectId}/delivery`;
    const headers = new Headers();
    if (token !== undefined) headers.set(FACTORY_PREVIEW_WORKLOAD_HEADER, token);
    return GET(new NextRequest(route, { headers }), { params: Promise.resolve({ slug, projectId }) });
  }

  const valid = await sign();
  assert.equal((await request(valid)).status, 401, 'grant defaults off');
  assert.equal(fetchKeys.mock.callCount(), 0, 'disabled grant performs no key fetch');
  process.env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS = 'alpha';

  const anonymous = await request();
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error, 'Preview MFA sign-in required.');
  assert.equal((await request(valid, 'ea-factory-preview-beta')).status, 404, 'wrong tenant fails before storage');
  assert.equal((await request(valid, dedicatedEnvironment, 'ea-payments-other.vercel.app')).status, 401);
  for (const claims of [
    { jti: undefined }, { jti: '' }, { jti: 'invalid value' }, { exp: now - 1 }, { iat: now + 20, nbf: now + 20 }, { exp: now + 900 },
    { aud: 'different-audience' }, { aud: [audience, 'second-audience'] },
    { iss: 'https://other-issuer.invalid' }, { repository: 'other/ea-payments' },
    { sha: 'b'.repeat(40) }, { repository_id: '2' }, { repository_owner_id: '2' },
    { workflow_ref: `${repo}/.github/workflows/different.yml@${ref}` },
    { ref: 'refs/heads/master' }, { ref_protected: 'false' }, { event_name: 'pull_request' }, { sub: 'unscoped' },
    { environment: 'ea-factory-preview-beta', sub: `repo:${repo}:environment:ea-factory-preview-beta` },
  ]) assert.equal((await request(await sign(claims))).status, 401, JSON.stringify(claims));
  const otherKey = (await generateKeyPair('RS256')).privateKey;
  assert.equal((await request(await sign({}, otherKey))).status, 401);

  process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON = JSON.stringify({
    recEaFactoryPreviewAlpha: 'org_preview_other-fixture',
  });
  assert.equal((await request(valid)).status, 401, 'fixture map drift denies issuance');
  process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON = values.EA_FACTORY_PREVIEW_TENANT_MAP_JSON;

  const result = await request(valid);
  assert.equal(result.status, 503, 'the signed client reaches the existing store, which is unavailable in this test');
  assert.equal((await result.json()).error, 'Delivery is unavailable.');


  // Read-only certification is a separate workflow, audience and database identity.
  const readbackAudience = 'https://' + host + '/factory-preview/readback/' + sha;
  const readbackWorkflow = repo + '/.github/workflows/ea-factory-preview-readback.yml@' + ref;
  const readClaims = { aud: readbackAudience, workflow_ref: readbackWorkflow };
  const readToken = await sign(readClaims);
  const fixtureId = 'proj-syn-alpha-bricks-20261212-e886edb4';
  function readbackRequest(token: string, slug = dedicatedEnvironment, id = fixtureId, method = 'GET') {
    return new NextRequest('https://' + host + '/api/portal/' + slug + '/factory-projects/' + id + '/delivery', {
      method, headers: { [FACTORY_PREVIEW_WORKLOAD_HEADER]: token },
      ...(method === 'POST' ? {body: JSON.stringify({action:'prepare'})} : {}),
    });
  }
  const params = {params:Promise.resolve({slug:dedicatedEnvironment,projectId:fixtureId})};
  assert.equal((await GET(readbackRequest(readToken),params)).status,401,'readback defaults off');
  process.env.EA_FACTORY_PREVIEW_READBACK_CLIENTS = 'alpha';
  const reader = await resolveFactoryPreviewClientWorkload(readbackRequest(readToken));
  assert.equal(reader?.actor.role,'viewer');
  assert.equal(reader?.actor.email,'ea-factory-preview-alpha-readback@ea.invalid');
  assert.equal(reader?.readbackProjectId,fixtureId);
  assert.equal((await GET(readbackRequest(readToken),params)).status,503,'valid read-only identity reaches unavailable fixture store');
  assert.equal((await POST(readbackRequest(readToken,dedicatedEnvironment,fixtureId,'POST'),params)).status,401);
  assert.equal((await GET(readbackRequest(readToken,dedicatedEnvironment,projectId),{params:Promise.resolve({slug:dedicatedEnvironment,projectId})})).status,404);
  const otherSlug='ea-factory-preview-beta',otherId='proj-syn-beta-bricks-20261212-e886edb4';
  assert.equal((await GET(readbackRequest(readToken,otherSlug,otherId),{params:Promise.resolve({slug:otherSlug,projectId:otherId})})).status,404);
  for (const claims of [
    {aud:audience}, {workflow_ref:common.workflow_ref}, {ref_protected:'false'}, {event_name:'workflow_dispatch'},
    {sha:'c'.repeat(40)}, {aud:[readbackAudience,audience]}, {exp:now-1},
    {environment:'ea-factory-preview-beta',sub:'repo:'+repo+':environment:ea-factory-preview-beta'}
  ]) assert.equal((await GET(readbackRequest(await sign({...readClaims,...claims})),params)).status,401);
  delete process.env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS;
  assert.equal((await request(valid)).status,401,'readback grant cannot authorize preparation workflow');
  assert.equal((await GET(readbackRequest(readToken),params)).status,503,'readback grant is independent');
  process.env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS='alpha';
  console.log('READBACK_SECURITY_PASS separate audience, role, method, project and tenant, no human session');

  const runThree='ea/dual-launch-integration-20261215';
  process.env.VERCEL_GIT_COMMIT_REF=runThree;
  const runRef='refs/heads/'+runThree;
  const scoped={...readClaims,ref:runRef,workflow_ref:repo+'/.github/workflows/ea-factory-preview-readback.yml@'+runRef};
  const runToken=await sign(scoped);
  assert.equal((await resolveFactoryPreviewClientWorkload(readbackRequest(runToken)))?.readbackProjectId,fixtureId);
  assert.equal(await resolveFactoryPreviewClientWorkload(readbackRequest(readToken)),null);
  assert.equal(await resolveFactoryPreviewClientWorkload(readbackRequest(runToken,dedicatedEnvironment,fixtureId,'POST')),null);
  assert.equal(await resolveFactoryPreviewClientWorkload(readbackRequest(await sign({...scoped,ref_protected:'false'}))),null);
  process.env.VERCEL_ENV = 'production';
  assert.equal((await request(valid)).status, 404);
  assert.equal((await GET(readbackRequest(readToken),params)).status,404);
});
