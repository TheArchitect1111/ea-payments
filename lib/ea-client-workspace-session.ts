import {cookies} from 'next/headers';
import {resolveFactoryPreviewPrincipal} from '@/lib/factory-preview-identity';
import {isFactoryPreviewStorageEnabled,resolveFactoryWorkflowProjectId} from '@/lib/factory-synthetic-project-access.mjs';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {runClientWorkspace} from '@/lib/ea-client-workspace';
import {scopedClientWorkspace} from '@/lib/ea-preview-workspace-actor';
export async function clientWorkspaceForSession(slug:string,projectId:string,submit:boolean){
 if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207'||!resolveFactoryWorkflowProjectId(projectId))return null;
 const principal=resolveFactoryPreviewPrincipal({cookies:await cookies()},slug,'client');
 if(!principal)return null;
 const store=await factoryPreviewStoreFromEnvironment();
 try{return await scopedClientWorkspace(store,principal,projectId,submit,runClientWorkspace)}
 finally{await store.close().catch(()=>{})}
}
export function workspaceFailure(error:unknown){
 const e=error as {name?:string;code?:string;status?:number;message?:string};
 // Log only a bounded, non-secret classification, never credentials or SQL text.
 console.warn('[ea-client-workspace]',{name:typeof e?.name==='string'?e.name.slice(0,60):'Unknown',code:typeof e?.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:undefined,status:typeof e?.status==='number'?e.status:undefined});
}
