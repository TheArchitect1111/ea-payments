import { NextRequest, NextResponse } from 'next/server';
import { requireFactoryPreviewAdminScope } from '@/lib/factory-preview-admin-scope';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
import { MODULE_IDS, CHASSIS_STANDARD_MODULE_IDS } from '@/lib/modules/registry';
import { evaluatePrincipalSupervision, readWithBoundedRecovery } from '@/lib/ea-principal-supervision.mjs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:NextRequest){
  if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1')return response({error:'Unavailable'},404);
  const auth=await requireFactoryPreviewAdminScope(request);
  if(!auth.ok)return response({error:auth.error},auth.status);
  const projectId=request.nextUrl.searchParams.get('projectId')??'';
  if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(projectId))return response({error:'Invalid project'},400);
  const scope={organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
  const outcome=await readWithBoundedRecovery(async()=>{
    const store=await factoryPreviewStoreFromEnvironment();
    try{return await store.readPrincipalSnapshot(projectId,scope,true);}
    finally{await store.close().catch(()=>{});}
  });
  if(!outcome.ok)return response({error:'Scoped supervision unavailable',attempts:outcome.attempts,disposition:outcome.disposition},503);
  if(!outcome.value)return response({error:'Project unavailable'},404);
  const report=evaluatePrincipalSupervision({...outcome.value,scope:{projectId,organizationId:scope.organizationId},catalog:[...MODULE_IDS],standard:[...CHASSIS_STANDARD_MODULE_IDS]});
  if(!report)return response({error:'Project unavailable'},404);
  return response({report,readAttempts:outcome.attempts,generatedAt:new Date().toISOString()});
}
