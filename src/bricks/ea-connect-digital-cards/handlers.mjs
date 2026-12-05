import 'server-only';
import QRCode from 'qrcode';
import {guardBrick} from '@/lib/bricks/access';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {makeCardHandlers} from './http.mjs';
import {cardFeatureEnabled,previewOrigin,resolvePreviewOrganization,cardRepository,readPublished} from './runtime.mjs';
async function authenticate(req,slug){
 try{
 const result=await guardBrick(req,slug,'connect','staff');
 if(!result.ok)return null;
 const org=result.tenant.organizationId;
 const journal=await loadTenantInstall(org);
 if(!journal||journal.portalSlug!==slug||journal.state!=='installed'||!journal.admitted.includes('connect'))return null;
 const email=result.session.email?.trim().toLowerCase();
 if(!email)return null;
 return {tenantId:resolvePreviewOrganization(org),ownerId:email,role:result.session.role,active:true,admitted:true};
 }catch{return null}
}
export function handlers(){
 const qrOptions={width:720,margin:4,errorCorrectionLevel:'M',color:{dark:'#163c32',light:'#ffffff'}};
 return makeCardHandlers({authenticate,repository:cardRepository,enabled:cardFeatureEnabled,readPublished,canonicalOrigin:previewOrigin(),qrRender:url=>QRCode.toBuffer(url,{...qrOptions,type:'png'}),qrSvgRender:url=>QRCode.toString(url,{...qrOptions,type:'svg'})});
}
