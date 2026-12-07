import {NextRequest,NextResponse} from 'next/server';
import {requireFactoryPreviewAdminScope} from '@/lib/factory-preview-admin-scope';
import {isFactoryPreviewStorageEnabled,isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS} from '@/lib/modules/registry';
import {drainPrincipalExecution} from '@/lib/ea-principal-execution.mjs';
export const runtime='nodejs';
export const maxDuration=60;
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
  if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1')return response({error:'Unavailable'},404);
  if(!isFactorySyntheticSameOrigin(request))return response({error:'Origin denied'},403);
  const auth=await requireFactoryPreviewAdminScope(request);
  if(!auth.ok)return response({error:auth.error},auth.status);
  const id=request.nextUrl.searchParams.get('projectId')??'';
  if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(id))return response({error:'Invalid project'},400);
  const scope={organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
  try{
    const store=await factoryPreviewStoreFromEnvironment();
    try{
      const result=await drainPrincipalExecution(()=>store.advancePrincipalWork(id,scope,[...MODULE_IDS],[...CHASSIS_STANDARD_MODULE_IDS]));
      if(!result||result.status==='denied')return response({error:'Project unavailable'},404);
      return response({result,releaseAuthorized:false});
    }finally{await store.close().catch(()=>{});}
  }catch{return response({error:'Execution interrupted; persisted work can be resumed'},503);}
}
