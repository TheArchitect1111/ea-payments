import assert from 'node:assert/strict';
import {renderOrder} from '../ea-storefront/render.ts';
import {seal,unseal} from '../ea-storefront/package.ts';
import {previewProjectIdForStorefrontOrder} from '../eacp-preview-project.ts';
import {resolveFactoryPreviewOrganizationId} from '../factory-synthetic-project-access.mjs';
import {hash} from './scope.mjs';
export async function manufacture(actor,body,scope){
 const tenant=resolveFactoryPreviewOrganizationId(actor.organizationId);
 const project=previewProjectIdForStorefrontOrder(body.requestId);
 assert.equal(hash(body.inputs),scope.inputsHash);
 assert.equal(scope.privateDispatch,true);
 assert((process.env.EA_STOREFRONT_PACKAGE_KEY||'').length>=32);
 const {bundle}=await renderOrder(tenant,project,{id:body.requestId,offering:body.offering,inputs:body.inputs});
 assert.equal(bundle.published,false);
 const sealed=seal(tenant,project,bundle.artifact);
 assert.equal(unseal(tenant,project,sealed).sha256,bundle.sha256);
 return {sealed,sha256:bundle.sha256};
}
export function recoverPackage(actor,row){
 const tenant=resolveFactoryPreviewOrganizationId(actor.organizationId);
 const project=previewProjectIdForStorefrontOrder(row.request_id);
 const opened=unseal(tenant,project,row.sealed);
 assert.equal(opened.sha256,row.artifact_hash);
 return {project,sha256:opened.sha256,welcome:opened.welcome,files:opened.files};
}
