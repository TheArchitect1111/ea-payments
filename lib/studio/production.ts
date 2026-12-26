import {CreativeDirection,StudioProjectType,directions,premiumGate} from './design-system';

export type StudioAsset={id:string;kind:'logo'|'photo'|'heritage'|'qr'|'icon';url?:string;approved:boolean;label:string};
export type StudioBrief={title:string;projectType:StudioProjectType;industry?:string;keywords?:string[];facts:string[];assets:StudioAsset[];outputs:string[];requestedDirection?:CreativeDirection;audience?:string;referenceSignals?:string[];nonNegotiables?:string[]};
export type StudioPlan={direction:CreativeDirection;directionName:string;agents:string[];renderer:string;productionSteps:string[];requiredChecks:string[];status:'READY_TO_RENDER'|'BLOCKED';blockers:string[];firstRenderTarget:number;artifactContract:string[]};

export function chooseDirection(brief:StudioBrief):CreativeDirection{if(brief.requestedDirection)return brief.requestedDirection;const hay=[brief.industry,...(brief.keywords||[]),brief.title].filter(Boolean).join(' ').toLowerCase();if(/sport|golf|basketball|football|athlete|tournament/.test(hay)&&/heritage|fraternity|chapter|alumni|kappa/.test(hay))return 'sports-editorial-heritage';if(/sport|event|concert|festival|tournament/.test(hay))return 'cinematic-event';if(/heritage|fraternity|chapter|alumni|institution/.test(hay))return 'heritage-institutional';if(/executive|corporate|business|professional/.test(hay))return 'corporate-modern';return 'luxury-editorial';}
function requiredAssetKinds(direction:CreativeDirection,projectType:StudioProjectType){const base:StudioAsset['kind'][]=['logo'];if(direction==='sports-editorial-heritage')base.push('photo','heritage');if(projectType==='event-creative'||projectType==='landing-page')base.push('qr');return [...new Set(base)];}
function artifactContract(brief:StudioBrief){switch(brief.projectType){case'event-creative':return['Poster/flyer, not webpage','3-second comprehension','One dominant hero image','Event identity + date/time + price/format/location visible without scrolling','One dominant CTA with scannable QR','Graphic energy appropriate to promotion','No long-form landing-page copy'];case'landing-page':return['Narrative scroll permitted','Hero establishes value and event identity','Progressive disclosure','CTA repeated at logical decision points'];case'website':return['Multi-section narrative','Clear navigation','Responsive conversion journey'];case'portal':return['Task-first interface','Persistent orientation','Next action obvious'];default:return['Presentation hierarchy','One idea per visual beat','Executive readability'];}}
export function buildStudioPlan(brief:StudioBrief):StudioPlan{const direction=chooseDirection(brief),required=requiredAssetKinds(direction,brief.projectType),blockers:string[]=[];for(const kind of required){if(!brief.assets.some(a=>a.kind===kind&&a.approved))blockers.push(`Missing approved ${kind} asset`)}if(!brief.facts.length)blockers.push('No verified facts supplied');if(!brief.outputs.length)blockers.push('No output formats supplied');if(!brief.audience)blockers.push('Audience not defined');if(!brief.referenceSignals?.length)blockers.push('Reference/style signals not defined');return{direction,directionName:directions[direction].name,agents:['Creative Director','Brand Guardian','Production','Visual QA','Conversion'],renderer:'EA Design Studio Orchestrator',productionSteps:['Classify artifact before styling','Extract reference signals and audience expectations','Lock verified facts and non-negotiables','Lock approved assets and subject requirements','Create three internal composition candidates','Creative Director selects strongest candidate','Brand Guardian rejects identity/subject violations','Render exact target dimensions','Visual QA inspects actual render','Conversion agent runs 3-second comprehension test','Internally revise until score >=9.0','Deploy only approved render','Verify live route matches approved render'],requiredChecks:premiumGate.map(g=>g.label),status:blockers.length?'BLOCKED':'READY_TO_RENDER',blockers,firstRenderTarget:9,artifactContract:artifactContract(brief)};}

export type RenderEvidence={approvedAssetIds:string[];hasPrimaryImage:boolean;hasHeritageImage:boolean;hasRequiredQr:boolean;overflowCount:number;collisionCount:number;brokenImageCount:number;contrastFailures:number;mobileReviewed:boolean;desktopReviewed:boolean;printReviewed:boolean;purposeClear:boolean;creativeScore:number;brandScore:number;artifactClassCorrect?:boolean;threeSecondComprehension?:boolean;referenceMatchScore?:number;subjectRequirementsMet?:boolean;liveVerified?:boolean;originalityVerified?:boolean;compositionVerified?:boolean;assetRightsVerified?:boolean;deliveryTarget?:'draft'|'live'};

const validScore=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=9&&value<=10;
const isNonemptyString=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0;
const isStringArray=(value:unknown):value is string[]=>Array.isArray(value)&&value.every(isNonemptyString);

/** Preliminary evaluation only. A passing result cannot authorize publication or certify provenance. */
export function evaluatePremiumGate(brief:StudioBrief,e:RenderEvidence){
 const failures:string[]=[];
 const blocked=()=>({pass:false,status:'BLOCKED' as const,approvalAuthorized:false as const,failures});
 if(!brief||!e||typeof brief!=='object'||typeof e!=='object'){failures.push('Brief and render evidence required');return blocked();}
 if(!isNonemptyString(brief.title)||!['website','landing-page','portal','event-creative','presentation'].includes(brief.projectType)||!Array.isArray(brief.assets)||!isStringArray(brief.facts)||!isStringArray(brief.outputs)||!isStringArray(brief.referenceSignals)||!isNonemptyString(brief.audience)|| (brief.keywords!==undefined&&!isStringArray(brief.keywords)) || (brief.industry!==undefined&&typeof brief.industry!=='string') || (brief.requestedDirection!==undefined&&!Object.prototype.hasOwnProperty.call(directions,brief.requestedDirection))){
  failures.push('Invalid Studio brief');return blocked();
 }
 if(brief.assets.some(a=>!a||!isNonemptyString(a.id)||!isNonemptyString(a.label)||!['logo','photo','heritage','qr','icon'].includes(a.kind)||typeof a.approved!=='boolean')||new Set(brief.assets.map(a=>a.id)).size!==brief.assets.length){
  failures.push('Invalid or duplicate Studio assets');return blocked();
 }
 const plan=buildStudioPlan(brief),direction=plan.direction;
 failures.push(...plan.blockers);
 if(!isStringArray(e.approvedAssetIds)||brief.assets.filter(a=>a.approved).some(a=>!e.approvedAssetIds.includes(a.id)))failures.push('Not all approved assets are represented in the render');
 if(direction==='sports-editorial-heritage'&&e.hasPrimaryImage!==true)failures.push('Primary sports photography missing');
 if(direction==='sports-editorial-heritage'&&e.hasHeritageImage!==true)failures.push('Heritage imagery missing');
 if((brief.projectType==='event-creative'||brief.projectType==='landing-page')&&e.hasRequiredQr!==true)failures.push('Required QR code missing');
 if(e.overflowCount!==0||e.collisionCount!==0)failures.push('Clipping, overflow or collision checks missing or failed');
 if(e.brokenImageCount!==0)failures.push('Broken-image check missing or failed');
 if(e.contrastFailures!==0)failures.push('Contrast check missing or failed');
 if(e.mobileReviewed!==true||e.desktopReviewed!==true||e.printReviewed!==true)failures.push('All target formats have not been visually reviewed');
 if(e.purposeClear!==true)failures.push('Purpose or next action is unclear');
 if(e.artifactClassCorrect!==true)failures.push('Artifact class check missing or failed');
 if(e.threeSecondComprehension!==true)failures.push('3-second comprehension check missing or failed');
 if(!validScore(e.referenceMatchScore))failures.push('Reference/style match requires a finite score from 9 to 10');
 if(e.subjectRequirementsMet!==true)failures.push('Subject/representation check missing or failed');
 if(e.originalityVerified!==true)failures.push('Originality check missing or failed: generic, templated or visibly AI-generated artwork is unacceptable');
 if(e.compositionVerified!==true)failures.push('Composition check missing or failed');
 if(e.assetRightsVerified!==true)failures.push('Asset rights check missing or failed');
 if(!validScore(e.creativeScore))failures.push('Creative score requires a finite value from 9 to 10');
 if(!validScore(e.brandScore))failures.push('Brand integrity score requires a finite value from 9 to 10');
 if(e.deliveryTarget!=='draft'&&e.deliveryTarget!=='live')failures.push('Delivery target must be specified');
 if(e.liveVerified===false||(e.deliveryTarget==='live'&&e.liveVerified!==true))failures.push('Live route verification missing or failed');
 return {pass:failures.length===0,status:failures.length?'BLOCKED' as const:'REVIEW_READY' as const,approvalAuthorized:false as const,failures,creativeScore:e.creativeScore,brandScore:e.brandScore};
}
