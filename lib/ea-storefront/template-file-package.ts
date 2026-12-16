// Isolated storage contract for large storefront artifacts. No hosted activation.
// File bytes stay outside Factory project JSON; the existing delivery artifact
// holds an immutable manifest approved under the existing independent gate.
import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {prepareStorefrontDelivery} from './delivery';
export const MAX_TEMPLATE_FILE_BYTES=20*1024*1024;
const digest=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const identity=z.object({organizationId:z.string().regex(/^org_preview_[a-z0-9-]{2,61}$/),projectId:z.string().regex(/^proj-syn-[a-z0-9-]{3,63}$/)}).strict();
const formats={pdf:'application/pdf',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',png:'image/png',jpg:'image/jpeg',html:'text/html',svg:'image/svg+xml',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'} as const;
const entry=z.object({name:z.string().regex(/^[a-z0-9-]{1,80}\.(pdf|pptx|png|jpg|html|svg|docx)$/),mediaType:z.string(),bytes:z.number().int().positive().max(MAX_TEMPLATE_FILE_BYTES),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict().refine(f=>formats[f.name.split('.').at(-1) as keyof typeof formats]===f.mediaType);
export const TemplateFileManifest=z.object({version:z.literal(1),scope:identity,files:z.array(entry).min(1).max(30)}).strict().refine(x=>new Set(x.files.map(f=>f.name)).size===x.files.length&&x.files.reduce((n,f)=>n+f.bytes,0)<=100*1024*1024);
export type FileScope=z.infer<typeof identity>;
export type FileEntry=z.infer<typeof entry>;
export type FileManifest=z.infer<typeof TemplateFileManifest>;
export function describeTemplateFile(name:string,bytes:Buffer):FileEntry{
 return entry.parse({name,mediaType:formats[name.split('.').at(-1) as keyof typeof formats],bytes:bytes.length,sha256:digest(bytes)});
}
function key(secret:Buffer,scope:FileScope){
 if(secret.length!==32)throw Error('Invalid storage key');
 return Buffer.from(hkdfSync('sha256',secret,JSON.stringify(identity.parse(scope)),'ea/template-file/v1',32));
}
function associated(scope:FileScope,file:FileEntry){return Buffer.from(JSON.stringify([identity.parse(scope),entry.parse(file)]))}
export function encryptTemplateFile(secret:Buffer,scope:FileScope,file:FileEntry,bytes:Buffer){
 if(file.sha256!==digest(bytes)||file.bytes!==bytes.length)throw Error('File integrity mismatch');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(secret,scope),iv);
 cipher.setAAD(associated(scope,file));
 return Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
}
export function decryptTemplateFile(secret:Buffer,scope:FileScope,file:FileEntry,sealed:Buffer){
 if(sealed.length!==file.bytes+28)throw Error('Invalid encrypted file length');
 const cipher=createDecipheriv('aes-256-gcm',key(secret,scope),sealed.subarray(0,12));
 cipher.setAAD(associated(scope,file));cipher.setAuthTag(sealed.subarray(-16));
 const plain=Buffer.concat([cipher.update(sealed.subarray(12,-16)),cipher.final()]);
 if(plain.length!==file.bytes||digest(plain)!==file.sha256)throw Error('File integrity mismatch');
 return plain;
}
export function prepareTemplateFileDelivery(offering:string,scope:FileScope,files:FileEntry[]){
 const manifest=TemplateFileManifest.parse({version:1,scope,files:[...files].sort((a,b)=>a.name.localeCompare(b.name))});
 const body=JSON.stringify(manifest);
 const bundle=prepareStorefrontDelivery(scope.organizationId,scope.projectId,offering,[
  {key:'welcome',title:'Your project files',body:'Your approved files are available through authenticated delivery.'},
  {key:'asset-manifest',title:'Verified file manifest',body}
 ]);
 return {manifest,...bundle};
}
// Caller MUST obtain published delivery through the existing authenticated Factory
// readDelivery API. This routine only verifies the byte manifest; it grants no access.
export function approvedTemplateFile(artifact:string,approvedDigest:string,scope:FileScope,name:string){
 if(digest(artifact)!==approvedDigest)throw Error('Approval digest mismatch');
 const a=JSON.parse(artifact);
 if(a.projectId!==scope.projectId||a.report?.tenant!==scope.organizationId)throw Error('Delivery scope mismatch');
 const docs=a.documents.filter((d:any)=>d.key==='asset-manifest');
 if(docs.length!==1)throw Error('Missing file manifest');
 const m=TemplateFileManifest.parse(JSON.parse(docs[0].body));
 if(m.scope.organizationId!==scope.organizationId||m.scope.projectId!==scope.projectId)throw Error('File scope mismatch');
 const f=m.files.find(f=>f.name===name);
 if(!f)throw Error('File not in approved manifest');
 return f;
}
