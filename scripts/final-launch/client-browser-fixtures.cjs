const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto');
const src=fs.readFileSync('app/factory-preview/run-client-checks.mjs','utf8').replace('export async','async')+"\nrunChecks(pins)",digest=v=>crypto.createHash('sha256').update(v).digest('hex');
async function test(i,fault){
const u=new URL('https://ea-payments-fixture-the-architects-projects-cc813778.vercel.app/factory-preview/delivery/ea-factory-preview-'+(i?'beta':'alpha')+'/proj-syn-'+(i?'beta':'alpha')+'-bricks-20261212-e886edb4'),name=i?'beta':'alpha',id=u.pathname.split('/').pop(),slug=u.pathname.split('/')[3];
const a={title:'Fixture',projectId:id,report:{sourceCount:1},documents:[{visibility:'member',title:'Test',body:'test document'}]},raw=JSON.stringify(a),sum=digest(raw);
let blob,box;
const doc={getElementById(){return null},createElement(tag){if(tag==='aside')return box={style:{},append(){},setAttribute(){}};return {style:{},setAttribute(){},remove(){}}},body:{append(f){if(!f.src)return;const width=Number(f.style.cssText.match(/;width:(\d+)px/)[1]);f.contentWindow={innerWidth:width,location:u};f.contentDocument={fonts:{ready:Promise.resolve()},documentElement:{scrollWidth:width+(fault==='overflow'?10:0)},querySelector:()=>({innerText:'Fixture',getBoundingClientRect:()=>({height:20})}),querySelectorAll:()=>[{querySelector:x=>({textContent:x==='h2'?'Test':'test document'}),scrollWidth:100,clientWidth:100,getBoundingClientRect:()=>({width:100})}]};f.onload()}}};
const w={};w.top=w;
async function fetch(url,opts){
 assert.equal(new URL(url).origin,u.origin);assert.equal(opts.redirect,'error');
 let status=200,data;
 if(url.endsWith('build-info'))data={commitSha:'512dfb8436fc49d94c9a3c4664872cd2ca582d51',environment:fault==='production'?'production':'preview',branch:'ea/final-release-preview-20261205'};
 else if(url.endsWith('session'))data={realm:'client',organizationId:fault==='tenant'?'wrong':'recEaFactoryPreview'+(i?'Beta':'Alpha'),portalSlug:slug};
 else if(url.includes('/'+slug+'/')&&url.includes(id))data={delivery:{artifact:raw+(fault==='tamper'?'x':''),status:'published',sha256:sum,maintenance:{sha256:sum,status:'verified'}}};
 else{status=fault==='leak'?200:404;data={error:'Delivery not found.'}}
 return {status,json:async()=>data,headers:{get:k=>k==='content-type'?'application/json':null}}
}
await vm.runInNewContext(src.replace(i?'d51406d5637cebcd3e20d34812d1c4098d7149d5e45419ade233112e646f532b':'d49d0df91a6418c8fbb01b47686203acfc2408e4876bd534975795b8e5abdf32',sum),{pins:{origin:u.origin,deployment:"dpl_fixture",commit:"512dfb8436fc49d94c9a3c4664872cd2ca582d51",branch:"ea/final-release-preview-20261205"},AbortSignal,location:u,window:w,document:doc,crypto:crypto.webcrypto,fetch,TextEncoder,Blob,URL:{createObjectURL:b=>blob=b},setTimeout,clearTimeout});
if(fault){assert.ok(!blob);assert.match(box.textContent,/Stopped/);return}
assert.ok(blob,box.textContent);let data=await blob.text();assert.ok(!data.includes('test document'));const out=JSON.parse(data);assert.equal(Object.keys(out.files).length,6);for(const x of Object.values(out.cell.checks))assert.equal(digest(out.files[x.path]),x.sha256);
}
(async()=>{for(const i of [0,1])for(const f of [null,'production','tenant','tamper','leak','overflow'])await test(i,f);console.log('12 simulated browser checks passed')})()
