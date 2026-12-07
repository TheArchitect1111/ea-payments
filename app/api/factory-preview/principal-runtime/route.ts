import {NextRequest,NextResponse} from 'next/server';
import {requireFactoryPreviewAdminScope} from '@/lib/factory-preview-admin-scope';
import {isFactoryPreviewStorageEnabled,isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS} from '@/lib/modules/registry';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
  if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1')return response({error:'Unavailable'},404);
  if(!isFactorySyntheticSameOrigin(request))return response({error:'Origin denied'},403);
  const auth=await requireFactoryPreviewAdminScope(request);
  if(!auth.ok)return response({error:auth.error},auth.status);
  const id=request.nextUrl.searchParams.get('projectId')??'';
  if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(id))return response({error:'Invalid project'},400);
  const length=Number(request.headers.get('content-length'));
  if(!Number.isInteger(length)||length<1||length>4096)return response({error:'Bounded JSON required'},413);
  let action:unknown;
  try{action=JSON.parse(await request.text());}catch{return response({error:'Invalid JSON'},400);}
  const scope={organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
  try{
    const store=await factoryPreviewStoreFromEnvironment();
    try{
      const result=await store.applyPrincipalRuntime(id,scope,[...MODULE_IDS],[...CHASSIS_STANDARD_MODULE_IDS],action);
      if(!result||result.status==='denied')return response({error:'Project unavailable'},404);
      if(!result.runtime)return response({error:result.status},409);
      return response({result,releaseAuthorized:false});
    }finally{await store.close().catch(()=>{});}
  }catch{return response({error:'Synthetic runtime unavailable'},503);}
}
