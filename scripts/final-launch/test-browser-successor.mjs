import assert from 'node:assert/strict';
import {contractFor} from './release-target.mjs';
import {browserTarget,admit,flows} from './run6-lifecycle.mjs';
import {browserOps,approval} from './run6-browser.mjs';
const old=contractFor('653').release;
const pin={...old,commit:'a'.repeat(40),tree:'b'.repeat(40),branch:'ea/unit-only',deployment:'dpl_TestOnly',origin:'https://ea-payments-testonly-the-architects-projects-cc813778.vercel.app'};
const f={release:pin,mode:'browser',module:'people'};
delete process.env.EA_RUN6_RELEASE;
assert.deepEqual(browserTarget(f),old);
process.env.EA_RUN6_RELEASE=JSON.stringify(pin);
assert.deepEqual(browserTarget(f),pin);
assert.deepEqual(browserTarget({...f,mode:'action-probe'}),old);
assert.throws(()=>approval(Buffer.from(JSON.stringify(f)),Buffer.alloc(0),''));
assert.throws(()=>browserTarget({...f,module:'billing'}));
for(const k of Object.keys(pin))assert.throws(()=>browserTarget({...f,release:{...pin,[k]:null}}));
for(const change of [{branch:'master'},{origin:old.origin},{commit:old.commit},{deployment:old.deployment},{hashes:{}},{projects:{}},{tree:'invalid'}]){
 const release={...pin,...change};
 process.env.EA_RUN6_RELEASE=JSON.stringify(release);
 assert.throws(()=>browserTarget({...f,release}));
}
process.env.EA_RUN6_RELEASE=JSON.stringify(pin);
const build={environment:'preview',branch:pin.branch,commitSha:pin.commit};
const context=b=>({request:{get:async url=>{
 assert(url.startsWith(pin.origin+'/api/'));
 return {status:()=>200,dispose:async()=>{},json:async()=>url.endsWith('build-info')?b:{authenticated:true,session:{slug:'ea-factory-preview-alpha',orgId:'recEaFactoryPreviewAlpha',role:'staff',realm:'portal'}}};
}}});
assert.equal(await admit(context(build),'alpha','staff',pin),'staff');
for(const bad of [{environment:'production'},{commitSha:old.commit},{branch:'master'}])await assert.rejects(admit(context({...build,...bad}),'alpha','guest',pin));
await assert.rejects(admit(context(build),'beta','guest',pin));
const marker='ea653-testonly',endpoint='/api/portal/'+marker;
for(const [module,pair] of Object.entries(flows)){
 if(module==='billing')continue;
 const names=[...pair,'invalid','recover','cleanup','deny','absent'];
 const controls=Object.fromEntries(names.map(n=>[n,{steps:[{click:'Test',response:endpoint}],resource:endpoint}]));
 const ops=browserOps({...f,module,controls,marker,writes:[endpoint]});
 assert(names.every(n=>typeof ops[n]==='function'));
}
console.log('PASS offline successor binding, identity rejection, and 22 noncommercial operation sets. Zero hosted credit.');
