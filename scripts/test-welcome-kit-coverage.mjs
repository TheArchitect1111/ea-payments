import assert from 'node:assert/strict';
import {buildWelcomeKitDraft} from '../lib/factory-builders/welcome-kit-draft.mjs';
import {evaluateWelcomeKitCoverage,REQUIRED_WELCOME_TOPICS} from '../lib/client-delivery/welcome-kit-coverage.mjs';
const projectId='fixture-coverage',tenantId='recFixture',releaseId='a'.repeat(64),role='viewer',portalSlug='fictional';
const modules=[{id:'dashboard',route:'/portal/fictional'},{id:'training',route:'/portal/fictional/learning'}];
const topics=[...REQUIRED_WELCOME_TOPICS,...modules.map(m=>'module:'+m.id)];
const sourceId='qa-evidence';
const evidence={projectId,tenantId,releaseId,role,solution:'Fictional coverage',outcome:'Practice fictional tasks',support:'Test support',scopeEvidenceIds:[sourceId],supportEvidenceIds:[sourceId],limitations:[],tasks:topics.map(topic=>({topic,enabled:true,role,releaseId,title:'Test '+topic,route:modules.find(m=>'module:'+m.id===topic)?.route??'/portal/fictional',steps:['Complete the fictional practice step.'],expected:'Fictional result.',evidenceIds:[sourceId]}))};
function evaluate(e=evidence,overrides={}){
 const source={id:sourceId,projectId,kind:'document',provenance:{capabilityId:'qa',sourceType:'welcome_kit_release_evidence'},data:{welcomeKitEvidence:e}};
 const context={projectId,artifacts:[source]};
 const kit=buildWelcomeKitDraft(e,context);
 return evaluateWelcomeKitCoverage({kit,context,modules,portalSlug,...overrides});
}
const tests=[
()=>assert.equal(evaluate().ok,true),
()=>assert.equal(evaluate({...evidence,tasks:evidence.tasks.slice(0,1)}).ok,false),
()=>assert(evaluate({...evidence,tasks:evidence.tasks.filter(t=>t.topic!=='access-recovery')}).missing.includes('access-recovery')),
()=>assert(evaluate({...evidence,tasks:evidence.tasks.filter(t=>t.topic!=='module:training')}).missing.includes('module:training')),
()=>assert(evaluate(evidence,{modules:[...modules,{id:'billing',route:'/portal/fictional/billing'}]}).missing.includes('module:billing')),
()=>assert(evaluate(evidence,{modules:[modules[0]]}).invalid.includes('unknown-or-unavailable-topic')),
()=>assert(evaluate({...evidence,tasks:evidence.tasks.map(t=>t.topic==='module:training'?{...t,route:'/portal/fictional/billing'}:t)}).invalid.includes('module:training')),
()=>assert(evaluate({...evidence,limitations:undefined}).missing.includes('explicit-limitations')),
()=>assert(evaluate(evidence,{context:{projectId,artifacts:[]}}).missing.includes('exact-role-release-qa-evidence')),
()=>assert(evaluate(evidence,{portalSlug:'other'}).ok===false),
()=>assert(evaluate(evidence,{modules:[]}).ok===false)
];for(const t of tests)t();
console.log('WELCOME KIT BASIC COVERAGE PASS: '+tests.length+'/'+tests.length);
