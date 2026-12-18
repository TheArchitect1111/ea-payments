import 'server-only';
import { Pool } from 'pg';
import { guardBrick } from '@/lib/bricks/access';
import { findMembership } from '@/lib/memberships';
import { findOrganizationByPortalSlug } from '@/lib/organizations';
import { listEntitlementsForOrg } from '@/lib/entitlements';
import { assertPreviewIdentity, resolveClassActor, createHostedClassStore } from './hosted-preview.mjs';
import { createOptimisticTransaction } from './workflows.mjs';
import { createClassCore } from './core.mjs';
import { createLearningDelivery } from './learning-delivery.mjs';
import { createLessonWorkspace } from './lesson-workspace.mjs';
import { projectLearningWorkspace, createPortalActions } from './portal-workspace.mjs';

const PROJECT='yztqlovfkunwfwkfhhzs';
const BRANCH='ea/academy-class-brick-20261218';
let pool;
export function academyEnabled(){
 return process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF===BRANCH&&process.env.EA_ACADEMY_HOSTED_PREVIEW_ENABLED==='true';
}
function getPool(){
 if(!academyEnabled())throw Error('Preview disabled');
 const raw=process.env.EA_ACADEMY_PREVIEW_DATABASE_URL,ca=process.env.EA_ACADEMY_PREVIEW_DATABASE_CA;
 if(!raw||!ca||!ca.includes('-----BEGIN CERTIFICATE-----'))throw Error('Connection not configured');
 const url=new URL(raw),host=process.env.EA_ACADEMY_PREVIEW_POOLER_HOST;
 const direct=url.hostname==='db.'+PROJECT+'.supabase.co'&&url.username==='ea_academy_preview_runtime';
 const pooled=host&&/^aws-[0-9]+-[a-z]{2}-[a-z]+-[0-9]+\.pooler\.supabase\.com$/.test(host)&&url.hostname===host&&url.username==='ea_academy_preview_runtime.'+PROJECT;
 if(!['postgres:','postgresql:'].includes(url.protocol)||!(direct||pooled)||url.port!=='5432'||url.pathname!=='/postgres'||!url.password||url.search||url.hash)throw Error('Dedicated preview connection required');
 pool??=new Pool({connectionString:raw,ssl:{ca,rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
 return pool;
}
export async function openAcademyWorkspace(req,slug){
 if(!academyEnabled())return {response:Response.json({error:'Academy preview unavailable'},{status:404})};
 const access=await guardBrick(req,slug,'training','viewer');
 if(!access.ok)return {response:access.response};
 const {tenant,session}=access;
 const org=await findOrganizationByPortalSlug(slug);
 const grants=await listEntitlementsForOrg(tenant.organizationId);
 if(org?.id!==tenant.organizationId||org.status!=='Active'||!grants.some(e=>e.organizationId===tenant.organizationId&&e.moduleId==='training'&&e.status==='active'))return {response:Response.json({error:'Academy access unavailable'},{status:403})};
 const store=createHostedClassStore({pool:getPool(),environment:'preview',enabled:true,projectRef:PROJECT,verifyIdentity:assertPreviewIdentity});
 // Revalidate membership and explicit educational grant for each application operation.
 const authenticate=async(current,scope)=>{
  const member=await findMembership(current.email,scope.organizationId);
  const grant=member?await store.readGrant(scope,member.id):null;
  return resolveClassActor({tenant:scope,session:current,membership:member,grant});
 };
 let actor;try{actor=await authenticate(session,tenant)}catch{return {response:Response.json({error:'Academy access denied'},{status:403})}}
 const tx=createOptimisticTransaction({read:store.read,compareAndSwap:store.compareAndSwap,maxAttempts:4});
 const core=createClassCore({tenant,authenticate,transact:tx});
 const delivery=createLearningDelivery({tenant,authenticate,transact:tx,clock:()=>new Date().toISOString()});
 const lessons=createLessonWorkspace({tenant,authenticate,transact:tx});
 const svc=createPortalActions({core,delivery,lessons,actor,session,readState:async()=>{const r=await store.read(tenant);if(!r)throw Error('Workspace not provisioned');return r.state},project:projectLearningWorkspace});
 return {service:svc};
}
