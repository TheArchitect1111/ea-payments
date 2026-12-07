import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {createFactoryPreviewSupabaseStore} from '../lib/factory-preview-supabase-store.mjs';
import {assemblePrincipalFromImages} from '../lib/ea-principal-image-assembly';
import {readPrincipalImage} from '../lib/factory-principal-vision.mjs';
import {resolvePrincipalGateway,analyzePrincipalGateway} from '../lib/factory-principal-gateway.mjs';
import {getAIGatewayConfig} from '../lib/ai/config';
import {runPrincipalHandoff} from '../lib/ea-principal-handoff';
const org='org_preview_ea-factory-synthetic',id='proj-syn-principal-vision-v2-20261207',slug='ea-factory-preview-synthetic';
const context={organizationId:org,actor:{email:'principal-handoff-fixture@ea.invalid',role:'admin'}};
const businessName='Fictional Horizon Studio';
const reqs=['Member dashboard','Marketing draft review','Project updates'];
const svg=(portal:boolean)=>`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600"><rect width="960" height="600" fill="#f4f6f8"/><rect width="960" height="70" fill="#19364a"/><text x="36" y="44" font-size="22" font-family="sans-serif" fill="white">HORIZON STUDIO / FICTIONAL DEMO</text>${portal?`<rect x="0" y="70" width="230" height="530" fill="#e3edf3"/><g font-family="sans-serif" font-size="22" fill="#19364a"><text x="26" y="130">Dashboard</text><text x="26" y="190">Amplifi</text><text x="26" y="250">Update Hub</text><text x="265" y="135" font-size="36">Your workspace</text></g><rect x="265" y="175" width="650" height="160" rx="12" fill="white"/><text x="290" y="230" font-size="27" fill="#19364a">Marketing draft review</text><rect x="265" y="355" width="650" height="190" rx="12" fill="white"/><text x="290" y="410" font-size="27" fill="#19364a">Project updates</text>`:`<rect y="70" width="960" height="285" fill="#244c68"/><text x="42" y="165" font-size="48" font-family="sans-serif" fill="white">Make progress visible.</text><text x="42" y="215" font-size="24" fill="white">A fictional business workshop</text><rect x="42" y="248" width="230" height="60" rx="8" fill="#e1c18a"/><text x="65" y="285" font-size="22" fill="#19364a">Explore the studio</text><text x="42" y="415" font-size="32" fill="#19364a">A clearer path forward</text><text x="42" y="472" font-size="22" fill="#19364a">Dashboard · Marketing drafts · Project updates</text>`}</svg>`;
let stage='initialization';
async function main(){
 if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207')throw Error('Protected Preview only');
 const store=createFactoryPreviewSupabaseStore();
 try{
  await store.ready();
  let p=await store.getProject(id,context);
  if(!p)p=await store.createProject({...context,projectId:id,portalSlug:slug,state:{synthetic:true}});
  if(!p.state.principalAssembly){
   stage='generate reference images';
   const siteBytes=await sharp(Buffer.from(svg(false))).png().toBuffer(),portalBytes=await sharp(Buffer.from(svg(true))).png().toBuffer();
   const siteMime='image/png',portalMime='image/png',siteMeta=readPrincipalImage(siteBytes,siteMime),portalMeta=readPrincipalImage(portalBytes,portalMime);
   assert.notEqual(siteMeta.sha256,portalMeta.sha256);
   const gateway=resolvePrincipalGateway(getAIGatewayConfig(),process.env.VERCEL_OIDC_TOKEN);
   if(!gateway)throw Error('Configured vision gateway unavailable');
   stage='actual image interpretation';
   const requestDigest=createHash('sha256').update(JSON.stringify({site:siteMeta.sha256,portal:portalMeta.sha256,businessName,reqs,version:1})).digest('hex');
   const a=await assemblePrincipalFromImages({p,id,businessName,reqs,siteBytes,portalBytes,siteMeta,portalMeta,siteMime,portalMime,requestDigest,analyze:(b,m,prompt)=>analyzePrincipalGateway(gateway,b,m,prompt)});
   stage='validate vision provenance';
   assert.equal(a.designEvidence.websiteProvider,'vercel-ai-gateway');
   assert.equal(a.designEvidence.portalProvider,'vercel-ai-gateway');
   stage='validate visual recipes';
   assert.ok(a.website.presentation&&a.portal.presentation);
   const hero=a.website.puckData.content.find((b:any)=>b.type==='EAHero');
   stage='validate website headline';
   assert.match(hero?.props?.title??'',/make\s+progress\s+visible/i,'Visible website headline required');
   stage='validate portal headline';
   assert.match(a.portal.headline,/your\s+workspace/i);
   stage='validate website copy';
   assert.doesNotMatch(hero?.props?.subtitle??'',/layout|typography|palette|density|visual design/i);
   stage='validate portal copy';
   assert.doesNotMatch(a.portal.description,/layout|typography|palette|density|visual design/i);
   stage='validate requirement coverage';
   assert.equal(a.mapping.missing.length,0);
   stage='persist vision assembly';
   p=await store.savePrincipalAssembly(id,p.revision,a,context);
  }
  assert.equal(p.state.principalAssembly.designEvidence.websiteProvider,'vercel-ai-gateway');
  assert.equal(p.state.principalAssembly.designEvidence.portalProvider,'vercel-ai-gateway');
  stage='autonomous handoff';
  const result=await runPrincipalHandoff(store,id,context);
  assert.equal(result.status,'awaiting-independent-approval');
  const delivery=await store.reviewDelivery(id,context);
  assert.equal(delivery.status,'awaiting-approval');
  assert.equal(delivery.sha256,result.sha256);
  console.log('FRESH IMAGE-DRIVEN HOSTED HANDOFF: PASS; independent approval and visual fidelity remain on hold.');
 }finally{await store.close()}
}
main().catch(e=>{console.error('IMAGE HANDOFF FAILED:',stage,e?.name??'Error',typeof e?.message==='string'&&/^[a-zA-Z .-]{1,100}$/.test(e.message)?e.message:'');process.exitCode=1});
