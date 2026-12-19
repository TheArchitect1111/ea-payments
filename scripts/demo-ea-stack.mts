import fs from 'node:fs'
import {chromium} from 'playwright'
import {createHash} from 'node:crypto'
import {createWorkOrder,workOrderToArtifactDraft} from '../lib/factory-work-order.mjs'
import {portalBuilder} from '../lib/factory-builders/portal-builder.mjs'
import {websiteBuilder} from '../lib/factory-builders/website-builder.mjs'
import {reportBuilder} from '../lib/factory-builders/report-builder.mjs'
import {knowledgeBuilder} from '../lib/factory-builders/knowledge-builder.mjs'
import {buildAmplifiCreativePlan} from '../lib/amplifi-creative-foundry'
import {generateSkinBrief} from '../lib/skin-factory'
import {getMagnifiTemplate} from '../lib/ea-template-registry'
import {createQrArtwork} from '../lib/bricks/ea-branded-qr'
import {industryCreativeSeed,inferIndustryVertical} from '../lib/open-design/industry-library'
import {defaultCapabilityRegistry} from '../lib/factory-capability-registry.mjs'
import {resolveOfferingWorkflow} from '../lib/ea-storefront/workflow'
import sharp from 'sharp'
const dir=process.argv[2]
fs.mkdirSync(dir,{recursive:true})
const write=(p:string,v:string|Buffer)=>fs.writeFileSync(dir+'/'+p,v)
const html=fs.readFileSync('design-baselines/ea-storefront-v1.html','utf8').replaceAll('\r\n','\n')
const catalog=JSON.parse(fs.readFileSync('config/ea-storefront-catalog.json','utf8'))
if(createHash('sha256').update(html).digest('hex')!==catalog.sha256)throw Error('Baseline drift')
const refs=JSON.parse(html.match(/const outcomeAssets\s*=\s*(\{.*?\});/)![1])
const projectId='synthetic-fieldnotes'
const brand={brandId:projectId,name:'Fieldnotes Studio',primaryColor:'#113d38',accentColor:'#f8df88'}
const brief={mode:'campaign' as const,brand,objective:'Fill six workshop seats',audience:'Neighbourhood makers',message:'Learn to print with leaves',callToAction:'Reserve a seat'}

const cases=[
 ['marketing-design','content','Print a garden on paper','Bring three leaves. Leave with six handmade cards.'],
 ['websites','website','Make a print worth sending','Saturday at 10 am. Two hours in the studio, with paper, ink and tools included.'],
 ['digital-card','content','Sam Reed','Printmaker and workshop host'],
 ['presentations','report','A leaf becomes a letter','A three-step workshop for first-time printmakers.'],
 ['resources','report','Your first botanical print','Lay a leaf vein-side up. Roll on a thin coat of ink. Press paper firmly over it and lift from one corner.'],
 ['portals','portal','Your Saturday session','Your seat is reserved. Bring three flat leaves and an apron.'],
 ['automation','automation','Workshop reminders','Send one reminder per confirmed booking.']
]
const browser=await chromium.launch()
const records=[]
try{
for(const [product,type,title,summary] of cases){
 const order=createWorkOrder({projectId,id:'demo-'+product,type,title,summary,payload:{product},provenance:{sourceArtifactIds:['brief']}})
 const artifacts=[{projectId,id:'brief',kind:'creative_direction',data:{brand}}, {...workOrderToArtifactDraft(order),projectId}]
 const plan=defaultCapabilityRegistry.discoverStack(order,artifacts)
 const tools:string[]=[]
 function use(id:string){if(!plan.relevant.includes(id))throw Error(id);tools.push(id)}
 const builder=({website:websiteBuilder,portal:portalBuilder,report:reportBuilder,content:knowledgeBuilder} as any)[type]
 const detail:any={}
 if(builder){
 use(builder.id)
 const result=builder.build(order,{projectId,artifacts})
 if(!result.ok)throw Error(result.detail)
 detail.drafts=result.drafts
 }
 use('open-design')
 detail.seed=industryCreativeSeed(inferIndustryVertical('creative studio'))
 use('skins')
 detail.skin=generateSkinBrief({client_name:brand.name,organization_type:'Print studio',mission:brief.message,audience:brief.audience,primary_goal:brief.objective,desired_emotion:'Curiosity',transformation_promise:summary,project_type:type==='portal'?'portal-skin':'website',selected_protocol:plan.protocols,selected_repos:[],chassis_modules:[],brand_colors:[brand.primaryColor,brand.accentColor],assets:[]})
 let extra='',pages:string[][]=[[title,summary]]
 if(product==='marketing-design'){
 use('amplifi');use('foundry')
 detail.posts=buildAmplifiCreativePlan(brief,[{headline:title,caption:summary},{headline:'Six seats at the print table',caption:'Saturday, 10 am. Paper and ink included.'}])
 pages=detail.posts.map((p:any)=>[p.foundry.specification.headline,p.foundry.specification.subhead])
 extra='<b>Reserve a seat</b>'
 }
 if(product==='digital-card'){
 use('qr')
 extra='<img width="170" alt="Workshop QR" src="'+(await createQrArtwork('https://example.org/workshop')).png+'"><p>sam@example.org</p>'
 }
 if(product==='presentations'){
 use('templates')
 detail.theme=getMagnifiTemplate('entrepreneur-launch')
 pages.push(['Find the texture','Choose leaves with deep veins. Dry each surface before inking.'],['Roll, press, lift','Use a thin layer of ink. Press once, then peel the paper back slowly.'])
 }
 if(type==='website'||type==='portal')extra='<details><summary>View workshop details</summary>Studio 2 · Doors open at 9:45 am · Step-free entrance</details>'
 if(type==='automation'){
 use('workflow')
 detail.dispatch=catalog.products.map((p:any)=>resolveOfferingWorkflow(p.slug))
 if(detail.dispatch.some((w:any)=>!w||w.checkoutEnabled))throw Error('Route failure')
 const sent=new Set()
 for(const event of ['confirmed','confirmed','cancelled'])if(event==='confirmed')sent.add('booking-01')
 detail.queue=[...sent]
 extra='<b>22 offerings routed / 3 events · '+sent.size+' reminder queued · No messages sent</b>'
 }
 const ref=refs[product]
 const doc='<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>'+title+'</title><style>*{box-sizing:border-box}body{margin:0;font:20px/1.5 Arial;color:'+(detail.theme?.theme.navy||brand.primaryColor)+'}section{display:grid;grid-template-columns:55% 45%;min-height:100vh;background:'+(detail.theme?.theme.cream||'#faf8ee')+';break-after:page}article{padding:6vw;align-self:center}h1{font:normal clamp(38px,5vw,80px)/1.06 Georgia;margin:30px 0}aside{background:center/cover url('+ref.src+')}b,details{display:block;padding:16px;background:#f8df88}summary{cursor:pointer}small{letter-spacing:2px}@media(max-width:600px){section{display:flex;flex-direction:column}aside{height:35vh;order:-1}article{align-self:stretch}}</style>'+pages.map(([h,p],i)=>'<section><article><small>'+detail.skin.client_name+' / 0'+(i+1)+'</small><h1>'+h+'</h1><p>'+p+'</p>'+extra+'</article><aside></aside></section>').join('')
 write(product+'.html',doc)
 const page=await browser.newPage({viewport:{width:1200,height:760}})
 await page.setContent(doc)
 if(extra.includes('details')){await page.click('summary');if(!await page.locator('details[open]').count())throw Error('Interaction')}
 const png=await page.screenshot({fullPage:true})
 write(product+'.png',png)
 if(type==='report')await page.pdf({path:dir+'/'+product+'.pdf',width:'1200px',height:'760px',printBackground:true})
 await page.setViewportSize({width:390,height:844})
 if(!await page.evaluate(()=>document.documentElement.scrollWidth<=390))throw Error('Overflow')
 await page.close()
 const raw=await sharp(png).extract({left:660,top:0,width:540,height:760}).resize(54,76).removeAlpha().raw().toBuffer()
 const expected=await sharp(Buffer.from(ref.src.split(',')[1],'base64')).resize(540,760).png().toBuffer()
 const sample=await sharp(expected).resize(54,76).removeAlpha().raw().toBuffer()
 const error=raw.reduce((n,x,i)=>n+Math.abs(x-sample[i]),0)/raw.length
 if(error>12)throw Error('Reference mismatch '+error)
 write(product+'.json',JSON.stringify(detail,null,2))
 records.push({product,plan,tools,referencePixelMAE:error,renderSha256:createHash('sha256').update(png).digest('hex'),accepted:false,reason:'Independent quality review pending'})
 console.log(product,error)
}
write('results.json',JSON.stringify(records,null,2))
}finally{await browser.close()}
