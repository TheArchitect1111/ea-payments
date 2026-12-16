// Isolated real upstream theme proof, not publication or a hosted customer site.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const upstream=resolve(process.env.EA_WEB_THEME_SOURCE||''),images=resolve(process.env.EA_OPENTEMPL_SOURCE||'');
assert.ok(process.env.EA_WEB_THEME_SOURCE&&upstream.includes('ea-web-theme-pilot'));
assert.ok(process.env.EA_OPENTEMPL_SOURCE&&images.includes('ea-opentempl-pilot'));
const out=resolve('artifacts/ea-web-theme-pilot');
await mkdir(out,{recursive:true});
const original=await readFile(join(upstream,'dist/index.html'),'utf8');
const css=await readFile(join(upstream,'dist/css/styles.css'),'utf8');
assert.ok(css.includes('Start Bootstrap - Agency')&&css.includes('Licensed under MIT'));
const image=async(name)=>'data:image/jpeg;base64,'+(await readFile(join(images,'apps/editor/public/library/photos',name+'.jpg'))).toString('base64');
const assets={hero:await image('coffee-pour'),products:[await image('coffee'),await image('bread'),await image('studio')]};
const brief={name:'Cedar Coffee Studio',headline:'Good coffee. Better mornings.',subhead:'A neighborhood coffee experience',services:[['Craft coffee','Thoughtfully prepared coffee, served with care.'],['Fresh baking','Simple pastries for a slow morning.'],['Community table','Make room for conversation and connection.']],portfolio:[['Your morning ritual','Coffee made with care'],['Fresh from the oven','Something delicious to share'],['A place to gather','A welcoming neighborhood space']],about:'Cedar Coffee Studio is a fictional neighborhood cafe created for this design rehearsal. A real site would use only the customer’s approved copy and photographs.',contact:'Explore our menu and plan your next visit.',cta:'Discover our coffee'};
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const blocked=[];
 await page.route('**/*',route=>{if(['data:','blob:'].includes(new URL(route.request().url()).protocol))return route.continue();blocked.push(route.request().url());return route.abort()});
 // Parse original markup in inert DOM. Retain original theme sections/grid classes.
 const html=await page.evaluate(({original,css,assets,brief})=>{
  const d=new DOMParser().parseFromString(original,'text/html');
  const need=s=>{const el=d.querySelector(s);if(!el)throw Error('Missing upstream section '+s);return el};
  const text=(s,v)=>{need(s).textContent=v};
  d.querySelectorAll('script,link,iframe,object,embed,form').forEach(e=>e.remove());
  d.querySelectorAll('body > section,body > div,body > footer').forEach(e=>{if(!['services','portfolio','about','contact'].includes(e.id)&&e.tagName!=='FOOTER')e.remove()});
  d.title=brief.name;
  d.querySelectorAll('meta[name=author],meta[name=description]').forEach(e=>e.remove());
  need('.navbar-brand').textContent=brief.name;
  need('.navbar-toggler').remove();
  need('#navbarResponsive').classList.remove('collapse');
  d.querySelectorAll('#navbarResponsive a[href="#team"]').forEach(e=>e.closest('li').remove());
  text('.masthead-subheading',brief.subhead);text('.masthead-heading',brief.headline);
  text('.masthead a',brief.cta);
  text('#services .section-heading','Made for your morning');text('#services .section-subheading','Three little reasons to visit');
  d.querySelectorAll('#services .col-md-4').forEach((e,i)=>{
    e.querySelector('.fa-stack')?.remove();
    e.querySelector('h4').textContent=brief.services[i][0];e.querySelector('p').textContent=brief.services[i][1];
    const n=d.createElement('div');n.className='ea-number';n.textContent='0'+(i+1);e.prepend(n);
  });
  text('#portfolio .section-heading','Explore the studio');text('#portfolio .section-subheading','A few of our favorite things');
  d.querySelectorAll('#portfolio .portfolio-item').forEach((e,i)=>{
    if(i>=3){e.parentElement.remove();return;}
    const a=e.querySelector('.portfolio-link');const img=a.querySelector('img');
    img.src=assets.products[i];img.alt=brief.portfolio[i][0];a.replaceWith(img);
    e.querySelector('.portfolio-caption-heading').textContent=brief.portfolio[i][0];
    e.querySelector('.portfolio-caption-subheading').textContent=brief.portfolio[i][1];
  });
  text('#about .section-heading','Our story');text('#about .section-subheading',brief.about);
  d.querySelector('#about .timeline')?.remove();
  text('#contact .section-heading','Come spend a morning with us');text('#contact .section-subheading',brief.contact);
  need('footer').textContent='Cedar Coffee Studio · Synthetic design review · Not a live business';
  // Remove leftover sample image assets and third-party references.
  d.querySelectorAll('img').forEach(e=>{if(!e.getAttribute('src')?.startsWith('data:image/'))e.remove()});
  d.querySelectorAll('a').forEach(e=>{if(!['#page-top','#services','#portfolio','#about','#contact'].includes(e.getAttribute('href')))e.removeAttribute('href')});
  d.querySelectorAll('*').forEach(e=>Array.from(e.attributes).forEach(a=>{if(a.name.startsWith('on')||a.name.startsWith('data-bs-'))e.removeAttribute(a.name)}));
  const style=d.createElement('style');
  style.textContent=css+'\n:root{--bs-primary:#31594b;--bs-primary-rgb:49,89,75}body{font-family:Arial,sans-serif;background:#fcfaf6;color:#243a32}#mainNav{position:sticky;top:0;background:#233c33!important;padding:12px 0}#mainNav .navbar-brand{font-size:20px;font-family:Georgia,serif;text-transform:none;color:#fff}#mainNav .navbar-nav .nav-item .nav-link{font-size:12px}#navbarResponsive{display:flex!important;flex:0 1 auto}header.masthead{background-image:linear-gradient(90deg,rgba(22,39,31,.9),rgba(22,39,31,.33)),url("'+assets.hero+'");background-position:center;padding-top:8rem;padding-bottom:8rem;text-align:left}header.masthead .masthead-heading{max-width:740px;text-transform:none!important;font:600 clamp(48px,7vw,88px)/1.02 Georgia,serif;letter-spacing:-.04em}header.masthead .masthead-subheading{font-family:Arial,sans-serif;font-style:normal;font-size:19px;letter-spacing:.04em}.btn-primary{background:#d4ac72;border-color:#d4ac72;color:#142a21}.page-section{padding:5rem 0}.section-heading{font-family:Georgia,serif;text-transform:none!important}.section-subheading{font-family:Arial,sans-serif!important;font-style:normal!important}.ea-number{font-size:24px;color:#31594b;font-weight:bold}.portfolio-item img{width:100%;height:270px;object-fit:cover;border-radius:6px}.portfolio-caption{background:#fff!important}.portfolio-caption-heading{font:600 22px Georgia,serif!important}section#contact{background:#233c33!important;color:white}section#contact .text-muted{color:#e5e0d4!important}#about .section-subheading{max-width:680px;margin:auto;line-height:1.7}footer{text-align:center;padding:24px}@media(max-width:600px){#mainNav .container{justify-content:center;gap:6px}#navbarResponsive .navbar-nav{flex-direction:row;gap:12px}#mainNav .nav-link{padding:6px 0!important}header.masthead{padding-top:5rem;padding-bottom:5rem}.page-section{padding:3rem 0}.portfolio-item img{height:220px}}';
  d.head.append(style);
  return '<!doctype html>'+d.documentElement.outerHTML;
 },{original,css,assets,brief});
 assert.ok(!/Lorem ipsum|Start Bootstrap Theme|It's Nice To Meet You/.test(html));
 await writeFile(join(out,'website.html'),html);
 for(const width of [390,1280]){
  await page.goto('about:blank');await page.setViewportSize({width,height:844});await page.setContent(html,{waitUntil:'load'});
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('#mainNav').getBoundingClientRect().top)<2 && scrollY===0),'Navigation must start at top');
  assert.equal(await page.locator('.masthead-heading').innerText(),brief.headline);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.images].every(i=>i.naturalWidth>0)));
  await page.screenshot({path:join(out,'website-'+width+'.png'),fullPage:true,animations:'disabled'});
  await page.locator('.masthead a').click();assert.equal(await page.evaluate(()=>location.hash),'#services');
 }
 await writeFile(join(out,'manifest.json'),JSON.stringify({sourceRevision:'b2d5d5c6b1396bc5b0e8dd92c693b106cfb7cee1',imageSource:'OpenTempl original bundled library 015064f1005e63563f73ebe0dfbeb84d90439bcc',sha256:createHash('sha256').update(html).digest('hex'),scope:'Synthetic theme adaptation; no live booking or publication',productionAuthorized:false},null,2));
 console.log('PASS actual Start Bootstrap theme, synthetic personalization, responsive rendering and navigation');
}finally{await browser.close()}
