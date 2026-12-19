// CI-only rehearsal. Creates an isolated local ledger-only commit, never pushes.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const sha=git('rev-parse','HEAD');
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_SOURCE_COMMIT,sha);
assert.equal(git('status','--porcelain','--untracked-files=no'),'');
const dir='artifacts/lego-certification';
const names=readdirSync(dir).filter(n=>n.startsWith(sha+'-')&&n.endsWith('.json'));
assert.equal(names.length,1);
const bytes=readFileSync(dir+'/'+names[0]);
assert.equal(names[0],sha+'-'+createHash('sha256').update(bytes).digest('hex')+'.json');
const report=JSON.parse(bytes);
assert.equal(report.source.commit,sha);
assert.equal(report.source.implementationCommit,sha);
assert.equal(report.source.gitTree,git('rev-parse','HEAD^{tree}'));
assert.equal(report.source.dirty,false);
assert.equal(report.status,'BLOCKED');
// A clean source run with stale pins is the normal rebind case. The older,
 // explicitly bounded certify-blockers bootstrap case remains rehearsal-only.
const cleanRebind=report.failures.length===0&&
 JSON.stringify(report.testSummary)===JSON.stringify({uniqueFiles:31,passed:31,failed:0,missing:0});
if(!cleanRebind){
 assert.deepEqual(report.failures,['evidence-tests:not-all-passed']);
 assert.deepEqual(report.testSummary,{uniqueFiles:31,passed:30,failed:1,missing:0});
}
assert.equal(report.modules.length,23);
const permitted=new Set(['source-commit-mismatch','source-fingerprint-mismatch','evidence-fingerprint-mismatch',
 ...(!cleanRebind?['module-evidence-test-failed','global-evidence-failure']:[])]);
assert.equal(new Set(report.modules.map(m=>m.moduleId)).size,23);
assert.ok(report.modules.some(m=>m.blockers.length>0));
assert.ok(report.source.sourceRows.every(row=>typeof row.path==='string'&&/^[a-f0-9]{64}$/.test(row.hash)&&
 createHash('sha256').update(readFileSync(row.path)).digest('hex')===row.hash));
const failedTests=new Set();
for(const module of report.modules){
 assert.ok(module.blockers.every(b=>permitted.has(b)));
 for(const test of module.testResults) if(test.status!=='passed') failedTests.add(test.path);
}
assert.deepEqual([...failedTests],cleanRebind?[]:['scripts/certify-blockers.mjs']);
const path='config/module-certification-evidence.json';
const ledger=JSON.parse(readFileSync(path,'utf8'));
assert.equal(ledger.certificates.length,23);
assert.equal(new Set(ledger.certificates.map(c=>c.moduleId)).size,23);
const bindings=new Map(report.modules.map(m=>[m.moduleId,m]));
assert.equal(bindings.size,23);
for(const c of ledger.certificates){
 const b=bindings.get(c.moduleId);
 assert.ok(b && b.moduleVersion===c.moduleVersion);
 assert.match(b.sourceFingerprint,/^[0-9a-f]{64}$/);
 assert.match(b.evidenceFingerprint,/^[0-9a-f]{64}$/);
 // Only refresh existing source-bound assembly evidence pins, never status, scope or coverage.
 c.sourceCommit=sha;
 c.sourceFingerprint=b.sourceFingerprint;
 c.evidenceFingerprint=b.evidenceFingerprint;
}
writeFileSync(path,JSON.stringify(ledger,null,2)+'\n');
assert.equal(git('diff','--name-only'),path);
git('add','--',path);
git('-c','user.name=EA CI rehearsal','-c','user.email=ea-ci@example.invalid','commit','-m','Rehearse exact implementation ledger pins locally');
const rehearsal=git('rev-parse','HEAD');
assert.equal(git('rev-parse','HEAD^'),sha);
assert.equal(git('diff','--name-only',sha,rehearsal),path);
const result=spawnSync(process.execPath,['scripts/run-lego-certification-evidence.mjs','--strict'],{stdio:'inherit',env:{...process.env,GITHUB_SOURCE_COMMIT:rehearsal},timeout:600000});
if(result.status!==0)throw Error('Ledger rehearsal did not pass strict verification');
const output=JSON.stringify({status:'LOCAL_LEDGER_REHEARSAL_PASS',implementationCommit:sha,rehearsalCommit:rehearsal,ledger},null,2)+'\n';
const hash=createHash('sha256').update(output).digest('hex');
writeFileSync(dir+'/candidate-ledger-'+hash+'.json',output,{flag:'wx'});
console.log('LOCAL_LEDGER_REHEARSAL_PASS implementation='+sha+' ledgerArtifact='+hash);
console.log('CANDIDATE_LEDGER_PINS '+JSON.stringify(ledger.certificates.map(({moduleId,sourceCommit,sourceFingerprint,evidenceFingerprint})=>({moduleId,sourceCommit,sourceFingerprint,evidenceFingerprint}))));
