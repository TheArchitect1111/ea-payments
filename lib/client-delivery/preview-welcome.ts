import 'server-only';
import {createHash} from 'node:crypto';
import {resolveFactoryPreviewPrincipal,factoryPreviewIdentityReady} from '@/lib/factory-preview-identity';
import {scopedClientWorkspace} from '@/lib/ea-preview-workspace-actor';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {acknowledgmentIdentity,validateAcknowledgment,createAcknowledgment} from './welcome-kit-acknowledgment.mjs';
import {welcomeKitPlainText} from './approved-welcome-kit.mjs';

// Generated from the frozen verifier. Never serve a snapshot unless its exact
// published artifact is still accessible to this signed-in client.
const fixtures=[
  {
    "guide": {
      "solution": "Fictional alpha welcome rehearsal",
      "outcome": "Practice opening your workspace",
      "firstTask": "Open your fictional workspace",
      "support": "Fictional support only",
      "release": "90dc23ff65a256f59a9ff5471ae0f1ccabeba7a86c1228f7c2c888ec28607a66",
      "approvedAt": "2026-12-12T00:00:00.000Z",
      "quickStart": [
        {
          "title": "Open your fictional workspace",
          "route": "/portal/ea-factory-preview-alpha",
          "steps": [
            "Select Dashboard."
          ],
          "expected": "The fictional workspace opens."
        }
      ],
      "guide": [
        {
          "title": "Open your fictional workspace",
          "route": "/portal/ea-factory-preview-alpha",
          "steps": [
            "Select Dashboard."
          ],
          "expected": "The fictional workspace opens."
        }
      ],
      "limitations": [
        "Synthetic test only; no live functionality is certified."
      ]
    },
    "sha256": "eada1e8f417361647fe9da8052aab0de6022df0dd867ea302255e17c9da3aed0"
  },
  {
    "guide": {
      "solution": "Fictional beta welcome rehearsal",
      "outcome": "Practice opening your workspace",
      "firstTask": "Open your fictional workspace",
      "support": "Fictional support only",
      "release": "869cef028600ea5ae87771681f5a4ad0ed2313c0b38a07ac33246a02409dd850",
      "approvedAt": "2026-12-12T00:00:00.000Z",
      "quickStart": [
        {
          "title": "Open your fictional workspace",
          "route": "/portal/ea-factory-preview-beta",
          "steps": [
            "Select Dashboard."
          ],
          "expected": "The fictional workspace opens."
        }
      ],
      "guide": [
        {
          "title": "Open your fictional workspace",
          "route": "/portal/ea-factory-preview-beta",
          "steps": [
            "Select Dashboard."
          ],
          "expected": "The fictional workspace opens."
        }
      ],
      "limitations": [
        "Synthetic test only; no live functionality is certified."
      ]
    },
    "sha256": "e51ca49f4e28565a68bb334f555782edd3ea99340bee3158b725660afcc696ba"
  }
];
type Principal=NonNullable<ReturnType<typeof resolveFactoryPreviewPrincipal>>;
export async function previewWelcome(principal:Principal,projectId:string,version?:string){
 if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.EA_FACTORY_PREVIEW_STORAGE!=='1'||
    process.env.VERCEL_GIT_COMMIT_REF!=='ea/welcome-kit-hosted-cert-20261212'||!factoryPreviewIdentityReady()||
    principal.realm!=='client'||principal.actor.role!=='viewer')return null;
 const index=['alpha','beta'].findIndex(n=>projectId==='proj-syn-welcome-kit-'+n+'-20261212'&&
    principal.portalSlug==='ea-factory-preview-'+n&&principal.previewOrganizationId==='org_preview_ea-factory-'+n);
 if(index<0)return null;
 const {guide,sha256}=fixtures[index];
 const tenant={organizationId:principal.previewOrganizationId,portalSlug:principal.portalSlug};
 const identity=acknowledgmentIdentity(tenant,'viewer',principal.actor.email,guide);
 if(version!==undefined&&version!==identity.guideVersion)return null;
 const store=await factoryPreviewStoreFromEnvironment();
 try{
   const delivery=await store.readDelivery(projectId,tenant.portalSlug,{organizationId:tenant.organizationId,actor:principal.actor});
   if(delivery?.status!=='published'||delivery.sha256!==sha256||
      createHash('sha256').update(delivery.artifact).digest('hex')!==sha256)return null;
   const body=JSON.parse(delivery.artifact).documents[0].body;
   if(body!==welcomeKitPlainText(guide))return null;
   const result=await scopedClientWorkspace(store,principal,projectId,version!==undefined,
     (scope:typeof tenant,prior:Record<string,unknown>,submit:boolean)=>{
       if(scope.organizationId!==tenant.organizationId||scope.portalSlug!==tenant.portalSlug||
          Object.keys(prior).some(k=>k!==identity.id))throw Error('Scope mismatch');
       const previous=prior[identity.id];
       if(previous!==undefined&&!validateAcknowledgment(previous,identity))throw Error('Receipt mismatch');
       const row=previous??(submit?createAcknowledgment(identity,version,new Date().toISOString()):null);
       return {records:row?{[identity.id]:row}:{},receipt:{acknowledged:Boolean(row),version:identity.guideVersion}};
     });
   return result?.receipt?{guide,body,receipt:result.receipt}:null;
 }finally{await store.close();}
}
