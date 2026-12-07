import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPrincipalImage,interpretPrincipalVision,mergePrincipalMappings,partitionPrincipalRequirements,interpretPrincipalSurface} from '../lib/factory-principal-vision.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/2ZkAAAAASUVORK5CYII=','base64');
const catalog=['dashboard','amplifi','update-hub','applications'];
const standard=catalog.slice(0,3);
const valid={description:'Fictional design',headline:'Welcome',primaryColor:'#123456',accentColor:'#abcdef',lens:'editorial',mappings:[{index:0,modules:['applications'],reason:'Application form requested'}]};
const parse=(v)=>interpretPrincipalVision(JSON.stringify(v),catalog,2);
test('actual PNG bytes produce deterministic SHA and size metadata',()=>{const m=readPrincipalImage(png,'image/png');assert.equal(m.width,1);assert.equal(m.height,1);assert.match(m.sha256,/^[a-f0-9]{64}$/);assert.deepEqual(m,readPrincipalImage(png,'image/png'));});
test('mislabeled and oversized image input fails closed',()=>{assert.throws(()=>readPrincipalImage(png,'image/jpeg'));assert.throws(()=>readPrincipalImage(Buffer.alloc(1500001),'image/png'));const invalid=Buffer.from(png);invalid.writeUInt32BE(5000,16);assert.throws(()=>readPrincipalImage(invalid,'image/png'));});
test('structured vision output is restricted to catalog and required fields',()=>{assert.deepEqual(parse(valid).mappings,valid.mappings);assert.throws(()=>parse({...valid,lens:'unknown'}));assert.throws(()=>parse({...valid,headline:'<script>'}));assert.throws(()=>parse({...valid,mappings:[{index:0,modules:['fake'],reason:'invalid'}]}));assert.throws(()=>parse({...valid,mappings:[{index:2,modules:['applications'],reason:'invalid'}]}));assert.throws(()=>parse({...valid,mappings:[...valid.mappings,...valid.mappings]}));});
test('missing requirement and unsupported runtime integrations are reported, not certified',()=>{const result=mergePrincipalMappings(parse(valid),parse({...valid,mappings:[]}),2,standard);assert.deepEqual(result.missing,[1]);assert.deepEqual(result.unsupportedInPreview,['applications']);assert.deepEqual(result.modules,[...catalog].sort());assert.equal(result.status,'requirements-unmapped');});
test('all requirements mapped still requires review',()=>{const result=mergePrincipalMappings(parse(valid),parse({...valid,mappings:[{index:1,modules:['dashboard'],reason:'Dashboard requested'}]}),2,standard);assert.deepEqual(result.missing,[]);assert.equal(result.status,'review-required');});

test('explicit requirement routing is deterministic and cannot be expanded by untrusted visual mappings',()=>{
 const p=partitionPrincipalRequirements(['Member dashboard','Marketing draft review','Project updates'],catalog);
 assert.equal(p.unresolved.length,0);
 const result=interpretPrincipalSurface(JSON.stringify({...valid,mappings:[{index:99,modules:['fake'],reason:'Unsolicited mapping'}]}),catalog,p);
 assert.deepEqual(result.mappings.map(r=>r.modules),[['dashboard'],['amplifi'],['update-hub']]);
 assert.throws(()=>interpretPrincipalSurface(JSON.stringify({...valid,headline:'<script>'}),catalog,p));
});
test('unresolved requirements retain strict canonical mapping and original requirement index',()=>{
 const p=partitionPrincipalRequirements(['Member dashboard','A bespoke intake workflow','Project updates'],catalog);
 assert.deepEqual(p.unresolved,[{index:1,requirement:'A bespoke intake workflow'}]);
 const result=interpretPrincipalSurface(JSON.stringify(valid),catalog,p);
 assert.deepEqual(result.mappings.find(r=>r.index===1)?.modules,['applications']);
 assert.throws(()=>interpretPrincipalSurface(JSON.stringify({...valid,mappings:[{index:1,modules:['applications'],reason:'Invalid unresolved index'}]}),catalog,p));
 assert.throws(()=>interpretPrincipalSurface(JSON.stringify({...valid,mappings:[{index:0,modules:['unknown'],reason:'Unknown module'}]}),catalog,p));
 const missing=interpretPrincipalSurface(JSON.stringify({...valid,mappings:[]}),catalog,p);
 assert.deepEqual(mergePrincipalMappings(missing,missing,3,standard).missing,[1]);
});
