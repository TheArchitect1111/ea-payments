import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
const out='test-results/ea-website-only';
mkdirSync(out,{recursive:true});
const port=3217,origin='http://127.0.0.1:'+port;
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'1',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/website-only-release-20261221',VERCEL_GIT_COMMIT_SHA:process.env.GITHUB_SHA||'fixture'};
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',b=>serverLog+=b);server.stderr.on('data',b=>serverLog+=b);
const checks=[];
let browser;
async function ready(){
 for(let i=0;i<60;i++){
  try{const r=await fetch(origin+'/ea-storefront/launch',{signal:AbortSignal.timeout(4000)});if(r.ok)return;}catch{}
  if(server.exitCode!==null)throw Error('Local preview exited '+server.exitCode);
  await new Promise(r=>setTimeout(r,1000));
 }
 throw Error('Local preview not ready');
}
function pass(name,details={}){checks.push({name,...details});console.log('WEBSITE_BROWSER_PASS '+name+' '+JSON.stringify(details));}
async function layout(page,label){
 await page.evaluate(async()=>{await document.fonts.ready;for(const img of document.images)img.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
 const result=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,broken:[...document.images].filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.getAttribute('src')?.slice(0,120)),headings:document.querySelectorAll('h1').length}));
 assert.ok(result.scroll<=result.width+1,label+' horizontal overflow '+JSON.stringify(result));
 assert.deepEqual(result.broken,[],label+' broken images');assert.equal(result.headings,1,label+' h1');
 pass(label+' layout',result);
}
async function visible(page,selector){
 const r=await page.locator(selector).evaluate(e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:innerHeight,focused:document.activeElement===e};});
 assert.ok(r.top>=-2&&r.top<r.height&&r.bottom>0,JSON.stringify(r));return r;
}
try{
 await ready();browser=await chromium.launch({headless:true});
 for(const viewport of [{width:320,height:700},{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  const name=String(viewport.width),context=await browser.newContext({viewport,reducedMotion:'reduce'});
  // No browser traffic to any real customer/provider. The only POST is a mock
  // of our contact API; no live email or other external delivery.
  let captured=null;
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin)return route.abort();
   if(req.method()==='POST'){
    if(u.pathname==='/api/contact'){captured=req.postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});}
    return route.abort();
   }
   return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const response=await page.goto(origin+'/ea-storefront/launch',{waitUntil:'networkidle'});
  assert.equal(response?.status(),200);await page.getByRole('heading',{name:'Bring your ideas to life.'}).waitFor();
  await layout(page,name+' storefront');
  assert.equal(await page.locator('.ea-slide-controls').count(),1);
  assert.equal(await page.getByRole('button',{name:'Pause',exact:true}).count(),0);
  await page.getByRole('button',{name:'Next scenario'}).click();
  assert.match(await page.locator('.ea-slide-caption').innerText(),/next move/);
  await page.getByRole('button',{name:'Previous scenario'}).click();
  assert.deepEqual(await page.locator('[data-flagship]').evaluateAll(es=>es.map(e=>e.getAttribute('data-flagship'))),['websites','portals']);
  assert.equal(await page.locator('.ea-suboption').count(),22);
  assert.equal(await page.locator('.ea-suboption[data-available="inquiry"]').count(),2);
  assert.deepEqual(await page.locator('.ea-ranked-product').evaluateAll(es=>es.slice(0,4).map(e=>e.getAttribute('data-offering'))),['websites','portals','customer-acquisition','automation']);
  assert.equal(await page.locator('.ea-legal-footer nav a').count(),6);
  assert.deepEqual(await page.locator('.ea-header-bar .ea-nav a').evaluateAll(es=>es.map(e=>e.textContent)),['Websites','Portals','Solutions','Pricing','Contact']);
  assert.deepEqual(await page.locator('#pricing article h3').allTextContents(),['Websites','Customer & admin portals','QR solutions']);
  const pp=await context.newPage();assert.equal((await pp.goto(origin+'/ea-storefront/portals',{waitUntil:'networkidle'}))?.status(),200);assert.match(await pp.locator('h1').innerText(),/Give everyone one place/);await layout(pp,name+' portal product');assert.equal(await pp.locator('.ea-operation-tabs button').count(),5);await pp.locator('.ea-operation-tabs button').nth(1).click();assert.ok(await pp.locator('.ea-operation-grid figure img').evaluate(async i=>{await i.decode();return i.naturalWidth>0;}));assert.equal(await pp.locator('a[href*="offering=portals"]').count(),0);assert.equal(await pp.getByRole('link',{name:'Discuss my portal needs'}).getAttribute('href'),'/contact?goal=simplify');await pp.screenshot({path:out+'/'+name+'-portal-product.png',fullPage:true,animations:'disabled'});await pp.close();
  assert.match(await page.locator('#pricing').innerText(),/Free basic branded QR/);
  const gallery=page.locator('#experience-gallery');assert.equal(await gallery.locator('.ea-gallery-select select').count(),0);
  const allChoices=new Set();for(const family of ['Start my business','Attract more customers','Simplify my work','Advance my career','Celebrate and create']){await gallery.locator('.ea-gallery-families').getByRole('button',{name:family,exact:true}).click();for(const value of await gallery.locator('.ea-gallery-choice').evaluateAll(es=>es.map(e=>e.getAttribute('data-offering'))))allChoices.add(value);}
  assert.equal(allChoices.size,22);
  await gallery.locator('.ea-gallery-families').getByRole('button',{name:'Attract more customers',exact:true}).click();
  const choose=slug=>gallery.locator('.ea-gallery-choice[data-offering="'+slug+'"]').click();
  await choose('websites');await gallery.locator('.ea-brand-editor summary').click();await gallery.getByLabel('Business or personal name').fill('Synthetic Brand');
  const logo=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#173b67';x.fillRect(0,0,64,64);x.fillStyle='#fff';x.fillRect(20,20,24,24);return c.toDataURL('image/png').split(',')[1];}),'base64');
  await gallery.getByLabel('Logo (PNG, JPEG, WebP)').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:logo});
  await gallery.locator('.ea-sample-logo').waitFor();assert.match(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);
  await choose('qr');await gallery.locator('.ea-branded-qr img[data-branded="true"]').waitFor();assert.match(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);
  await choose('digital-card');assert.match(await gallery.locator('.ea-card-phone').innerText(),/Synthetic Brand/);
  await gallery.locator('.ea-card-phone').getByRole('button',{name:'Call',exact:true}).click();assert.match(await gallery.locator('.ea-card-feedback').innerText(),/No real communication/);
  const downloadPromise=page.waitForEvent('download');await gallery.getByRole('button',{name:'Save contact',exact:true}).click();const download=await downloadPromise;assert.equal(download.suggestedFilename(),'ea-sample-contact.vcf');
  await gallery.getByRole('button',{name:'Show QR code',exact:true}).click();await gallery.locator('.ea-card-phone .ea-branded-qr img[data-branded="true"]').waitFor();
  await gallery.getByRole('button',{name:'Hide QR code',exact:true}).click();
  await gallery.getByRole('button',{name:'Reset sample brand'}).click();assert.doesNotMatch(await gallery.locator('.ea-card-phone').innerText(),/Synthetic Brand/);
  await gallery.locator('.ea-card-thumbnail').nth(1).click();assert.match(await gallery.locator('.ea-card-phone').innerText(),/Taylor Brooks/);
  await gallery.locator('.ea-card-phone').screenshot({path:out+'/'+name+'-digital-card.png',animations:'disabled'});
  await gallery.locator('.ea-gallery-families').getByRole('button',{name:'Simplify my work',exact:true}).click();await choose('automation');assert.equal(await gallery.locator('.ea-operation-proof').count(),1);for(let i=0;i<3;i++)await gallery.locator('.ea-operation-proof button.ea-primary').click();assert.match(await gallery.locator('.ea-operation-proof [role=status]').innerText(),/Sample complete/);await choose('portals');assert.equal(await gallery.locator('.ea-operation-proof figure img').count(),1);
  await gallery.locator('.ea-gallery-families').getByRole('button',{name:'Attract more customers',exact:true}).click();await choose('websites');if(await gallery.locator('.ea-brand-editor').getAttribute('open')!==null)await gallery.locator('.ea-brand-editor summary').click();
  await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo({top:0,behavior:'instant'});});
  assert.equal(await page.locator('.ea-header-bar').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
  assert.equal(await page.locator('.ea-header-bar .ea-nav a').first().evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
  await page.screenshot({path:out+'/'+name+'-home.png',fullPage:true,animations:'disabled'});
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  const hero=await page.locator('.ea-hero a.ea-primary').boundingBox();
  assert.ok(hero&&hero.y>=0&&hero.y+hero.height<=viewport.height,name+' main action below first screen');
  await page.locator('.ea-hero a.ea-primary').click();
  const goalCases=[['start','Make your dream a business.','websites'],['attract','Be the business they remember.','qr'],['simplify','Make room for the work you love.','portals'],['career','Let your experience open doors.','career-kit'],['celebrate','Make the moments that matter yours.','invitations']];
  const links=await page.locator('.ea-goal-link').evaluateAll(es=>es.map(e=>e.getAttribute('href')));
  assert.deepEqual(links,goalCases.map(([g])=>'/ea-storefront/solutions/'+g));
  for(const [g,headline,initial] of goalCases){
   const goalPage=await context.newPage(),goalErrors=[];goalPage.on('pageerror',e=>goalErrors.push(e.message));
   assert.equal((await goalPage.goto(origin+'/ea-storefront/solutions/'+g,{waitUntil:'networkidle'}))?.status(),200);
   assert.equal(await goalPage.locator('h1').innerText(),headline);assert.equal(await goalPage.locator('main').getAttribute('data-goal'),g);
   assert.equal(await goalPage.locator('.ea-compact-goal').count(),1);
   assert.equal(await goalPage.locator('.ea-path-features,.ea-path-benefits,.ea-path-next').count(),0);
   assert.equal(await goalPage.locator('.ea-gallery-featured').getAttribute('data-selected-offering'),initial);
   const options=await goalPage.locator('.ea-gallery-choice').evaluateAll(es=>es.map(e=>e.getAttribute('data-offering')));assert.ok(options.length>=2&&options.length<22);
   if(['simplify','career','celebrate'].includes(g))assert.equal(await goalPage.locator('a[href*="offering="]').count(),0);
   if(g==='start'){assert.equal(await goalPage.locator('.ea-live-demo').count(),1);assert.equal(await goalPage.locator('.ea-live-items article').count(),3);await goalPage.locator('.ea-live-filters button').last().click();assert.equal(await goalPage.locator('.ea-live-items article').count(),1);await goalPage.locator('.ea-live-item-info button').click();await goalPage.locator('.ea-demo-review').click();await goalPage.getByRole('button',{name:'Confirm sample order'}).click();assert.match(await goalPage.locator('.ea-live-confirm [role=status]').innerText(),/No real order/);}
   await layout(goalPage,name+' '+g+' path');await goalPage.screenshot({path:out+'/'+name+'-'+g+'-path.png',fullPage:true,animations:'disabled'});
   const detail=goalPage.locator('.ea-gallery-choice').last(),target=await detail.getAttribute('data-offering');await detail.click();
   assert.equal(await goalPage.locator('.ea-gallery-featured').getAttribute('data-selected-offering'),target);
   assert.deepEqual(goalErrors,[],g+' browser errors');await goalPage.close();
  }
  pass(name+' five distinct goal paths and relevant example selection');
  await page.locator('#ea-situation').fill('I want to advance my career');
  await page.locator('.ea-situation button').click();
  await page.locator('#ea-recommendation h3').waitFor();
  assert.match(await page.locator('#ea-recommendation').innerText(),/Let your experience open doors/);
  assert.equal(await page.locator('#ea-recommendation a[href*="offering="]').count(),0);
  assert.ok(await page.locator('#ea-recommendation img').isVisible());
  await page.getByRole('button',{name:'Change my goal'}).click();
  await page.locator('#ea-situation').fill('I need a QR code');
  await page.locator('.ea-situation button').click();
  await page.locator('#ea-recommendation h3').waitFor();
  assert.ok(await page.locator('#ea-recommendation img').isVisible());
  assert.match(await page.locator('#ea-recommendation').innerText(),/QR code/);
  assert.equal(await page.locator('#ea-recommendation a[href*="offering=qr"]').count(),1);
  await page.getByRole('link',{name:'See how it works',exact:true}).click();
  await page.waitForURL(url=>url.hash==='#qr-demo');
  assert.equal(new URL(page.url()).hash,'#qr-demo');
  assert.equal(await page.locator('#qr-demo .ea-branded-qr img').evaluate(i=>i.complete&&i.naturalWidth>0),true);
  await page.locator('#qr-demo .ea-example-picker button').nth(1).click();
  await page.locator('#qr-demo .ea-branded-qr img[data-branded="true"]').waitFor();
  assert.match(await page.locator('#qr-demo .ea-example-top').innerText(),/Meet Jordan/);
  const demoLink=await page.locator('#qr-demo a.ea-primary').getAttribute('href');assert.equal(demoLink,'/ea-storefront/demo/networking');
  const demo=await context.newPage();assert.equal((await demo.goto(origin+demoLink))?.status(),200);assert.match(await demo.locator('h1').innerText(),/Great to connect/);await demo.close();
  await page.locator('#websites-demo .ea-example-picker button').nth(1).click();
  assert.match(await page.locator('#websites-demo .ea-example-top').innerText(),/Willow Studio/);
  const webLink=await page.locator('#websites-demo a.ea-primary').getAttribute('href');assert.equal(webLink,'/ea-storefront/experience/website/shop');
  const web=await context.newPage();assert.equal((await web.goto(origin+webLink))?.status(),200);assert.match(await web.locator('h1').innerText(),/Thoughtfully made/);await web.locator('nav a[href="#services"]').click();await web.waitForURL('**#services');await web.locator('.ea-live-item-info button').first().click();await web.locator('.ea-demo-review').click();await web.getByRole('button',{name:'Confirm sample order'}).click();assert.match(await web.locator('.ea-live-confirm [role=status]').innerText(),/No real order/);await layout(web,name+' interactive shop');await web.screenshot({path:out+'/'+name+'-shop-proof.png',fullPage:true,animations:'disabled'});await web.close();
  await page.locator('#ea-recommendation a[href*="offering=qr"]').click();
  await page.waitForURL('**/contact?offering=qr&goal=attract');
  await layout(page,name+' contact');
  const message=page.locator('textarea[name="message"]');
  assert.match(await message.inputValue(),/My goal: Attract more customers/);
  await page.screenshot({path:out+'/'+name+'-contact.png',fullPage:true,animations:'disabled'});
  await page.locator('input[name="name"]').fill('Synthetic QA');
  await page.locator('input[name="email"]').fill('qa@example.invalid');
  await message.fill('Synthetic QA: editable context, no delivery.');
  await page.locator('form button[type="submit"]').click();
  await page.getByText('Thank you. Your message has been sent to EA.').waitFor();
  assert.equal(captured.offering,'qr');assert.equal(captured.message,'Synthetic QA: editable context, no delivery.');
  assert.equal(captured.intent,'general');
  assert.deepEqual(errors,[],name+' browser errors');
  pass(name+' goal, focus, unsupported fallback, proof and mocked contact handoff');
  await context.close();
 }
 const unavailable=['digital-card','brand-identity','automation','career-kit'];
 for(const slug of unavailable){
  const r=await fetch(origin+'/ea-storefront/product/'+slug);assert.equal(r.status,404,slug);
 }
 for(const path of ['/qr-studio','/ea-storefront/catalog','/api/ea-storefront/design','/ea-storefront/product/brand-identity/sandbox','/api/ea-storefront/qr?url=https%3A%2F%2Fexample.invalid','/contact?offering=digital-card']){
  const r=await fetch(origin+path);assert.equal(r.status,404,path);
 }
 assert.equal((await fetch(origin+'/ea-storefront/demo/unknown')).status,404);
 assert.equal((await fetch(origin+'/ea-storefront/solutions/unknown')).status,404);
 for(const id of ['digital-card-1','digital-card-2','digital-card-3'])assert.equal((await fetch(origin+'/ea-storefront/experience/card/'+id)).status,200);
 assert.equal((await fetch(origin+'/ea-storefront/experience/card/unknown')).status,404);
 pass('unavailable routes and self-service denied');
 writeFileSync(out+'/results.json',JSON.stringify({scope:'local compiled app; loopback only; mocked contact; no hosted acceptance or provider receipt',commit:process.env.GITHUB_SHA,checks},null,2));
 console.log('RUN2_BROWSER_COMPLETE '+checks.length+' checks; no live delivery');
}finally{
 await browser?.close();server.kill('SIGTERM');writeFileSync(out+'/server.log',serverLog);
}
