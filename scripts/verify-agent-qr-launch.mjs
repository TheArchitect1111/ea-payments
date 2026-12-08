import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
if(process.env.CI!=='true'||process.env.VERCEL)throw Error('Isolated CI only');
const secret=randomBytes(32).toString('hex');
const origin='http://127.0.0.1:3230';
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',ADMIN_SESSION_SECRET:secret,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/agent-qr-launch-candidate-20261208',PORT:'3230',HOSTNAME:'127.0.0.1'};
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3230'],{env,stdio:['ignore','pipe','pipe']});
let logs='',browser;server.stdout.on('data',x=>logs=(logs+x).slice(-15000));server.stderr.on('data',x=>logs=(logs+x).slice(-15000));
const logo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAX0lEQVR4nO2WQQoAIAgE2+j/X7ZbBEFKaLLgnILAhdEwiEiLpIdW/xEw1gmAY91lnl9RBaiMy539DV4mkF9Rag92TsvGDvErqgAV6xQ9b1Z+Rak9cNnS/IoqQAX1+dWYXM4SQxqFEkkAAAAASUVORK5CYII=','base64');
const dir='evidence/agent-qr-launch';
mkdirSync(dir,{recursive:true});
const cookie=role=>{
 const p=Buffer.from(JSON.stringify({email:'fixture@ea.invalid',name:'Synthetic owner',role,mfa:true,exp:Date.now()+600000})).toString('base64url');
 return {name:'ea_admin_session',value:p+'.'+createHmac('sha256',secret).update(p).digest('hex'),url:origin,httpOnly:true,sameSite:'Lax'};
};
function run(exe,args){const r=spawnSync(exe,args,{encoding:'utf8',timeout:30000});assert.equal(r.status,0,exe+' failed: '+r.stderr);return r.stdout.trim();}
const outcomes=[];
try{
 for(let i=0;i<75&&!logs.includes('Ready');i++){if(server.exitCode!==null)throw Error('Server failed');await new Promise(r=>setTimeout(r,1000))}
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,acceptDownloads:true});
 let campaignRequests=0;
 await ctx.route('**/*',r=>{const url=new URL(r.request().url());if(url.pathname==='/api/admin/qr-campaigns')campaignRequests++;return url.origin===origin?r.continue():r.abort()});
 const page=await ctx.newPage();
 const res=await page.goto(origin+'/qr-studio',{timeout:120000});assert.equal(res.status(),200);
 const heading=page.getByRole('heading',{name:'QR Studio',exact:true});await heading.waitFor({timeout:60000});
 assert.equal(await page.getByRole('heading',{name:'Client campaigns'}).count(),0);
 assert.equal(campaignRequests,0);
 for(const [id,url,branded] of [
 ['plain','https://example.com/',false],
 ['branded','https://example.org/offer?ref=qr&campaign=client-test',true],
 ['long','https://example.net/'+ 'abcdefghij'.repeat(20)+'?source=synthetic',true]
 ]){
  await page.getByLabel('QR name').fill(id);
  await page.getByLabel('Destination URL').fill(url);
  if(branded){await page.getByLabel('Client logo (optional)').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:logo});await page.getByAltText('Selected client logo').waitFor();}
  await page.getByRole('button',{name:'Generate QR',exact:true}).click();
  const qr=page.getByRole('img',{name:'QR code for '+url,exact:true});await qr.waitFor({timeout:30000});
  const main=page.locator('main').filter({has:heading});assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Mobile horizontal overflow');
  let download=page.waitForEvent('download');await page.getByRole('link',{name:'Download PNG'}).click();let file=await download;assert.equal(file.suggestedFilename(),id+'.png');await file.saveAs(dir+'/'+id+'.png');
  assert.equal(run('zbarimg',['--quiet','--raw',dir+'/'+id+'.png']),url,'PNG independent scan mismatch');
  download=page.waitForEvent('download');await page.getByRole('button',{name:'Download print-ready SVG'}).click();file=await download;assert.equal(file.suggestedFilename(),id+'.svg');await file.saveAs(dir+'/'+id+'.svg');
  if(branded)assert.match(readFileSync(dir+'/'+id+'.svg','utf8'),/<image href="data:image\/png;base64,/);
  run('rsvg-convert',['-w','1000','-h','1000','-o',dir+'/'+id+'-svg.png',dir+'/'+id+'.svg']);
  assert.equal(run('zbarimg',['--quiet','--raw',dir+'/'+id+'-svg.png']),url,'SVG independent scan mismatch');
  outcomes.push({id,pngDecoded:true,svgDecoded:true,logo:branded});
 }
 await page.getByLabel('Destination URL').fill('javascript:alert(1)');
 await page.getByRole('button',{name:'Generate QR',exact:true}).click();
 assert.equal(await page.getByRole('link',{name:'Download PNG'}).count(),0);
 assert.equal(campaignRequests,0,'Static generator made a campaign API request');
 await page.getByLabel('Destination URL').fill('https://example.com/');
 await page.getByRole('button',{name:'Generate QR',exact:true}).click();
 await page.getByRole('link',{name:'Download PNG'}).waitFor();
 await page.locator('main').filter({has:heading}).screenshot({path:dir+'/mobile.png'});
 const manager='/agent-manager';
 await ctx.clearCookies();
 const result=await page.goto(origin+manager);assert.equal(result.status(),200);
 await page.getByRole('heading',{name:'Agent Manager',exact:true}).waitFor();
 const submits=page.getByRole('link',{name:'Submit objective',exact:true});assert.equal(await submits.count(),3);
 const titles=[];for(const link of await submits.all()){const target=new URL(await link.getAttribute('href'));assert.equal(target.origin,'https://github.com');assert.equal(target.pathname,'/TheArchitect1111/ea-central-operations/issues/new');assert.equal(target.username,'');assert.equal(target.password,'');assert.deepEqual([...target.searchParams.keys()].sort(),['body','title']);titles.push(target.searchParams.get('title'));}
 assert.deepEqual(titles,['[EA Assignment] Verify system','[EA Assignment] Build status module','[EA Assignment] Generate verified AI code']);
 assert.equal(await page.locator('form').count(),0);
 assert.equal(await page.locator('input[type=password]').count(),0);
 assert.equal(campaignRequests,0);
 await page.screenshot({path:dir+'/manager.png'});
 await page.goto(origin+'/admin/ea-factory/agent-manager');assert.equal(new URL(page.url()).pathname,'/admin/login');
 writeFileSync(dir+'/acceptance.json',JSON.stringify({status:'PASS',outcomes,viewport:390,anonymousStaticOnly:true,publicLauncherOnly:true,privateQueueAuthorizationRequired:true,liveHumanSession:false,productionAuthorized:false},null,2));
 console.log('NARROW LAUNCH CANDIDATE MOBILE ACCEPTANCE: PASS (6 scans; stateless launcher; 3 private queue links; no legacy auth dependency)');

}catch(e){console.error(logs.slice(-8000));throw e;}finally{await browser?.close();server.kill('SIGTERM');}
