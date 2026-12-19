import {resolveOfferingWorkflow} from '../lib/ea-storefront/workflow'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import * as templates from '../lib/ea-template-registry'
import {listIndustryVerticals} from '../lib/open-design/industry-library'
import {CREATIVE_DESIGN_LIBRARY} from '../lib/creative-foundry/design-library'
import {SKIN_PROJECT_TYPES} from '../lib/skin-factory'
const read=(p:string)=>fs.readFileSync(p,'utf8').replaceAll('\r\n','\n')
const hash=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')
const catalog=JSON.parse(read('config/ea-storefront-catalog.json'))
const inventory=JSON.parse(read('config/capability-inventory.json'))
const baseline='design-baselines/ea-storefront-v1.html'
const html=read(baseline)
if(hash(html)!==catalog.sha256)throw Error('Baseline changed')
const outcomes=JSON.parse(html.match(/const outcomeAssets\s*=\s*(\{.*?\});/)![1])
const assets:any[]=[]
function asset(type:string,id:string,label:string,source:string,format:string,thumbnail?:string){
 assets.push({type,id:type+'/'+id,label,source,format,version:hash(read(source)),ownership:'EA repository, rights unverified',license:'No external reuse without clearance',approval:thumbnail?'storefront baseline only':'unverified',certification:'unverified',thumbnail})
}
for(const {slug,title} of catalog.products){
 const bytes=Buffer.from(outcomes[slug].src.split(',')[1],'base64')
 const thumb=await sharp(bytes).resize(160).webp().toBuffer()
 asset('reference',slug,title,baseline,'JPEG','data:image/webp;base64,'+thumb.toString('base64'))
}

for(const {id,label} of listIndustryVerticals())asset('industry',id,label,'lib/open-design/industry-library.ts','creative seed')
for(const {id,label} of SKIN_PROJECT_TYPES)asset('skin-brief',id,label,'lib/skin-factory.ts','brief only')
for(const f of CREATIVE_DESIGN_LIBRARY)asset('direction',f.id,f.name||f.id,'lib/creative-foundry/design-library.ts',f.formats.join(', '))
for(const id of templates.ALL_MAGNIFI_TEMPLATE_IDS)asset('theme',id,id,'lib/ea-template-registry.ts','Magnifi definition')
for(const id of templates.ALL_SIMPLIFI_ASSESSMENT_IDS)asset('assessment',id,id,'lib/ea-template-registry.ts','Simplifi definition')
const rows=[
['connect','connect-qr-render.ts','Render Connect QR','content'],
['resources','ea-storefront/render.ts','Render storefront resources','all'],
['magnifi','ea-template-registry.ts','Select Magnifi themes','report'],
['simplifi','ea-template-registry.ts','Select Simplifi assessments','report'],
['visual-foundry','creative-foundry/premium-visual.ts','Evaluate visual direction','all'],
['workflow','ea-storefront/workflow.ts','Route offering to fulfillment','all'],
['controller','services/ea-execution-controller/src/activities.ts','Delegate Temporal jobs','automation'],
['factory','factory-orchestrator.ts','Dispatch production','all'],
['bricks','bricks/module-install.ts','Install portal modules','portal'],
['chassis','chassis/PortalShell.tsx','Render portal shell','portal'],
['design-studio','ctp-design-studio.ts','Prepare design studio','branding website'],
['open-design','open-design/pipeline.ts','Generate creative direction','all'],
['skins','skin-factory.ts','Prepare skin brief','all'],
['library','repository-library.ts','Find repository resources','all'],
['templates','ea-template-registry.ts','Resolve experience templates','all'],
['foundry','creative-foundry/orchestrator.ts','Select creative providers','content branding report'],
['profile','open-design/creative-profile.ts','Build creative profile','all'],
['premium','creative-foundry/premium-visual.ts','Evaluate premium visuals','all'],
['tokens','design-system/theme.ts','Apply design tokens','all'],
['amplifi','amplifi-creative-foundry.ts','Plan social campaign','content'],
['social','creative-foundry/render-social-card.tsx','Render social graphic','content'],
['pulse','pulse-event-store.ts','Record operations events','automation'],
['mission-control','mission-control-data.ts','Read operational state','automation'],
['guard','.github/workflows/ea-master-guard.yml','Enforce repository policy','all'],
['eacp','eacp-store.ts','Persist authorization','all'],
['agents','agents/orchestrator.ts','Coordinate agents','automation'],
['praison','praison-ai/orchestrator.ts','Route agent tasks','automation'],
['memory','knowledge-graph.ts','Link knowledge','all'],
['delivery','factory-preview-delivery.mjs','Check Preview delivery','integration'],
['qr','bricks/ea-branded-qr.ts','Render branded QR','content'],
['review','factory-review-gate.mjs','Check review gates','all'],
...['website','portal','learning','report','knowledge'].map(id=>[id,'factory-builders/'+id+'-builder.mjs','Produce '+id,id==='knowledge'?'content':id])
]
const capabilities=rows.map(([id,file,purpose,tasks])=>{
 const source=file.startsWith('.')||file.startsWith('services/')?file:'lib/'+file
 const code=read(source)
 const invocation=[...code.matchAll(/export (?:default )?(?:async )?(?:function|class|const) (\w+)/g)].map(x=>x[1])
 const deps=[...new Set([...code.matchAll(/from ['"]([^'"]+)/g)].map(x=>x[1]))]
 return {id,purpose,tasks:tasks.split(' '),source,sha256:hash(code),invocation:invocation.length?invocation:[source],dependencies:deps,
 resources:assets.filter(a=>a.source===source).map(a=>a.id),status:id==='visual-foundry'?'Partially implemented':id==='controller'?'Partially implemented':'Implemented but uncertified',configuration:'source only',certification:null,workflow:source,inputs:'See exported signatures at '+source,outputs:purpose,license:'Internal review only',cost:'Provider spend not authorized',limitations:'No runtime certification inferred'}
})
for(const c of capabilities.filter(c=>['profile','tokens','social','chassis','qr'].includes(c.id)))asset('component',c.id,c.purpose,c.source,c.id==='social'?'PNG':'source')
for(const p of catalog.products)asset('renderer',p.slug,p.title,'lib/ea-storefront/render.ts','renderOrder / '+p.slug)
const index={version:1,canonicalAssembly:'config/capability-inventory.json',assembly:inventory.modules.map((m:any)=>({id:m.id,assemblyStatus:m.assemblyStatus,tests:m.tests})),workflows:catalog.products.map((p:any)=>resolveOfferingWorkflow(p.slug)),products:catalog.products.map((p:any)=>p.slug),capabilities,assets}
fs.writeFileSync('config/ea-stack-index.json',JSON.stringify(index,null,2)+'\n')
console.log(capabilities.length,assets.length)
