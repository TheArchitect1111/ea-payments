import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
if(process.env.CI!=='true'||process.env.VERCEL)throw Error('Isolated CI only');
const secret=randomBytes(32).toString('hex');
const origin='http://127.0.0.1:3229',path='/admin/ea-factory/agent-manager';
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',ADMIN_SESSION_SECRET:secret,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/agent-manager-run1-20261208',PORT:'3229',HOSTNAME:'127.0.0.1'};
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3229'],{env,stdio:['ignore','pipe','pipe']});
let logs='',browser;server.stdout.on('data',x=>logs=(logs+x).slice(-10000));server.stderr.on('data',x=>logs=(logs+x).slice(-10000));
const cookie=role=>{
 const p=Buffer.from(JSON.stringify({email:'fixture@ea.invalid',name:'Synthetic owner',role,mfa:true,exp:Date.now()+600000})).toString('base64url');
 return {name:'ea_admin_session',value:p+'.'+createHmac('sha256',secret).update(p).digest('hex'),url:origin,httpOnly:true,sameSite:'Lax'};
};
try{
 for(let i=0;i<60&&!logs.includes('Ready');i++){if(server.exitCode!==null)throw Error('Server failed');await new Promise(r=>setTimeout(r,1000))}
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 let submitted=null;
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin===origin)return r.continue();
  if(u.origin==='https://github.com'&&u.pathname==='/TheArchitect1111/ea-central-operations/issues/new'){
   submitted=u;return r.fulfill({contentType:'text/html',body:'<h1>Private queue destination intercepted for testing</h1>'});
  }
  return r.abort();
 });
 const page=await ctx.newPage();
 await page.goto(origin+path,{timeout:120000});
 assert.equal(new URL(page.url()).pathname,'/admin/login');
 await ctx.addCookies([cookie('viewer')]);
 await page.goto(origin+path,{timeout:120000});
 assert.equal(await page.getByRole('heading',{name:'Agent Manager',exact:true}).count(),0);
 await ctx.addCookies([cookie('owner')]);
 await page.goto(origin+path,{timeout:120000});
 const heading=page.getByRole('heading',{name:'Agent Manager',exact:true});
 await heading.waitFor({timeout:60000});
 const control=page.getByRole('link',{name:'Submit objective'}).first();
 assert.ok(await control.isVisible());
 const rect=await control.boundingBox();assert.ok(rect&&rect.height>=44&&rect.width>120);
 const main=page.locator('main').filter({has:heading});
 assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Horizontal overflow in mobile page');
 mkdirSync('evidence/mobile',{recursive:true});await main.screenshot({path:'evidence/mobile/agent-manager.png'});
 await control.click();
 await page.waitForURL('https://github.com/TheArchitect1111/ea-central-operations/issues/new?**');
 assert.equal(submitted?.searchParams.get('title'),'[EA Assignment] Verify system');
 assert.match(submitted?.searchParams.get('body')||'',/Preserve Production/);
 writeFileSync('evidence/mobile/acceptance.json',JSON.stringify({width:390,anonymousDenied:true,viewerDenied:true,ownerAllowed:true,submissionDestinationVerified:true,liveGithubSession:false,liveHostedAdminSession:false},null,2));
 console.log('MOBILE BROWSER ACCEPTANCE: PASS (isolated signed fixture; private queue link verified, not live login)');
}finally{await browser?.close();server.kill('SIGTERM');}
