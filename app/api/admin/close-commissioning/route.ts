import {createCloseOwnerLedger,requestCloseOwnerEnvelope} from '@/lib/close-owner-ledger.mjs';
import {createEACPLaunch} from '@/lib/eacp-launch';
import Stripe from 'stripe';
import {runAutomatedClose,runCloseProvider,transferCloseProject} from '@/lib/close-provider.mjs';
import {requireFactoryPreviewAdminScope} from '@/lib/factory-preview-admin-scope';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {previewProjectIdForLaunch,previewProjectStateForLaunch} from '@/lib/eacp-preview-project';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireEACPAdminAction} from '@/lib/eacp-admin-access';
import {readEACPStore,updateEACPStore,EACPStoreConflictError} from '@/lib/eacp-store';
import {resolvePublisherScope} from '@/lib/discovery/publisher-rehearsal.mjs';
import {closeCommissioningEnabled,readCloseCommissioning,persistCloseCommissioning} from '@/lib/close-commissioning.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const id=z.string().regex(/^publisher-[a-z0-9-]{1,72}$/);
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('routine'),command:z.enum(['bind','settle','handoff','revoke']),
    envelope:z.object({payload:z.string().max(5500),signature:z.string().max(100)}).strict().optional(),
    slot:z.number().int().min(0).max(2),payload:z.string().max(65536).optional(),
    signature:z.string().max(1024).optional(),handoffId:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict(),
  z.object({action:z.literal('bind'),proposalId:id}).strict(),
  z.object({action:z.literal('settle'),proposalId:id,payload:z.string().max(65536),signature:z.string().max(1024)}).strict(),
  z.object({action:z.literal('handoff'),proposalId:id,handoffId:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
  z.object({action:z.literal('prepare'),proposalId:id}).strict(),
  z.object({action:z.literal('approve'),proposalId:id,termsSha256:z.string().regex(/^[a-f0-9]{64}$/),acceptSyntheticAgreement:z.literal(true)}).strict()
]);
const reply=(data:Record<string,unknown>,status=200)=>NextResponse.json({...data,deliveryEnabled:false,fulfillmentAuthorized:false},{status,headers:{'Cache-Control':'private, no-store'}});
const unavailable=(req:NextRequest)=>!closeCommissioningEnabled(process.env)||req.nextUrl.origin!=='https://'+process.env.VERCEL_URL;
function fail(error:unknown){
  if(error instanceof EACPStoreConflictError)return reply({error:'CLOSE_STORE_CONFLICT_RELOAD'},409);
  const e=error as {code?:string;status?:number};
  if(typeof e?.code==='string'&&/^(CLOSE_|PUBLISHER_PILOT_)[A-Z_]+$/.test(e.code)&&[400,403,404,409,503].includes(e.status??0))
    return reply({error:e.code},e.status);
  return reply({error:'CLOSE_COMMISSIONING_UNAVAILABLE'},503);
}
export async function GET(req:NextRequest){
  if(unavailable(req))return reply({error:'CLOSE_COMMISSIONING_NOT_AVAILABLE'},404);
  try{
    const auth=await requireEACPAdminAction(req);
    if(!auth.ok)return reply({error:auth.error},auth.status);
    const scope=resolvePublisherScope(auth.context,process.env);
    const proposalId=id.safeParse(req.nextUrl.searchParams.get('proposalId'));
    if(!proposalId.success)return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);
    const record=readCloseCommissioning({state:await readEACPStore(auth.context),scope,approvedAccount:process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,proposalId:proposalId.data});
    return reply({record});
  }catch(error){return fail(error);}
}
export async function POST(req:NextRequest){
  if(unavailable(req))return reply({error:'CLOSE_COMMISSIONING_NOT_AVAILABLE'},404);
  if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'CLOSE_SAME_ORIGIN_REQUIRED'},403);
  try{
    const auth=await requireEACPAdminAction(req);
    if(!auth.ok)return reply({error:auth.error},auth.status);
    const raw=await req.text();
    if(raw.length>131072)return reply({error:'CLOSE_COMMAND_TOO_LARGE'},413);
    let value:unknown;
    try{value=JSON.parse(raw);}catch{return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);}
    const command=commands.safeParse(value);
    if(!command.success)return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);
    const input=command.data;
    if(input.action==='routine'){
      const key=process.env.STRIPE_TEST_SECRET_KEY;
      const secret=process.env.EA_CLOSE_TEST_WEBHOOK_SECRET;
      const admin=await requireFactoryPreviewAdminScope(req);
      if(!auth.context||!admin.ok||admin.scope.previewOrganizationId!==auth.context.organizationId||
         admin.scope.actor.email.trim().toLowerCase()!==auth.actorEmail||!admin.scope.portalSlug)
        return reply({error:'CLOSE_ROUTINE_ADMIN_REQUIRED'},403);
      if(input.command!=='revoke'&&(!key||!/^([rs]k)_test_/.test(key)||!secret?.startsWith('whsec_')))
        return reply({error:'CLOSE_TEST_PROVIDER_CONFIGURATION_REQUIRED'},503);
      const store=input.command==='handoff'?await factoryPreviewStoreFromEnvironment():undefined;
      try{
        const oidc=req.headers.get('x-vercel-oidc-token');
        const issued=input.envelope?{envelope:input.envelope,mirrorEnrollmentAllowed:false}:await requestCloseOwnerEnvelope(oidc,input.command);
        const record=await runAutomatedClose({env:process.env,context:auth.context,input:{...input,envelope:issued.envelope},mirrorEnrollmentAllowed:issued.mirrorEnrollmentAllowed,ledger:createCloseOwnerLedger(oidc),
          read:()=>readEACPStore(auth.context),
          update:(fn:Parameters<typeof updateEACPStore>[0])=>updateEACPStore(fn,auth.context),
          stripe:key&&/^([rs]k)_test_/.test(key)?new Stripe(key):undefined,secret,store,portalSlug:admin.scope.portalSlug});
        return reply({record});
      }finally{await store?.close();}
    }
    const scope=resolvePublisherScope(auth.context,process.env);
    if(input.action==='bind'||input.action==='settle'||input.action==='handoff'){
      const key=process.env.STRIPE_TEST_SECRET_KEY;
      const secret=process.env.EA_CLOSE_TEST_WEBHOOK_SECRET;
      if(!key||!/^([rs]k)_test_/.test(key)||!secret?.startsWith('whsec_'))
        return reply({error:'CLOSE_TEST_PROVIDER_CONFIGURATION_REQUIRED'},503);
      const read=()=>readEACPStore(auth.context);
      const record=await runCloseProvider({scope,input,read,secret,stripe:new Stripe(key),
        approvedAccount:process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,
        update:(fn:Parameters<typeof updateEACPStore>[0])=>updateEACPStore(fn,auth.context),
        factory:async(receipt:unknown,exact:unknown)=>{
          const admin=await requireFactoryPreviewAdminScope(req);
          if(!admin.ok||admin.scope.previewOrganizationId!==scope.organizationId||
            admin.scope.actor.email.trim().toLowerCase()!==scope.actorId||!admin.scope.portalSlug)
            throw Error('Factory authorization required');
          const store=await factoryPreviewStoreFromEnvironment();
          try{
            return await transferCloseProject({receipt,exact,read,store,context:auth.context,
              queue:(brief:Parameters<typeof createEACPLaunch>[0],guard:Parameters<typeof createEACPLaunch>[3])=>
                createEACPLaunch(brief,auth.context,scope.actorId,guard),
              portalSlug:admin.scope.portalSlug,projectIdFor:previewProjectIdForLaunch,seedFor:previewProjectStateForLaunch});
          }finally{await store.close();}
        }});
      return reply({record});
    }
    const record=await persistCloseCommissioning({scope,approvedAccount:process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,input:command.data,
      read:()=>readEACPStore(auth.context),update:(mutator:Parameters<typeof updateEACPStore>[0])=>updateEACPStore(mutator,auth.context)});
    return reply({record});
  }catch(error){return fail(error);}
}
