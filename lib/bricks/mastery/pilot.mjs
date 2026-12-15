import {enroll,nextStep,persistAnswer} from './core.mjs';
import {eaFoundations} from './ea-foundations.mjs';
export function pilotEnabled(env,slug,orgId){
 if(env.VERCEL_ENV!=='preview'||env.EA_MASTERY_ENABLED!=='1'||typeof slug!=='string'||slug.toLowerCase().startsWith('amanda-catherine')||!orgId)return false;
 try{const entries=JSON.parse(env.EA_MASTERY_PREVIEW_TENANTS||'[]');return Array.isArray(entries)&&entries.some(x=>x&&x.slug===slug&&x.organizationId===orgId)}catch{return false}
}
export const masterySessionId=eaFoundations.id+'_'+eaFoundations.revision;
export async function masteryView(store,scope){
 const state=await store.read(scope,masterySessionId);
 return {title:eaFoundations.title,step:state?nextStep(eaFoundations,state,scope):null};
}
export async function masteryEnroll(store,scope){
 await store.create(scope,masterySessionId,enroll(eaFoundations,scope,masterySessionId));
 return masteryView(store,scope);
}
export async function masteryAnswer(store,scope,command){
 const receipt=await persistAnswer(store,eaFoundations,scope,masterySessionId,command);
 return {...await masteryView(store,scope),feedback:{correct:receipt.correct,phase:receipt.phase}};
}
