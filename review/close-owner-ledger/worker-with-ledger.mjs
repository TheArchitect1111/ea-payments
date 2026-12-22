import { DurableObject } from "cloudflare:workers";
import { handleLedger, handleIssue } from "./close-ledger-core.mjs";
const repo = 'TheArchitect1111/ea-payments';
const root = 'https://api.github.com/repos/' + repo;
const fullSha = /^[a-f0-9]{40}$/;
export const pin = Object.freeze({
  pr:669,
  base:'66a1fa61a1ab92d901ead3a013d835862096b904',
  head:'95bde9684b28bdff12f6b08c6118d6da81b4bebc',
  tree:'460a9751b2e0d0297358f3b842f9ecee22cf90ef',
  implementation:'35586edf8624e9e7c7416c3d96ef3a3b77003907',
  strictRun:50614582822,
  securityRun:50614582858,
});
const LEDGER = 'config/module-certification-evidence.json';
export const expectedWorkflows = [
  { runId:pin.strictRun, workflowId:391831074, path:'.github/workflows/lego-certification-evidence.yml',
    job:'Strict certification evidence report', steps:['Validate module certification contract','Resolve implementation source commit','Run module tests and bind results to source','Upload evidence report'] },
  { runId:pin.securityRun, workflowId:442223670, path:'.github/workflows/ea-preview-workload-unit.yml',
    job:'workload-security', steps:['Run npm run test:tenant-safety','Run 6 candidate isolation and scope controls (source-only)','Verify reservation races and private delivery on disposable PostgreSQL','Run npm exec -- tsc --noEmit'] },
];

export function assessSourceEvidence({ initial, latest, head, runs, jobs }) {
  const blockers = [];
  function expect(ok, reason) { if (!ok) blockers.push(reason); }
  for (const pr of [initial, latest]) {
    expect(pr?.number === pin.pr && pr?.base?.repo?.full_name === repo && pr?.head?.repo?.full_name === repo &&
      pr?.head?.sha === pin.head && pr?.base?.sha === pin.base, 'PR_PIN_MISMATCH');
    expect(pr?.state === 'open' && pr?.merged === false && pr?.draft === false, 'PR_NOT_IN_EXPECTED_REVIEW_STATE');
  }
  expect(head?.sha === pin.head && head?.commit?.tree?.sha === pin.tree && fullSha.test(head?.sha ?? ''), 'COMMIT_TREE_MISMATCH');
  expect(head?.parents?.length === 1 && head.parents[0].sha === pin.implementation, 'IMPLEMENTATION_PARENT_MISMATCH');
  expect(head?.files?.length === 1 && head.files[0].filename === LEDGER && head.files[0].status === 'modified', 'SUCCESSOR_NOT_LEDGER_ONLY');
  for (const expected of expectedWorkflows) {
    const run = runs?.[expected.runId];
    expect(run?.id === expected.runId && run?.head_sha === pin.head && run?.workflow_id === expected.workflowId &&
      run?.path === expected.path && run?.event === 'pull_request' && run?.repository?.full_name === repo &&
      run?.head_repository?.full_name === repo, 'CI_PROVENANCE_MISMATCH_' + expected.runId);
    expect(run?.status === 'completed' && run?.conclusion === 'success' && Number.isSafeInteger(run?.run_attempt) && run.run_attempt > 0,
      'CI_NOT_PASSED_' + expected.runId);
    const found = (jobs?.[expected.runId]?.jobs ?? []).filter(job => job.name === expected.job);
    expect(found.length === 1 && found[0].run_id === expected.runId && found[0].run_attempt === run?.run_attempt &&
      found[0].head_sha === pin.head && found[0].status === 'completed' && found[0].conclusion === 'success' &&
      expected.steps.every(required => {
        const hits = (found[0].steps ?? []).filter(step => step.name === required);
        return hits.length === 1 && hits[0].status === 'completed' && hits[0].conclusion === 'success';
      }), 'CI_REQUIRED_STEPS_NOT_PASSED_' + expected.runId);
  }
  return {
    type:'UNSIGNED_SOURCE_EVIDENCE_PREFLIGHT',
    sourceEvidence: blockers.length ? 'BLOCKED' : 'READY_FOR_INDEPENDENT_TECHNICAL_REVIEW',
    repository:repo, ...pin,
    reviewAuthority:'NOT_ESTABLISHED_BY_THIS_WORKFLOW',
    technicalDecision:'NOT_ISSUED',
    scopeSignature:'NOT_ISSUED',
    hostedOperationalCredit:0,
    paymentAuthorized:false, productionAuthorized:false,
    blockers:[...new Set(blockers)],
  };
}

/**
 * Immutable GitHub evidence can become stale while it is read (a new attempt,
 * pending rerun, or a detached PR). Never cache readiness for a future decision.
 * This is evidence withdrawal, not a signer-grant revocation test or approval.
 */
const runIdentity = ['id','head_sha','workflow_id','path','event','status','conclusion','run_attempt','updated_at'];
function sameRunSnapshot(before, after) {
  return Boolean(before && after && runIdentity.every(k => before[k] === after[k]) &&
    before.repository?.full_name === after.repository?.full_name &&
    before.head_repository?.full_name === after.head_repository?.full_name);
}

export function assessSnapshotEvidence(input) {
  const result = assessSourceEvidence(input);
  return { ...result, evidenceOrigin:'CALLER_SNAPSHOT', sourceEvidence:'BLOCKED',
    blockers:[...result.blockers, 'SNAPSHOT_HAS_NO_LIVE_PROVENANCE'] };
}

export async function collectSourceEvidence(json) {
  const initial = await json('/pulls/' + pin.pr);
  const [head, strict, security] = await Promise.all([
    json('/commits/' + pin.head),json('/actions/runs/' + pin.strictRun),json('/actions/runs/' + pin.securityRun),
  ]);
  const runs = {[pin.strictRun]:strict,[pin.securityRun]:security};
  const entries=await Promise.all(expectedWorkflows.map(async ({runId}) => {
    const attempt=runs[runId]?.run_attempt;
    if (!Number.isSafeInteger(attempt) || attempt<1) return [runId,null];
    return [runId,await json('/actions/runs/'+runId+'/attempts/'+attempt+'/jobs?per_page=100')];
  }));
  // Re-read run metadata and the final PR after reading jobs. A new attempt
  // or nonpassing current status supersedes previously-green evidence.
  const currentRuns=await Promise.all(expectedWorkflows.map(({runId})=>json('/actions/runs/' + runId)));
  const latest=await json('/pulls/' + pin.pr);
  const result=assessSourceEvidence({initial,latest,head,runs,jobs:Object.fromEntries(entries)});
  const withdrawn=expectedWorkflows.flatMap(({runId},i)=>sameRunSnapshot(runs[runId],currentRuns[i])
    ? [] : ['CI_EVIDENCE_WITHDRAWN_' + runId]);
  return { ...result, evidenceOrigin:'GITHUB_READ_ONLY',
    sourceEvidence:withdrawn.length ? 'BLOCKED' : result.sourceEvidence,
    blockers:[...result.blockers, ...withdrawn] };
}

export async function githubJson(path) {
  const allowedRun = expectedWorkflows.some(({runId}) => path === '/actions/runs/' + runId ||
    (path.startsWith('/actions/runs/' + runId + '/') && /^\/actions\/runs\/\d+\/attempts\/[1-9]\d{0,8}\/jobs\?per_page=100$/.test(path)));
  if (path !== '/pulls/' + pin.pr && path !== '/commits/' + pin.head && !allowedRun) {
    throw new Error('Endpoint outside read-only source preflight');
  }
  const res=await fetch(root+path,{
    method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{ 'Accept':'application/vnd.github+json','User-Agent':'EA-Unsigned-Review-Preflight','X-GitHub-Api-Version':'2022-11-28' },
  });
  if(!res.ok) throw new Error('GitHub read failed ('+res.status+') for '+path);
  return res.json();
}


// The candidate key is provisioned ONLY by the owner. No grant or approval
// payload can be signed by this endpoint. It signs a fixed custody domain only.
const CUSTODY_HOST='ea-guard-review-pilot.brickmail1.workers.dev';
const POLICY_SHA='9dbf297df2d5be6a753b0d61017b5feb1c38af4b';
const POLICY_BRANCH='refs/heads/ea/sandbox-authorization-simplification-20261220';
const RULESET_ID=30218011;
const encode64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const decode64=value=>{
 if(typeof value!=='string'||value.length>1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('BAD_KEY');
 return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
};
async function checkLock() {
 const opts={method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json','User-Agent':'EA-Guard-Custody-Pilot'}};
 const [ruleRes,prRes]=await Promise.all([fetch(root+'/rulesets/'+RULESET_ID,opts),fetch(root+'/pulls/672',opts)]);
 if(!ruleRes.ok||!prRes.ok)throw Error('EVIDENCE_UNAVAILABLE');
 const rule=await ruleRes.json(),pr=await prRes.json();
 if(rule.id!==RULESET_ID||rule.enforcement!=='active'||rule.target!=='branch'||
   JSON.stringify(rule.conditions?.ref_name?.include)!==JSON.stringify([POLICY_BRANCH])||
   (rule.conditions?.ref_name?.exclude??[]).length||
   !['update','deletion','non_fast_forward'].every(t=>rule.rules?.some(r=>r.type===t))||
   pr.head?.repo?.full_name!==repo||pr.head?.sha!==POLICY_SHA||'refs/heads/'+pr.head?.ref!==POLICY_BRANCH||
   pr.state!=='open'||pr.draft!==true||pr.merged!==false)throw Error('POLICY_LOCK_MISMATCH');
}
export async function custodyProof(env,nonce,hostname) {
 if(hostname!==CUSTODY_HOST||typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce))throw Error('DENY');
 if(typeof env?.EA_CUSTODY_KEY_V1!=='string'||env.EA_CUSTODY_KEY_V1.length>2048)throw Error('KEY_NOT_CONFIGURED');
 const {privatePkcs8,publicSpki}=JSON.parse(env.EA_CUSTODY_KEY_V1);
 const der=decode64(publicSpki);
 const privateKey=await crypto.subtle.importKey('pkcs8',decode64(privatePkcs8),'Ed25519',false,['sign']);
 const publicKey=await crypto.subtle.importKey('spki',der,'Ed25519',false,['verify']);
 await checkLock();
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',der)),b=>b.toString(16).padStart(2,'0')).join('');
 const proof={kind:'EA_GUARD_CUSTODY_PROOF_ONLY_V1',nonce,host:CUSTODY_HOST,policyCommit:POLICY_SHA,rulesetId:RULESET_ID,issuedAt:new Date().toISOString(),technicalDecision:'NOT_ISSUED',scopeSignature:'NOT_ISSUED',paymentAuthorized:false,productionAuthorized:false};
 const bytes=new TextEncoder().encode(JSON.stringify(proof));
 const signature=await crypto.subtle.sign('Ed25519',privateKey,bytes);
 if(!await crypto.subtle.verify('Ed25519',publicKey,signature,bytes))throw Error('KEY_MISMATCH');
 return {proof:encode64url(bytes),signature:encode64url(signature),publicSpki,fingerprint,scope:'CUSTODY_ONLY'};
}

export class CloseApprovalLedger extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.storage=ctx.storage;this.env=env}
  async fetch(request){return (new URL(request.url).pathname==='/close-issue'?handleIssue:handleLedger)(request,this.env,this.storage,{checkPolicy:checkLock})}
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const respond = (body, status=200) => new Response(JSON.stringify(body), {
      status, headers: {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    });
    if (url.pathname === '/close-ledger' || url.pathname === '/close-issue') {
      if (url.hostname!==CUSTODY_HOST||request.method!=='POST'||url.search||url.hash)
        return respond({error:'CLOSE_LEDGER_HELD'},403);
      try {
        return await env.EA_CLOSE_LEDGER.getByName('EA-CLOSE-MANDATE-V1').fetch(request);
      }catch{return respond({error:'CLOSE_LEDGER_HELD',paymentAuthorized:false,productionAuthorized:false},403);}
    }
    if (url.pathname === '/custody-proof' && request.method==='GET') {
      if([...url.searchParams.keys()].join(',')!=='nonce')return respond({error:'CUSTODY_PROOF_DENIED'},400);
      try{return respond(await custodyProof(env,url.searchParams.get('nonce'),url.hostname));}
      catch{return respond({error:'CUSTODY_PROOF_UNAVAILABLE',technicalDecision:'NOT_ISSUED',paymentAuthorized:false,productionAuthorized:false},503);}
    }
    if (request.method !== 'GET' || url.search || url.hash) return respond({error:'READ_ONLY_FIXED_PILOT'},405);
    if (url.pathname === '/health') return respond({pilot:'EA_GUARD_EVIDENCE_ONLY', source:'ebe7e07b83b58e2accc7dd5ffcf76c2452a284df', signingEnabled:false, paymentAuthorized:false, productionAuthorized:false});
    if (url.pathname !== '/review') return respond({error:'FIXED_ENDPOINT_ONLY'},404);
    try {
      const result = await collectSourceEvidence(githubJson);
      return respond(result, result.blockers.length ? 409 : 200);
    } catch {
      return respond({sourceEvidence:'BLOCKED', technicalDecision:'NOT_ISSUED', scopeSignature:'NOT_ISSUED', paymentAuthorized:false, productionAuthorized:false, blockers:['GITHUB_EVIDENCE_UNAVAILABLE']},503);
    }
  }
};
