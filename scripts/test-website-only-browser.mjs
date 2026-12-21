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
  const categories=page.locator('.ea-category');assert.equal(await categories.count(),5);
  for(let i=0;i<5;i++)await categories.nth(i).locator('summary').click();
  assert.equal(await page.locator('.ea-suboption').count(),22);
  assert.equal(await page.locator('.ea-suboption[data-available="inquiry"]').count(),2);
  assert.equal(await page.locator('.ea-suboption[data-available="concept"] a').count(),0);
  for(let i=0;i<5;i++)await categories.nth(i).locator('summary').click();
  assert.match(await page.locator('#pricing').innerText(),/not activated for ordering/);
  const gallery=page.locator('#experience-gallery');await gallery.locator('.ea-brand-editor summary').click();await gallery.getByLabel('Business or personal name').fill('Synthetic Brand');
  const logo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=','base64');
  await gallery.getByLabel('Logo (PNG, JPEG, WebP)').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:logo});
  await gallery.locator('.ea-sample-logo').waitFor();assert.match(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);
  const select=gallery.locator('.ea-gallery-select select');assert.equal(await select.locator('option').count(),22);
  await select.selectOption('qr');await gallery.locator('.ea-branded-qr img[data-branded="true"]').waitFor();assert.match(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);
  await select.selectOption('automation');await gallery.locator('.ea-demo-task input').first().check();assert.match(await gallery.locator('.ea-demo-progress').innerText(),/1 of 3/);
  await select.selectOption('digital-card');assert.match(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);await gallery.getByRole('button',{name:'Reset sample brand'}).click();assert.doesNotMatch(await gallery.locator('.ea-sample-top').innerText(),/Synthetic Brand/);
  await select.selectOption('websites');await gallery.locator('.ea-brand-editor summary').click();
  await page.evaluate(()=>window.scrollTo(0,0));
  assert.equal(await page.locator('.ea-header-bar').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
  assert.equal(await page.locator('.ea-header-bar .ea-nav a').first().evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
  await page.screenshot({path:out+'/'+name+'-home.png',fullPage:true,animations:'disabled'});
  const hero=await page.locator('.ea-hero a.ea-primary').boundingBox();
  assert.ok(hero&&hero.y>=0&&hero.y+hero.height<=viewport.height,name+' main action below first screen');
  await page.locator('.ea-hero a.ea-primary').click();
  await page.getByRole('button',{name:/Attract more customers/}).click();
  await page.locator('#ea-recommendation h3').waitFor();
  const focused=await visible(page,'#ea-recommendation h3');assert.ok(focused.focused,'recommendation must receive focus');
  await visible(page,'#ea-recommendation .ea-eyebrow'); // preserve the complete category label, not only the heading
  assert.match(await page.locator('#ea-recommendation').innerText(),/website/i);
  await page.screenshot({path:out+'/'+name+'-recommendation.png',animations:'disabled'});
  await page.getByRole('button',{name:'Change my goal'}).click();
  assert.equal(await page.locator('#ea-recommendation').count(),0);
  await page.getByRole('button',{name:/Advance my career/}).click();
  assert.match(await page.locator('#ea-recommendation').innerText(),/don’t have a service available/);
  assert.equal(await page.locator('#ea-recommendation a[href*="offering="]').count(),0);
  await page.getByRole('button',{name:'Change my goal'}).click();
  await page.locator('#ea-situation').fill('I need a QR code');
  await page.locator('.ea-situation button').click();
  await visible(page,'#ea-recommendation h3');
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
  const web=await context.newPage();assert.equal((await web.goto(origin+webLink))?.status(),200);assert.match(await web.locator('h1').innerText(),/Thoughtfully made/);await web.locator('nav a[href="#services"]').click();await web.waitForURL('**#services');await web.close();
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
 pass('unavailable routes and self-service denied');
 writeFileSync(out+'/results.json',JSON.stringify({scope:'local compiled app; loopback only; mocked contact; no hosted acceptance or provider receipt',commit:process.env.GITHUB_SHA,checks},null,2));
 console.log('RUN2_BROWSER_COMPLETE '+checks.length+' checks; no live delivery');
}finally{
 await browser?.close();server.kill('SIGTERM');writeFileSync(out+'/server.log',serverLog);
}
