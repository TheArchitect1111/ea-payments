import {welcomeKitHash,welcomeKitRecordId} from './approved-welcome-kit.mjs';
export function acknowledgmentIdentity(tenant,role,email,guide){
 const actor=typeof email==='string'?email.trim().toLowerCase():'';
 if(!/^\S+@\S+\.\S+$/.test(actor)||actor.length>254||!guide||typeof guide.release!=='string'||!guide.release||!Number.isFinite(Date.parse(guide.approvedAt)))throw Error('Authenticated recipient and current approved guide required');
 const guideVersion=welcomeKitHash(guide),recipient=welcomeKitHash([tenant.organizationId,actor]);
 const scope=welcomeKitRecordId(tenant,role);
 return {id:'welcome-kit-receipt-'+welcomeKitHash([scope,recipient,guideVersion]),organizationId:tenant.organizationId,portalSlug:tenant.portalSlug,role,recipient,guideVersion,releaseId:guide.release};
}
export function validateAcknowledgment(record,identity){
 return !!record&&record.version===1&&record.state==='acknowledged'&&record.id===identity.id&&record.organizationId===identity.organizationId&&record.portalSlug===identity.portalSlug&&record.role===identity.role&&record.recipient===identity.recipient&&record.guideVersion===identity.guideVersion&&record.releaseId===identity.releaseId&&Number.isFinite(Date.parse(record.acknowledgedAt));
}
export function createAcknowledgment(identity,expectedVersion,at){
 if(identity.guideVersion!==expectedVersion||!Number.isFinite(Date.parse(at)))throw Error('Guide changed; review the current version');
 return {...identity,version:1,state:'acknowledged',acknowledgedAt:at};
}
