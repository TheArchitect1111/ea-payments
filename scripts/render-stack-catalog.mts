import {renderOrder} from '../lib/ea-storefront/render'
import {samples} from '../lib/ea-storefront/synthetic'
import {defaultCapabilityRegistry} from '../lib/factory-capability-registry.mjs'
import {getStorefrontProducts} from '../lib/ea-storefront/catalog'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import sharp from 'sharp'
import {chromium} from 'playwright'
const root=process.argv[2]
const image='data:image/png;base64,'+(await sharp({create:{width:640,height:640,channels:3,background:'#305960'}}).png().toBuffer()).toString('base64')
const browser=await chromium.launch()
const results=[]
try{
for(const p of getStorefrontProducts()){
 const dir=root+'/'+p.slug
 fs.mkdirSync(dir,{recursive:true})
 try{
 const projectId='proj-syn-'+p.slug
 const plan=defaultCapabilityRegistry.discoverStack({title:p.title,type:'content',projectId,payload:{product:p.slug},provenance:{sourceArtifactIds:['sample']}},[{id:'sample',projectId}])
 if(!plan.relevant.includes('resources'))throw Error('No renderer')
 const inputs=p.inputs.map((label,i)=>({label,value:samples[p.slug][i]}))
 const output=await renderOrder('recStorefrontAlpha',projectId,{id:'syn-'+p.slug,offering:p.slug,inputs:[...inputs,{label:'Authorized image',authorized:true,value:image}]})
 const files=[]
 for(const f of output.files){
 if(!/^[\w.-]+$/.test(f.name)||!f.data)throw Error('Invalid file')
 const data=/\.(pdf|png|jpg)$/i.test(f.name)?Buffer.from(f.data.split(',').at(-1)!,'base64'):Buffer.from(f.data)
 fs.writeFileSync(dir+'/'+f.name,data)
 if(f.name.endsWith('.html')){
 const page=await browser.newPage()
 await page.route('**/*',r=>r.abort())
 await page.setContent(f.data)
 if(!(await page.locator('body').innerText()).trim())throw Error('Blank document')
 await page.screenshot({path:dir+'/'+f.name+'.png',fullPage:true})
 await page.close()
 }
 files.push({name:f.name,sha256:createHash('sha256').update(data).digest('hex')})
 }
 results.push({slug:p.slug,plan,files,accepted:false})
 }catch(e){console.log(p.slug,String(e).slice(0,180));process.exitCode=1}
}
fs.writeFileSync(root+'/manifest.json',JSON.stringify(results,null,2))
console.log(results.length,'packages',results.reduce((n,r)=>n+r.files.length,0),'files')
}finally{await browser.close()}
