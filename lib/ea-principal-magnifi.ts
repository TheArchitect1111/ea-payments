import type {CaptureRecord} from './capture-records';
import type {ScrapedPage} from './firecrawl';
import {classifyResource,computeEaFitScore} from './resource-radar';
import {scoreOpportunity,buildAnalysisSummary} from './opportunity-engine';
import {analyzeBusinessOpportunity,formatScoresLine} from './simplifi-business-analysis';
import {generateRecommendations,formatRecommendationSummary} from './recommendation-engine';
import {generateBlueprintStub,formatBlueprintSummary} from './blueprint-generator';
import {buildMagnifiExperience} from './magnifi-experience-engine';

type Scope={organizationId:string;portalSlug:string};
type RoutedCapture=Scope&{id:string;kind:string;state:string;outcome:string;identity:string;confirmationSent:boolean};
/** Isolated deterministic review using the same pure analysis, blueprint and Magnifi
 * engines as the live capture pipeline. No fetch, storage, notification or sharing. */
export function buildPrincipalMagnifiReview(scope:Scope,capture:RoutedCapture){
 if(capture.organizationId!==scope.organizationId||capture.portalSlug!==scope.portalSlug||
    capture.kind!=='simplifi'||capture.state!=='routed'||capture.outcome!=='magnifi-review'||
    capture.identity!=='principal-fictional-opportunity-v1'||capture.confirmationSent!==false||
    !/^capture-simplifi-[a-f0-9]{64}$/.test(capture.id))throw Error('Scoped routed fixture required');
 const page:ScrapedPage={url:'upload://principal-fictional-opportunity.txt',title:'Fictional Studio',
 description:'A small business consulting studio reviewing its client onboarding and communications.',
 markdown:'Fictional small business consulting studio. Services include training and coaching. Staff manually transfer customer inquiries from spreadsheets and duplicate workflows. A client portal, dashboard, onboarding checklist, newsletter, and status updates could improve coordination. The business wants to automate follow-up and improve customer experience. These are fictional test inputs, not verified business claims.',
 source:'fallback'};
 const classification=classifyResource(page.url,page);
 const fit=computeEaFitScore(classification,page);
 const scores=scoreOpportunity(classification,page,fit);
 const analysis=analyzeBusinessOpportunity(page,classification,fit);
 const recommendations=generateRecommendations(classification,page,scores);
 const blueprint=generateBlueprintStub(page.url,page,classification,scores,recommendations);
 // Stable ID and timestamp make the persisted test receipt replayable.
 blueprint.blueprintId='BP-PRINCIPAL-FIXTURE';
 blueprint.generatedAt='2026-01-01T00:00:00.000Z';
 const record:CaptureRecord={id:capture.id,captureId:capture.id,title:page.title,captureType:'Opportunity',source:'Synthetic Principal fixture',priority:scores.priority,status:'Routed',dateCaptured:blueprint.generatedAt,category:classification.category,analysisSummary:buildAnalysisSummary(page,classification,scores)+'\n'+formatScoresLine(analysis.scores),productAlignment:classification.productAlignment,eaFitScore:fit,opportunityScore:scores.opportunityScore,blueprintTemplate:recommendations.template.name,recommendationSummary:formatRecommendationSummary(recommendations),blueprintSummary:formatBlueprintSummary(blueprint)};
 const experience=buildMagnifiExperience(record);
 const expected=['opening-reveal','hidden-opportunity','future-state','possibility','mission-control','priorities','first-step'];
 if(experience.captureId!==capture.id||experience.acts.length!==expected.length||!expected.every((id,i)=>experience.acts[i]?.id===id&&experience.acts[i]?.headline&&experience.acts[i]?.body)||
    blueprint.roadmap.length!==3||!recommendations.priorities.length||![fit,scores.opportunityScore].every(n=>Number.isFinite(n)&&n>=0&&n<=100))throw Error('Magnifi review incomplete');
 return {version:1,scope:'synthetic-analysis-review',captureId:capture.id,template:experience.templateName,fit,opportunity:scores.opportunityScore,acts:experience.acts.map(a=>({id:a.id,title:a.headline,body:a.body})),roadmap:blueprint.roadmap,releaseAuthorized:false,shared:false};
}
