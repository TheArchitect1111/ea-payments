import {welcomeKitHash} from './approved-welcome-kit.mjs';
export const operationalCategories=Object.freeze(['missing-instructions','task-failed','access','security-privacy','commercial-contract']);
export function classifySupport(category){
 if(!operationalCategories.includes(category))throw Error('Choose a recognized issue category');
 return category==='commercial-contract'?{lane:'authorized-commercial-review',priority:'High',ownerException:true}:category==='security-privacy'?{lane:'security-incident-review',priority:'Urgent',ownerException:true}:category==='access'?{lane:'client-success',priority:'High',ownerException:false}:{lane:'technical-support',priority:'Normal',ownerException:false};
}
export function effectIdentity({organizationId,portalSlug,role,releaseId,contentHash,recipient,kind,category='',task=''}){
 if(!/^rec[A-Za-z0-9]{3,}$/.test(organizationId)||! /^[a-z0-9-]+$/.test(portalSlug)||!['owner','admin','manager','staff','viewer','guest'].includes(role)||! /^[a-f0-9]{64}$/.test(contentHash)||! /^[a-f0-9]{64}$/.test(releaseId)||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)||!['welcome-email','support-request'].includes(kind))throw Error('Verified effect scope required');
 if(kind==='support-request')classifySupport(category);
 const recipientDigest=welcomeKitHash([organizationId,recipient.trim().toLowerCase()]);
 const scope={organizationId,portalSlug,role,releaseId,contentHash,recipientDigest,kind,category,task};
 return {...scope,id:'welcome-effect-'+welcomeKitHash(scope)};
}
export async function runReservedEffect(identity,{load,save,perform},now=()=>new Date().toISOString()){
 const prior=await load();
 if(prior){
  if(prior.id!==identity.id||welcomeKitHash(prior.scope)!==welcomeKitHash(identity)||!['reserved','accepted','uncertain'].includes(prior.state))throw Error('Effect identity mismatch');
  return prior.state==='accepted'?prior:{...prior,state:'uncertain'};
 }
 const reserved={version:1,id:identity.id,scope:identity,state:'reserved',attemptedAt:now()};
 await save(reserved,null);
 // No resend after an uncertain provider outcome or after lost receipt persistence.
 let outcome;
 try{outcome=await perform()}catch{outcome={accepted:false}}
 const row={...reserved,state:outcome?.accepted===true?'accepted':'uncertain',finishedAt:now(),...(outcome?.accepted===true&&typeof outcome.reference==='string'?{reference:outcome.reference}:{})};
 await save(row,reserved);
 return row;
}
export function welcomeEmailCopy({portalSlug,solution}){
 if(!/^[a-z0-9-]+$/.test(portalSlug)||typeof solution!=='string'||!solution.trim()||solution.length>500)throw Error('Invalid welcome message');
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const origin='https://efficiencyarchitects.online';
 const guide=origin+'/portal/'+portalSlug+'/learning/welcome-kit';
 const login=origin+'/portal/login?next='+encodeURIComponent('/portal/'+portalSlug+'/learning/welcome-kit');
 return {subject:'Your EA Welcome Kit is ready',title:'Welcome to your workspace',bodyHtml:'<p>Your approved guide for '+esc(solution)+' is available.</p><p><a href="'+esc(login)+'">Sign in to your workspace</a>. Use your registered email and the sign-in link or code. If email sign-in is unavailable, use the portal password fallback.</p><p><a href="'+esc(guide)+'">Open Help &amp; Learning Center</a> to learn your daily tasks, download your guide, ask for help and confirm receipt.</p><p>Never share passwords or sign-in codes.</p>'};
}
