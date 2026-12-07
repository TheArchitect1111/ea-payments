import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {makeCardRepository} from '../src/bricks/ea-connect-digital-cards/repository.mjs';
import {makeCardHandlers} from '../src/bricks/ea-connect-digital-cards/http.mjs';
import {publicCard} from '../src/bricks/ea-connect-digital-cards/core.mjs';
import {cardFeatureEnabled} from '../src/bricks/ea-connect-digital-cards/preview-db.mjs';
const tenantId='org_preview_ea-factory-synthetic',ownerId='fixture@example.invalid';
const actor={tenantId,ownerId,active:true,admitted:true,role:'admin'};
const origin='https://synthetic.example.invalid',slug='ea-factory-preview-synthetic';
const rows=new Map();
let assertionCount=0;
const check=(condition,message)=>{assert.ok(condition,message);assertionCount++};
function ordered(obj){return Object.fromEntries(Object.entries(obj).sort(([a],[b])=>a.localeCompare(b)))}
function transaction(a,work){
 const snapshot=structuredClone(rows);
 const query=async(sql,params)=>{
  if(sql.startsWith('select ')){
   const [tenant,owner,id]=params;
   const result=[...rows.values()].filter(row=>row.organization_id===tenant&&row.owner_email===owner&&(!id||row.id===id)).map(row=>({...structuredClone(row),draft:ordered(row.draft),published:row.published?ordered(row.published):null}));
   return {rows:result,rowCount:result.length};
  }
  const [id,tenant,owner,revision,draft,published,expected]=params;
  assert.equal(tenant,a.tenantId);assert.equal(owner,a.ownerId);
  if(sql.startsWith('insert ')){
   if(rows.has(id)||[...rows.values()].some(row=>row.organization_id===tenant&&row.owner_email===owner))return {rowCount:0};
  }else{
   const old=rows.get(id);if(!old||old.organization_id!==tenant||old.owner_email!==owner||old.revision!==expected)return {rowCount:0};
  }
  rows.set(id,{id,organization_id:tenant,owner_email:owner,revision,draft:JSON.parse(draft),published:published===null?null:JSON.parse(published)});
  return {rowCount:1};
 };
 return Promise.resolve(work({query})).catch(e=>{rows.clear();for(const [k,v] of snapshot)rows.set(k,v);throw e;});
}
const repository=makeCardRepository(transaction);
const fields={name:'Alex Fixture',title:'Founder',organization:'EA Test',phone:'+15550123456',email:'fixture@example.invalid',website:'https://example.invalid',showPhone:false,showEmail:true,showWebsite:true};
let enabled=true,authorized=true;
const qrOptions={width:720,margin:4,errorCorrectionLevel:'M',color:{dark:'#163c32',light:'#ffffff'}};
const handlers=makeCardHandlers({authenticate:async()=>authorized?actor:null,repository,enabled:s=>enabled&&(s===undefined||s===slug),canonicalOrigin:origin,readPublished:async id=>{const row=rows.get(id);return row?{id,published:row.published}:null},qrRender:url=>QRCode.toBuffer(url,{...qrOptions,type:'png'}),qrSvgRender:url=>QRCode.toString(url,{...qrOptions,type:'svg'})});
const get=()=>new Request(origin+'/api/card');
const post=(body,requestOrigin=origin)=>new Request(origin+'/api/card',{method:'POST',headers:{origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify(body)});
let res=await handlers.owned(get(),slug);check(res.status===200&&(await res.json()).card===null,'initial empty');
authorized=false;check((await handlers.owned(get(),slug)).status===403,'anonymous denied');authorized=true;
check((await handlers.owned(post({action:'create',revision:0,fields},'https://wrong.invalid'),slug)).status===403,'CSRF denied');
check((await handlers.owned(post({action:'create',revision:0,fields,tenantId:'forged'}),slug)).status===400,'actor injection denied');
res=await handlers.owned(post({action:'create',revision:0,fields}),slug);check(res.status===200,'draft created');let card=(await res.json()).card;const id=card.id;
check(card.revision===1&&card.published===null,'private initial revision');
check((await handlers.published(id,'json')).status===404,'draft not public');
check((await handlers.owned(post({action:'create',revision:0,fields}),slug)).status===409,'duplicate owner denied');
res=await handlers.owned(post({action:'publish',revision:1,id}),slug);check(res.status===200,'published');card=(await res.json()).card;
check(card.revision===2,'publish revision');
res=await handlers.published(id,'json');let dto=(await res.json()).card;check(dto.phone===''&&dto.email===fields.email&&!('tenantId' in dto)&&!('ownerId' in dto),'public projection');
res=await handlers.published(id,'vcf');const vcf=await res.text();check(res.status===200&&vcf.includes('BEGIN:VCARD')&&!vcf.includes(fields.phone)&&res.headers.get('cache-control').includes('no-store'),'vCard privacy and cache');
const publicUrl=origin+'/connect/card/'+id;
res=await handlers.published(id,'qr');check(res.status===200&&res.headers.get('content-type')==='image/png'&&Buffer.from(await res.arrayBuffer()).equals(await QRCode.toBuffer(publicUrl,{...qrOptions,type:'png'})),'PNG QR encodes the canonical card URL');
res=await handlers.published(id,'svg');check(res.status===200&&res.headers.get('content-type')?.startsWith('image/svg+xml')&&res.headers.get('content-security-policy')?.includes('sandbox')&&await res.text()===await QRCode.toString(publicUrl,{...qrOptions,type:'svg'}),'SVG QR encodes the canonical card URL and is sandboxed');
const contactUrl=publicUrl+'/contact.vcf';
res=await handlers.published(id,'qr','contact');
check(res.status===200&&Buffer.from(await res.arrayBuffer()).equals(await QRCode.toBuffer(contactUrl,{...qrOptions,type:'png'})),'PNG QR supports the same-origin contact destination');
res=await handlers.published(id,'svg','contact');
check(res.status===200&&await res.text()===await QRCode.toString(contactUrl,{...qrOptions,type:'svg'}),'SVG QR supports the same-origin contact destination');
check((await handlers.published(id,'svg','https://external.invalid')).status===400&&(await handlers.published(id,'qr',null)).status===400,'QR destinations are limited to one supported choice');
check((await handlers.owned(post({action:'save',revision:1,id,fields}),slug)).status===409,'stale revision denied');
res=await handlers.owned(post({action:'save',revision:2,id,fields:{...fields,name:'Edited Draft'}}),slug);check(res.status===200,'draft edit');check(publicCard({id,published:rows.get(id).published}).name===fields.name,'draft edits private');
res=await handlers.owned(post({action:'unpublish',revision:3,id}),slug);check(res.status===200,'unpublish');
check((await handlers.published(id,'json')).status===404&&(await handlers.published(id,'vcf')).status===404&&(await handlers.published(id,'qr')).status===404&&(await handlers.published(id,'svg')).status===404,'all public surfaces revoked');
check((await handlers.published(id,'qr','contact')).status===404&&(await handlers.published(id,'svg','contact')).status===404,'contact-destination QR downloads are revoked');
enabled=false;check((await handlers.owned(get(),slug)).status===404&&(await handlers.published(id,'json')).status===404,'kill switch');
Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/factory-preview-cert-20261202',EA_FACTORY_PREVIEW_STORAGE:'1',EA_CONNECT_CARD_PREVIEW:'true',EA_CONNECT_CARD_PREVIEW_TENANT:slug});
check(cardFeatureEnabled(slug)&&!cardFeatureEnabled('another-tenant'),'integrated Preview is isolated to the established synthetic tenant');
process.env.VERCEL_ENV='production';
check(!cardFeatureEnabled(slug),'digital cards are disabled in Production');
process.env.VERCEL_ENV='preview';
process.env.VERCEL_GIT_COMMIT_REF='unrelated';
check(!cardFeatureEnabled(slug),'digital cards are disabled on unrelated branches');
console.log('PASS: '+assertionCount+' request/repository integration assertions (synthetic transaction port, not hosted RLS)');
