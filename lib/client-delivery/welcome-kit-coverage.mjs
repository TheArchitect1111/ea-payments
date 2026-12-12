import {buildWelcomeKitDraft} from '../factory-builders/welcome-kit-draft.mjs';

export const REQUIRED_WELCOME_TOPICS=Object.freeze(['access','access-recovery','navigation','daily-work','save-confirmation','troubleshooting','privacy-security','support-escalation','updates-maintenance','handoff-responsibilities']);
/** Live publication only: minimum coverage, not a substitute for authenticated QA.
 * Modules are supplied by server-side role/release entitlement resolution.
 * Match the actual generated draft against an exact release QA source.
 */
export function evaluateWelcomeKitCoverage({kit,context,modules,portalSlug}){
 const missing=[],invalid=[];
 if(!kit||!context||context.projectId!==kit.projectId||!Array.isArray(modules)||!modules.length)return {ok:false,missing:['verified-release-scope'],invalid:[]};
 const base='/portal/'+portalSlug;
 const sources=(context.artifacts||[]).filter(a=>a.projectId===kit.projectId&&a.kind==='document'&&a.provenance?.capabilityId==='qa'&&a.provenance.sourceType==='welcome_kit_release_evidence');
 const exact=sources.find(a=>{
  try{return buildWelcomeKitDraft(a.data.welcomeKitEvidence,context).contentHash===kit.contentHash}catch{return false}
 });
 if(!exact)return {ok:false,missing:['exact-role-release-qa-evidence'],invalid:[]};
 const evidence=exact.data.welcomeKitEvidence;
 const tasks=Array.isArray(evidence.tasks)?evidence.tasks:[];
 const allowed=new Map(modules.map(m=>['module:'+m.id,m.route]));
 const expected=[...REQUIRED_WELCOME_TOPICS,...allowed.keys()];
 const covered=new Set();
 for(const task of tasks){
  const topic=task.topic;
  if(!expected.includes(topic)){invalid.push('unknown-or-unavailable-topic');continue}
  if(task.enabled!==true||task.role!==kit.role||task.releaseId!==kit.releaseId||!Array.isArray(task.evidenceIds)||!task.evidenceIds.includes(exact.id)){invalid.push(topic);continue}
  const root=allowed.get(topic)??base;
  if(typeof task.route!=='string'||!(task.route===root||task.route.startsWith(root+'/'))){invalid.push(topic);continue}
  covered.add(topic);
 }
 for(const topic of expected)if(!covered.has(topic))missing.push(topic);
 if(!Array.isArray(evidence.limitations))missing.push('explicit-limitations');
 return {ok:missing.length===0&&invalid.length===0,missing:[...new Set(missing)],invalid:[...new Set(invalid)]};
}
