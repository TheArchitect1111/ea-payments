import {createHash} from 'node:crypto';
import {z} from 'zod';
import {FactorySolutionSnapshot,type FactorySolution} from './factory-preview-delivery-artifact';
import {buildPrincipalWebsiteDraft} from './factory-principal-presentation.mjs';
import type {Data} from '@measured/puck';

const RecordId=z.string().regex(/^rec[A-Za-z0-9]{3,}$/);
const ProjectId=z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{2,95}$/).refine(v=>!/^proj-syn-|^synthetic-|^preview-/i.test(v));
const Slug=z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/).refine(v=>!/^ea-factory-preview-|^demo-|^synthetic-/i.test(v));
const Hash=z.string().regex(/^[a-f0-9]{64}$/);
const Actor=z.string().email().max(254).transform(v=>v.toLowerCase());
const Scope=z.object({organizationId:RecordId,projectId:ProjectId,portalSlug:Slug,clientRecordId:RecordId,launchId:ProjectId}).strict();
export const PrincipalLiveScope=Scope;
const Payload=z.object({scope:Scope,solution:FactorySolutionSnapshot,admitted:z.array(z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)).min(3).max(23),websiteDigest:Hash,packagePurchased:z.string().min(1).max(150),commerceOfferId:z.string().max(150).optional()}).strict();
export const PrincipalLiveRecord=z.object({version:z.literal(1),payload:Payload,digest:Hash,preparedBy:Actor,approvedBy:Actor.optional(),status:z.enum(['prepared','approved','publishing','published']),siteUrl:z.string().url().optional()}).strict();
export type LiveRecord=z.infer<typeof PrincipalLiveRecord>;
export type LiveScope=z.infer<typeof Scope>;
export type LivePayload=z.infer<typeof Payload>;
export function livePrincipalEnabled(env:NodeJS.ProcessEnv=process.env){return env.VERCEL==='1'&&env.VERCEL_ENV==='production'&&env.EA_FACTORY_PRINCIPAL_LIVE_ENABLED==='1'&&env.EA_FACTORY_PREVIEW_STORAGE!=='1';}
function ordered(v:any):any{return Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,ordered(x)])):v}
export const liveDigest=(v:unknown)=>createHash('sha256').update(JSON.stringify(ordered(v))).digest('hex');
export const liveRecordId=(s:Pick<LiveScope,'organizationId'|'projectId'>)=>'principal-live-'+liveDigest([s.organizationId,s.projectId]);
export const livePageId=(p:LivePayload)=>'exp-home-principal-'+liveDigest([p.scope.organizationId,p.scope.projectId,p.websiteDigest]).slice(0,32);
export function buildLivePrincipalWebsite(solution:FactorySolution,slug:string):Data{
 const s=FactorySolutionSnapshot.parse(solution);Slug.parse(slug);
 // Unverified commercial claims from reference images never reach a live site.
 const presentation={...s.website.presentation,sections:s.website.presentation.sections.filter(r=>r.kind!=='proof'&&r.kind!=='pricing')};
 const w=buildPrincipalWebsiteDraft({},s.website.brand,{...s.website,presentation}) as Data;
 const root=w.root as {props:Record<string,unknown>};
 root.props={...root.props,principalPresentation:{layout:presentation.layout,tone:presentation.tone,density:presentation.density}};
 const login='/portal/login?next='+encodeURIComponent('/portal/'+slug);
 for(const b of w.content){
  if(b.type==='EASiteNav'||b.type==='EAHero'){b.props.ctaLabel='Open your workspace';b.props.ctaHref=login;}
  if(b.type==='EATextSection'&&b.props.anchorId==='principal-contact'&&!presentation.sections.some(r=>r.kind==='contact'))b.props.body='Sign in to your workspace to access updates and next steps.';
  if(b.type==='EASiteFooter'){b.props.tagline='';b.props.note='';}
 }
 return w;
}
export function createLiveRecord(payload:LivePayload,actor:string):LiveRecord{
 const p=Payload.parse(payload);
 if(new Set(p.admitted).size!==p.admitted.length||!p.solution.portal.modules.every(m=>p.admitted.includes(m.id)))throw Error('Module coverage mismatch');
 if(liveDigest(buildLivePrincipalWebsite(p.solution,p.scope.portalSlug))!==p.websiteDigest)throw Error('Website digest mismatch');
 return PrincipalLiveRecord.parse({version:1,payload:p,digest:liveDigest(p),preparedBy:actor,status:'prepared'});
}
export function checkedLiveRecord(raw:unknown,scope:LiveScope):LiveRecord{
 const r=PrincipalLiveRecord.parse(raw);
 if(liveDigest(r.payload.scope)!==liveDigest(Scope.parse(scope))||r.digest!==liveDigest(r.payload)||r.payload.websiteDigest!==liveDigest(buildLivePrincipalWebsite(r.payload.solution,scope.portalSlug)))throw Error('Reviewed content or scope changed');
 if(r.status!=='prepared'&&(!r.approvedBy||r.approvedBy===r.preparedBy))throw Error('Independent approval required');
 return r;
}
export function approveLiveRecord(raw:LiveRecord,scope:LiveScope,actor:string,digest:string,reviewed:boolean):LiveRecord{
 const r=checkedLiveRecord(raw,scope);const reviewer=Actor.parse(actor);
 if(r.digest!==digest||!reviewed||reviewer===r.preparedBy)throw Error('Independent review of exact digest required');
 if(r.status!=='prepared')throw Error('Already reviewed');
 return {...r,approvedBy:reviewer,status:'approved'};
}
export function canReleaseLiveRecord(raw:LiveRecord,scope:LiveScope,digest:string){
 const r=checkedLiveRecord(raw,scope);
 if(r.digest!==digest||r.status==='prepared')throw Error('Release approval required');
 return r;
}
export function verifyLiveInstallation(plan:readonly string[],prior:{portalSlug:string;state:string;admitted:readonly string[]}|null,portalSlug:string,active:readonly string[],packageActive:readonly string[]){
 if(prior&&prior.portalSlug!==portalSlug)throw Error('Installation tenant mismatch');
 if(prior?.state==='installed'){
  if(plan.some(id=>!prior.admitted.includes(id)||!active.includes(id)))throw Error('Existing installation does not cover approved plan');
  return 'reuse';
 }
 if(prior&&(prior.state!=='installing'||liveDigest([...prior.admitted].sort())!==liveDigest([...plan].sort())))throw Error('Conflicting in-progress installation');
 if(packageActive.some(id=>!plan.includes(id)))throw Error('Existing entitlements would be removed');
 return 'install';
}
