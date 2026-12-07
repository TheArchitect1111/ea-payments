import {createHash} from 'node:crypto';
type ClientPrincipal={realm:string;previewOrganizationId:string;portalSlug:string;actor:{email:string;role:string}};
export function previewClientWorkspaceActor(email:string,organizationId:string){
 const normalized=email.trim().toLowerCase();
 if(!/^org_preview_[a-z0-9][a-z0-9-]{1,60}$/.test(organizationId)||!/^\S+@\S+\.\S+$/.test(normalized))throw Error('Invalid Preview client scope');
 return {email:'workspace-'+createHash('sha256').update('ea-factory-client-workspace:v1\n'+organizationId+'\n'+normalized).digest('hex')+'@ea.invalid',role:'viewer' as const};
}
/** Only the verified client realm may use the separate least-privilege workspace actor.
 * The original membership and published delivery must still be active. */
export async function scopedClientWorkspace(store:any,principal:ClientPrincipal,projectId:string,submit:boolean,run:any){
 if(principal.realm!=='client'||principal.actor.role!=='viewer')return null;
 const context={organizationId:principal.previewOrganizationId,actor:principal.actor};
 const delivery=await store.readDelivery(projectId,principal.portalSlug,context);
 if(!delivery||delivery.status!=='published')return null;
 const actor=previewClientWorkspaceActor(principal.actor.email,principal.previewOrganizationId);
 return store.clientWorkspace(projectId,principal.portalSlug,{...context,actor},submit,run);
}
