import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { getAIGatewayConfig } from '@/lib/ai/config';
import {assemblePrincipalFromImages} from '@/lib/ea-principal-image-assembly';
import { resolvePrincipalGateway, analyzePrincipalGateway } from '@/lib/factory-principal-gateway.mjs';
import { requireFactoryPreviewAdminScope } from '@/lib/factory-preview-admin-scope';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
import { withFactoryProjectClaim } from '@/lib/factory-project-claim';
import { MODULE_IDS, CHASSIS_STANDARD_MODULE_IDS, getModuleDefinition, moduleHref, type ModuleId } from '@/lib/modules/registry';
import { critiqueScreenshotWithConfiguredProvider, resolveVisionCriticProvider } from '@/lib/experience-creation/vision-critic-provider';
import { composeDirectedWebsite, puckContainsFeatureCards } from '@/lib/layout-composer';
import { drainPrincipalExecution } from '@/lib/ea-principal-execution.mjs';
import { runPrincipalHandoff } from '@/lib/ea-principal-handoff';
import {readPrincipalPresentation,buildPrincipalWebsiteDraft,principalNativeReview} from '@/lib/factory-principal-presentation.mjs';
import { compileFactoryPlan } from '@/lib/factory-principal-plan.mjs';
import { readPrincipalImage, interpretPrincipalVision, mergePrincipalMappings } from '@/lib/factory-principal-vision.mjs';

export const runtime = 'nodejs';
export const maxDuration = 180;
const response = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const enabled = () => isFactoryPreviewStorageEnabled() && process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED === '1';
const validId = (id: string) => /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(id);
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const textOk = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[<>\u0000-\u001f]/.test(value);
const scoped = (p: {projectId:string;organizationId:string;state?:{synthetic?:boolean}} | null, id: string, org: string) =>
  p?.projectId === id && p.organizationId === org && p.state?.synthetic === true;
const catalog = [...MODULE_IDS];
const standard = [...CHASSIS_STANDARD_MODULE_IDS];

export async function GET(request: NextRequest) {
  if (!enabled()) return response({ error: 'Unavailable' }, 404);
  const auth = await requireFactoryPreviewAdminScope(request);
  if (!auth.ok) return response({error:auth.error},auth.status);
  const id = request.nextUrl.searchParams.get('projectId') ?? '';
  if (!validId(id)) return response({error:'Invalid project'},400);
  const scope = {organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
  try {
    const store = await factoryPreviewStoreFromEnvironment();
    try {
      const p = await store.getProject(id,scope);
      if (!p || !scoped(p,id,scope.organizationId)) return response({error:'Project unavailable'},404);
      return response({assembly:p.state?.principalAssembly??null,nativePreview:principalNativeReview(p),revision:p.revision,visionReady:process.env.EA_FACTORY_PRINCIPAL_VISION_ENABLED==='1'&&(resolveVisionCriticProvider().ready||Boolean(resolvePrincipalGateway(getAIGatewayConfig(),request.headers.get('x-vercel-oidc-token'))))});
    } finally { await store.close(); }
  } catch { return response({error:'Scoped read unavailable'},503); }
}

/** Build an internal draft using two actual uploaded synthetic design images. No publication or entitlement writes. */
export async function POST(request: NextRequest) {
  if (!enabled() || process.env.EA_FACTORY_PRINCIPAL_VISION_ENABLED !== '1') return response({error:'Unavailable'},404);
  console.info('[principal-assembly] request received');
  if (!isFactorySyntheticSameOrigin(request)) return response({error:'Origin denied'},403);
  const auth = await requireFactoryPreviewAdminScope(request);
  if (!auth.ok) return response({error:auth.error},auth.status);
  const id = request.nextUrl.searchParams.get('projectId') ?? '';
  if (!validId(id)) return response({error:'Invalid project'},400);
  const scope = {organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
  const length = Number(request.headers.get('content-length'));
  if (!Number.isInteger(length) || length<=0 || length>3400000) return response({error:'Bounded multipart content required'},413);
  let form: FormData;
  try { form=await request.formData(); } catch {return response({error:'Invalid multipart form'},400);}
  const site = form.get('website'), portal = form.get('portal');
  const businessName = form.get('businessName');
  let requirements: unknown;
  try {requirements=JSON.parse(String(form.get('businessRequirements')));} catch {return response({error:'Invalid business requirements'},400);}
  if (!(site instanceof File) || !(portal instanceof File) || site.size>1500000 || portal.size>1500000 ||
      !textOk(businessName,120) || !Array.isArray(requirements) || requirements.length<1 || requirements.length>20 ||
      !requirements.every(r=>textOk(r,300)) || form.get('syntheticOnly')!=='yes') return response({error:'Two synthetic images, business name and explicit requirements required'},400);
  const reqs: string[] = requirements;
  const siteBytes=Buffer.from(await site.arrayBuffer()), portalBytes=Buffer.from(await portal.arrayBuffer());
  let siteMeta, portalMeta;
  try {siteMeta=readPrincipalImage(siteBytes,site.type);portalMeta=readPrincipalImage(portalBytes,portal.type);} catch {return response({error:'Unsupported image'},400);}
  if(siteMeta.sha256===portalMeta.sha256)return response({error:'Distinct images required'},400);
  const gateway=resolvePrincipalGateway(getAIGatewayConfig(),request.headers.get('x-vercel-oidc-token'));
  const direct=resolveVisionCriticProvider();
  if(!direct.ready&&!gateway)return response({error:'Vision provider is not configured for Preview'},503);
  const analyze=(base64:string,mime:string,prompt:string)=>gateway?analyzePrincipalGateway(gateway,base64,mime,prompt):critiqueScreenshotWithConfiguredProvider(base64,mime,prompt);
  const requestDigest=digest({site:siteMeta.sha256,portal:portalMeta.sha256,businessName,reqs,version:1});
  try {
    const store = await factoryPreviewStoreFromEnvironment();
    try {
      const initial = await store.getProject(id,scope);
      if (!initial || !scoped(initial,id,scope.organizationId)) return response({error:'Project unavailable'},404);
      const claimed = await withFactoryProjectClaim(id,async()=>{
        const p=await store.getProject(id,scope);
        if(!p||!scoped(p,id,scope.organizationId))return response({error:'Project unavailable'},404);
        if(p.status!=='ACTIVE')return response({error:'Project paused or inactive'},409);
        if(p.state?.principalAssembly?.requestDigest===requestDigest){
          let executionStatus='review-required';
          if(process.env.VERCEL_GIT_COMMIT_REF==='ea/principal-execution-20261207'){
            try{executionStatus=(await runPrincipalHandoff(store,id,scope)).status;}catch{executionStatus='interrupted-resumable';}
          }
          const latest=await store.getProject(id,scope);
          return response({assembly:p.state.principalAssembly,replay:true,revision:latest?.revision??p.revision,executionStatus});
        }
        if(p.state?.principalAssembly)return response({error:'Existing assembly requires review before replacement'},409);
        const assembly=await assemblePrincipalFromImages({p,id,businessName,reqs,siteBytes,portalBytes,siteMeta,portalMeta,siteMime:site.type,portalMime:portal.type,requestDigest,analyze});
        const saved=await store.savePrincipalAssembly(id,p.revision,assembly,scope);
        if(!saved||!scoped(saved,id,scope.organizationId))return response({error:'Assembly save unavailable'},503);
        // Automatically prepare the scoped fictional handoff on the authorized Preview branch. Independent approval is not performed.
        let executionStatus='queued';
        try{
          const result=process.env.VERCEL_GIT_COMMIT_REF==='ea/principal-execution-20261207'
            ?await runPrincipalHandoff(store,id,scope)
            :await drainPrincipalExecution(()=>store.advancePrincipalWork(id,scope,catalog,standard));
          executionStatus=result?.status??'review-required';
        }catch{executionStatus='interrupted-resumable';}
        const latest=await store.getProject(id,scope);
        console.info('[principal-assembly] draft saved',{projectId:id,executionStatus});
        return response({assembly:saved.state.principalAssembly,replay:false,revision:latest?.revision??saved.revision,executionStatus},201);
      });
      return claimed.acquired?claimed.result:response({error:'Project busy'},409);
    } finally {await store.close();}
  } catch(error) {console.error('[principal-assembly] failed',{projectId:id,name:error instanceof Error?error.name:'Unknown'});return response({error:'Assembly blocked or unavailable'},503);}
}
