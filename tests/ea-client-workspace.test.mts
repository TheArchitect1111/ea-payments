import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runClientWorkspace} from '../lib/ea-client-workspace';
const a={organizationId:'org_preview_alpha',portalSlug:'alpha'},b={organizationId:'org_preview_beta',portalSlug:'beta'};
test('real Update Hub member submission, readback and idempotent replay',async()=>{assert.equal((await runClientWorkspace(a,{},false)).receipt,null);const first=await runClientWorkspace(a,{},true);assert.equal(first.receipt?.state,'submitted');assert.equal(Object.keys(first.records).length,2);assert.deepEqual(await runClientWorkspace(a,first.records,false),first);assert.deepEqual(await runClientWorkspace(a,first.records,true),first);await assert.rejects(runClientWorkspace(b,first.records,false));assert.equal((await runClientWorkspace(b,{},false)).receipt,null)});
