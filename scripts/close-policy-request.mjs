// Emit an UNSIGNED request on stdout. Never sign with executor credentials.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {baselineDigest,limits,policyDigest,sha,closeBatchCommitment} from '../lib/run6/close-sandbox-policy.mjs';
const [file,commitSha,deploymentId,deploymentUrl,count='1']=process.argv.slice(2);
const operationsDigest=baselineDigest(readFileSync(file));
const operator=process.env.EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL?.trim().toLowerCase();
const testAccountId=process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID;
assert(operator&&/^acct_[a-zA-Z0-9]{8,}$/.test(testAccountId??''));
assert(/^[1-3]$/.test(count)&&/^[a-f0-9]{40}$/.test(commitSha)&&/^dpl_[a-zA-Z0-9]+$/.test(deploymentId));
assert(/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/.test(deploymentUrl));
const mandateDigest=process.env.EA_CLOSE_MANDATE_SHA256;
const requestIds=JSON.parse(process.env.EA_CLOSE_APPROVED_REQUEST_IDS_JSON??'null');
assert(/^[a-f0-9]{64}$/.test(mandateDigest??'')&&Array.isArray(requestIds)&&requestIds.length===Number(count)&&
  requestIds.every(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id))&&new Set(requestIds).size===requestIds.length);
const issued=Math.floor(Date.now()/1000);
const request={kind:limits.kind,mandateDigest,policyDigest,operationsDigest,
 release:{repository:limits.repository,branch:limits.branch,commitSha,deploymentId,deploymentUrl},
 operatorHash:sha(operator),testAccountId,issued,expires:issued+limits.maxSeconds,
 requestIds};
assert.equal(closeBatchCommitment(request),process.env.EA_CLOSE_BATCH_COMMITMENT_SHA256);
process.stdout.write(JSON.stringify(request));
