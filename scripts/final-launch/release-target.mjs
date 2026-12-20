import assert from 'node:assert/strict';
import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {join,isAbsolute,resolve} from 'node:path';

const historical='ea/final-release-preview-20261205';
const candidate={
 commit:'bd6e2475634d2cfb601aab74861d1d621a44d0eb',
 tree:'1516d79be36d64b76a7e9b83c9863548c078a78e',
 deployment:'dpl_Xpfjxi9mVGEcpTDQvvTq56AxZzPd',
 origin:'https://ea-payments-3p8q5iota-the-architects-projects-cc813778.vercel.app'
};
const integration='ea/dual-launch-integration-20261215';
export function releaseBranch(r){
 if(r.commit!==candidate.commit)return historical;
 const expected=contractFor('653').release;
 for(const key of Object.keys(expected))assert.deepEqual(r[key],expected[key],'candidate pin mismatch: '+key);
 return integration;
}
export function contractFor(target=process.env.EA_CLOSURE_TARGET??'646'){
 assert(['646','653'].includes(target),'unknown closure target');
 const c=JSON.parse(readFileSync(new URL('../../config/closure/ea-646.json',import.meta.url),'utf8'));
 if(target==='653'){
  assert.deepEqual(c.release.projects,{"alpha":"proj-syn-alpha-bricks-20261212-e886edb4","beta":"proj-syn-beta-bricks-20261212-e886edb4"});
  assert.deepEqual(c.release.hashes,{"alpha":"d49d0df91a6418c8fbb01b47686203acfc2408e4876bd534975795b8e5abdf32","beta":"d51406d5637cebcd3e20d34812d1c4098d7149d5e45419ade233112e646f532b"});
  Object.assign(c.release,candidate);
  c.id='ea-653';c.issue=653;
 }
 return c;
}
export function operatorRoot(){
 const root=process.env.EA_OPERATOR_ROOT??(process.env.EA_CLOSURE_TARGET==='653'?undefined:process.env.LOCALAPPDATA);
 if(root)assert(isAbsolute(root),'absolute operator root required');
 return root;
}
export function profileFor(root,r,tenant,realm){
 if(!root)return null;
 assert(isAbsolute(root)&&['alpha','beta'].includes(tenant)&&['portal','client'].includes(realm));
 const expected=contractFor(r.commit===candidate.commit?'653':'646').release;
 assert.deepEqual(r,expected);
 return isolatedProfile(root,r,tenant,realm);
}
export function successorProfile(root,r,tenant,realm){
 assert.deepEqual(r,JSON.parse(process.env.EA_RUN6_RELEASE||'{}'));
 assert.match(r.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert(isAbsolute(root)&&['alpha','beta'].includes(tenant)&&['portal','simplifi','run6-payment'].includes(realm));
 return isolatedProfile(root,r,tenant,realm);
}
function isolatedProfile(root,r,tenant,realm){
 try{
  let path=realpathSync(root);
  for(const part of ['EA','FactoryPreviewProfiles',new URL(r.origin).hostname,tenant+'-'+realm,'Default','Preferences']){
   path=join(path,part);
   const info=lstatSync(path);
   if(info.isSymbolicLink()||realpathSync(path)!==path)return null;
   if(part==='Preferences'&&(!info.isFile()||info.nlink!==1))return null;
  }
  return resolve(path,'../..');
 }catch{return null}
}
