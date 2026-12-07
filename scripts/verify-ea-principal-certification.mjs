#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const suites=[
 'tests/factory-principal-policy.test.mjs',
 'tests/factory-principal-plan.test.mjs',
 'tests/factory-principal-vision.test.mjs',
 'tests/ea-principal-supervision.test.mjs',
 'tests/factory-preview-supabase-store.test.mjs',
 'tests/ea-principal-integrated-rehearsal.test.mjs',
 'tests/ea-principal-execution.test.mjs',
 'tests/ea-principal-runtime.test.mjs',
 'tests/ea-principal-experience-gate.test.mjs',
 'tests/factory-principal-gateway.test.mjs',
 'tests/factory-principal-presentation.test.mjs'
];
const startedAt=new Date().toISOString();
const result=spawnSync(process.execPath,['--test','--test-concurrency=1',...suites],{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
if(result.stdout)process.stdout.write(result.stdout);
if(result.stderr)process.stderr.write(result.stderr);
const pass=result.status===0&&!result.error;
const report={
 version:1,startedAt,finishedAt:new Date().toISOString(),
 runtime:process.version,sourceCommit:process.env.GITHUB_SHA||null,
 scope:'isolated-regression-and-simulated-two-project-rehearsal',
 tests:{status:pass?'PASS':'FAIL',exitCode:result.status,suites},
 acceptance:{hostedImageInterpretation:'NOT_VERIFIED',hostedFunctionalAssembly:'NOT_VERIFIED',hostedTenantIsolation:'NOT_VERIFIED',premiumExperience:'NOT_VERIFIED',independentVisualAndSecurityQA:'NOT_VERIFIED',durableWorkDispatch:'NOT_VERIFIED',scheduledMaintenance:'NOT_VERIFIED',authorizedRepairAndRestore:'NOT_VERIFIED',clientDelivery:'NOT_VERIFIED'},
 certification:'NOT_CERTIFIED',productionAuthorized:false
};
const dir=join(process.cwd(),'.next','ea-principal-certification');
mkdirSync(dir,{recursive:true});
writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
process.exitCode=pass?0:1;
