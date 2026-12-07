import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {chromium} from 'playwright';
import sharp from 'sharp';
if(process.env.CI!=='true'||process.env.VERCEL)throw Error('Isolated CI only');
const data=JSON.parse(readFileSync('tests/fixtures/stage2-hosted-solutions.json','utf8'));
const route='app/stage3-qa-local-only';
const evidence='artifacts/stage3-quality';
if(existsSync(route))throw Error('QA route already exists');
mkdirSync(route,{recursive:true});mkdirSync(evidence,{recursive:true});
const fixture=JSON.stringify(data);
writeFileSync(route+'/page.tsx',`'use client';
import {useState} from 'react';
import ExperiencePreview from '@/app/preview/experience/[slug]/[pageId]/ExperiencePreview';
import PrincipalPortalPreview from '@/app/factory-preview/principal-assembly/PrincipalPortalPreview';
import s from '@/app/factory-preview/principal-assembly/principal.module.css';
const fixtures=${fixture};
export default function QAPage(){
 const [project,setProject]=useState(0),[surface,setSurface]=useState('website'),[verified,setVerified]=useState(false);
 const f=fixtures[project],w=f.website.presentation;
 return <div className={s.workspace}><div className={s.shell}><div className={s.row}><button onClick={()=>{setProject(0);setVerified(false)}}>Harbor</button><button onClick={()=>{setProject(1);setVerified(false)}}>Horizon</button><button onClick={()=>{setSurface('website');setVerified(false)}}>Website</button><button onClick={()=>{setSurface('portal');setVerified(false)}}>Portal</button></div><div className={s.previewStage} data-testid="surface">{surface==='website'?<div className={s.websiteFrame} data-layout={w.layout} data-tone={w.tone} data-density={w.density}><ExperiencePreview title="Principal draft" data={f.website.puckData as any} footerLabel="Internal draft"/></div>:<PrincipalPortalPreview key={f.project_id} portal={f.portal as any} native={{dashboard:f.dashboard,records:f.records??[]}} onVerify={()=>setVerified(true)}/>}</div>{verified&&<p role="status">Verification review opened</p>}</div></div>
}
`);
const nonce=randomUUID().replaceAll('-','');
const env={...process.env,NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',EA_FACTORY_SYNTHETIC_NEXT_DIST_DIR:'.next/ea-factory-synthetic-build-'+nonce,PORT:'3217',HOSTNAME:'127.0.0.1'};
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3217'],{env,stdio:['ignore','pipe','pipe']});
let logs='',browser;server.stdout.on('data',x=>logs=(logs+x.toString()).slice(-15000));server.stderr.on('data',x=>logs=(logs+x.toString()).slice(-15000));
const origin='http://127.0.0.1:3217';
const report=[];
try{
 for(let i=0;i<90&&!logs.includes('Ready in');i++)await new Promise(r=>setTimeout(r,1000));
 browser=await chromium.launch({headless:true});
 for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
  await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const res=await page.goto(origin+'/stage3-qa-local-only',{waitUntil:'networkidle',timeout:120000});
  assert.equal(res.status(),200);
  for(const [i,f] of data.entries()){
   const name=i===0?'Harbor':'Horizon';
   await page.getByRole('button',{name,exact:true}).click();
   await page.getByRole('button',{name:'Website',exact:true}).click();
   const surface=page.getByTestId('surface');
   const headline=f.website.puckData.content.find(x=>x.type==='EAHero').props.title;
   await surface.getByRole('heading',{name:headline,exact:true}).waitFor();
   assert.ok(await surface.getByRole('heading',{level:1}).count()===1);
   const links=surface.locator('a[href^="#"]');
   for(const link of await links.all()){
    const id=(await link.getAttribute('href')).slice(1);
    assert.equal(await page.locator('[id="'+id+'"]').count(),1,'broken anchor '+id);
   }
   assert.ok(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'website horizontal clipping');
   // A clipped grid may have no scroll overflow while its text overlaps.
   const navItems=surface.locator('.eb-site-nav-inner').locator('.eb-site-nav-brand,.eb-site-nav-links,.eb-site-nav-cta');
   const navBoxes=await navItems.evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).display!=='none').map(n=>{const b=n.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}}));
   for(let i=0;i<navBoxes.length;i++)for(let j=i+1;j<navBoxes.length;j++){
    const a=navBoxes[i],b=navBoxes[j];
    assert.ok(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1,'navigation boxes overlap');
   }
   const hero=surface.locator('.eb-hero');
   const contrast=await hero.locator('h1').evaluate(el=>{
    const rgb=s=>s.match(/[\d.]+/g)?.slice(0,3).map(Number);
    const lum=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const a=rgb(getComputedStyle(el).color),b=rgb(getComputedStyle(el.closest('.eb-hero')).backgroundColor);
    const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
   });
   assert.ok(contrast>=3,'headline contrast below large-text threshold');
   const file=evidence+'/'+name.toLowerCase()+'-website-'+width+'.png';
   await surface.screenshot({path:file});
   await surface.locator('.eb-hero a').click();
   assert.equal(new URL(page.url()).hash,'#principal-contact');
   await page.getByRole('button',{name:'Portal',exact:true}).click();
   await surface.getByRole('heading',{name:f.portal.headline,exact:true}).waitFor();
   const nav=surface.getByRole('navigation',{name:'Draft portal modules'});
   assert.equal(await nav.getByRole('button').count(),3);
   for(const b of f.portal.bricks.filter(x=>x.id!=='dashboard')){
    const button=nav.getByRole('button',{name:b.name,exact:true});
    await button.focus();await page.keyboard.press('Enter');
    await surface.getByRole('heading',{name:b.name,exact:true}).waitFor();
    assert.equal(await button.getAttribute('aria-current'),'page');
   }
   await nav.getByRole('button',{name:'Dashboard',exact:true}).click();
   assert.ok(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'portal horizontal clipping');
   const portalFile=evidence+'/'+name.toLowerCase()+'-portal-'+width+'.png';
   await surface.screenshot({path:portalFile});
   await surface.getByRole('button',{name:'Review workflow verification'}).click();
   await page.getByRole('status').filter({hasText:'Verification review opened'}).waitFor();
   assert.deepEqual(errors,[]);
   for(const img of [file,portalFile]){
    const bytes=await sharp(img).resize({width:width===390?300:720,height:720,fit:'inside'}).jpeg({quality:60}).toBuffer();
    console.log('QA_IMAGE '+img.split('/').pop()+' '+bytes.toString('base64'));
   }
   report.push({project:f.project_id,assemblyDigest:f.assembly_digest,artifactDigest:f.artifact_digest,width,website:'pass',portal:'pass',headlineContrast:contrast});
   console.log('STAGE3_BROWSER_PASS '+name+' '+width);
  }
  await ctx.close();
 }
 writeFileSync(evidence+'/report.json',JSON.stringify({scope:'isolated-browser-rendering-of-exact-hosted-stage2-snapshots',sourceCommit:process.env.GITHUB_SHA,report,independentVisualReview:'required',releaseAuthorized:false},null,2));
 console.log('STAGE3 BROWSER ACCEPTANCE PASS');
}catch(e){console.error(logs.slice(-10000));throw e}finally{await browser?.close();server.kill('SIGTERM');rmSync(route,{recursive:true,force:true});}
