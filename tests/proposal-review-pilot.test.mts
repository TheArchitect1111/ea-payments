import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import * as pilot from '../lib/discovery/proposal-pilot-record.mjs';
import { isClientFirstReleasePilot } from '../lib/discovery/proposal-release-pilot.ts';

const env = {
  VERCEL_ENV:'preview', VERCEL_GIT_COMMIT_REF:'ea/client-first-proposal-discovery-20261220',
  EA_FACTORY_PREVIEW_STORAGE:'1', EA_CLIENT_FIRST_PILOT_TENANT:'synthetic-only',
  EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL:'reviewer@example.test', VERCEL_URL:'example.vercel.app',
  VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),
};
const prep = { organizationId:'synthetic-only',actor:{email:'preparer@example.test'} };
const rev = { ...prep, actor:{email:'reviewer@example.test'} };
const origin='https://example.vercel.app';
const canonical = '../app/api/admin/proposal-review-pilot/route.ts';

function harness(options: { rollback?: boolean; conflict?: boolean } = {}) {
  let actor: typeof prep | null = prep;
  let state: { proposalReviewPilots?: unknown[] } = {};
  let writes=0;
  const source=readFileSync(new URL(canonical, import.meta.url),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const module={exports:{}};
  class EACPStoreConflictError extends Error {}
  const deps={
    'next/server': { NextResponse: { json: (v:unknown,options:ResponseInit)=>Response.json(v,options) } },
    zod:{z},
    '@/lib/eacp-admin-access': {requireEACPAdminAction:async()=>actor?{ok:true,context:actor}:{ok:false,status:401,error:'Auth required'}},
    '@/lib/eacp-store': {
      EACPStoreConflictError,
      readEACPStore:async()=>structuredClone(state),
      updateEACPStore:async(callback:(draft:typeof state)=>Promise<unknown>)=>{
        const draft=structuredClone(state);
        if(await callback(draft)!==false){
          writes++;
          if(options.conflict)throw new EACPStoreConflictError();
          if(!options.rollback)state=draft;
        }
      },
    },
    '@/lib/discovery/proposal-release-pilot':{isClientFirstReleasePilot},
    '@/lib/discovery/proposal-pilot-record.mjs':pilot,
  };
  runInNewContext(js,{module,exports:module.exports,Response,process:{env},require:(n:string)=>{
    if(!Object.hasOwn(deps,n))throw Error('Unexpected runtime dependency: '+n);
    return deps[n as keyof typeof deps];
  }});
  const routes=module.exports as { GET: (r:unknown)=>Promise<Response>; POST:(r:unknown)=>Promise<Response> };
  function post(data: unknown, requestOrigin=origin) {
    return routes.POST({ headers:new Headers({origin:requestOrigin}),nextUrl:new URL(origin),text:async()=>JSON.stringify(data) });
  }
  return {post,get:()=>routes.GET({}),writes:()=>writes,as:(next:typeof actor)=>{actor=next;}};
}
const details = (item: {id:string,proposalSha256:string,artifactSha256:string}) =>
  ({id:item.id,proposalSha256:item.proposalSha256,artifactSha256:item.artifactSha256});
const checkValues = (item:{checks:string[]}) => Object.fromEntries(item.checks.map(k=>[k,true]));

test('production, wrong tenant and absent reviewer configuration stop before scope is granted',()=>{
  assert.throws(()=>pilot.resolvePilotScope(prep,{...env,VERCEL_ENV:'production'}),/PILOT_NOT_AVAILABLE/);
  assert.throws(()=>pilot.resolvePilotScope({...prep,organizationId:'another-tenant'},env),/PILOT_TENANT_NOT_AUTHORIZED/);
  assert.throws(()=>pilot.resolvePilotScope(prep,{...env,EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL:''}),/PILOT_CONFIGURATION_REQUIRED/);
});
test('actual route exercises independent two-actor review, immutable receipt, and idempotent readback',async()=>{
  const t=harness();
  const first=await t.post({action:'create'});assert.equal(first.status,200);
  const {record}=await first.json();
  assert.equal(record.state,'PENDING_REVIEW');
  assert.match(record.clientWords,/handoff\.  Who/);
  assert.equal(record.envelope.to,'proposal-pilot@example.invalid');
  assert.equal((await t.post({action:'stage',...details(record)})).status,409);
  assert.equal((await t.post({action:'review',...details(record),checks:checkValues(record)})).status,403);
  t.as(rev);
  assert.equal((await t.post({action:'review',...details(record),artifactSha256:'b'.repeat(64),checks:checkValues(record)})).status,409);
  assert.equal((await t.post({action:'review',...details(record),checks:{...checkValues(record),sourceFidelity:false}})).status,409);
  const approved=await t.post({action:'review',...details(record),checks:checkValues(record)});
  assert.equal(approved.status,200);
  assert.equal((await approved.json()).record.state,'REVIEW_RECORDED');
  assert.equal((await t.post({action:'stage',...details(record)})).status,403);
  t.as(prep);
  const staged=await t.post({action:'stage',...details(record)});assert.equal(staged.status,200);
  const row=(await staged.json()).record;
  assert.equal(row.state,'STAGED_NO_DELIVERY');
  assert.equal(row.deliveryEnabled,false);
  const repeated=await t.post({action:'stage',...details(record)});
  assert.equal((await repeated.json()).record.receiptId,row.receiptId);
  assert.equal((await (await t.get()).json()).records[0].receiptId,row.receiptId);
  assert.equal(t.writes(),3);
});
test('actual route rejects unauthenticated, wrong-origin, injected and cross-tenant actions',async()=>{
  const t=harness();
  assert.equal((await t.post({action:'create'}, 'https://unexpected.example.test')).status,403);
  assert.equal((await t.post({action:'create',recipient:'real@example.test'})).status,400);
  t.as({...prep,organizationId:'other-tenant'});
  assert.equal((await t.post({action:'create'})).status,403);
  t.as(null);
  assert.equal((await t.post({action:'create'})).status,401);
  assert.equal(t.writes(),0);
});
test('unverified durable readback never returns a completed receipt',async()=>{
  const t=harness({rollback:true});
  const result=await t.post({action:'create'});
  assert.equal(result.status,503);
  assert.equal((await result.json()).error,'PILOT_READBACK_NOT_VERIFIED');
});
test('record from another deployment cannot be reviewed or staged',async()=>{
  const firstScope=pilot.resolvePilotScope(prep,env);
  const { record }=await pilot.applyPilotAction({records:[],scope:firstScope,request:{action:'create'}});
  const newer=pilot.resolvePilotScope(rev,{...env,VERCEL_GIT_COMMIT_SHA:'d'.repeat(40)});
  await assert.rejects(()=>pilot.applyPilotAction({records:[record],scope:newer,request:{action:'review',...details(record)}}),/PILOT_RECORD_NOT_FOUND/);
});
test('a conditional write conflict returns a retryable hold and leaves no receipt',async()=>{
  const t=harness({conflict:true});
  const response=await t.post({action:'create'});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,'PILOT_STORE_CONFLICT_RELOAD');
  assert.deepEqual((await (await t.get()).json()).records,[]);
});
