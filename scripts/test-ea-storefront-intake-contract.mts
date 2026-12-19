import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requirements, intakeRequirements, missingIntake } from '../lib/ea-storefront/intake-requirements.ts';
const catalog=JSON.parse(readFileSync('config/ea-storefront-catalog.json','utf8')) as {products:{slug:string}[]};
const slugs=catalog.products.map(x=>x.slug);
assert.equal(slugs.length,22);
assert.equal(new Set(slugs).size,22);
assert.deepEqual(Object.keys(requirements).sort(),[...slugs].sort());
for(const slug of slugs){
 const spec=intakeRequirements(slug)!;
 assert.ok(spec.questions.length>0&&spec.questions.length<=10,slug);
 assert.equal(new Set(spec.questions).size,spec.questions.length,slug);
 const blank=spec.questions.map(()=> '');
 assert.ok(missingIntake(slug,blank,[],false).length>=spec.questions.length,slug);
 const answered=spec.questions.map((_,i)=>'Synthetic detailed answer '+i);
 const category=['headshots','media-kit'].includes(slug)?'portrait':'photo';
 const photos=Array.from({length:spec.minImages},()=>({mime:'image/jpeg',category}));
 if(spec.minImages)for(const other of ['logo','source document']){
  assert.ok(missingIntake(slug,answered,photos.map(p=>({...p,category:other})),true).length,slug);
 }
 assert.deepEqual(missingIntake(slug,answered,photos,true),[],slug);
 if(spec.minImages)assert.ok(missingIntake(slug,answered,[],true).length,slug);
 assert.ok(missingIntake(slug,answered,[{mime:'image/jpeg',category:'photo'}],false).length,slug);
 assert.ok(missingIntake(slug,answered.map((a,i)=>i===0?' ':a),photos,true).length,slug);
}
assert.equal(intakeRequirements('__proto__'),null);
assert.equal(intakeRequirements('constructor'),null);
assert.equal(intakeRequirements('unknown'),null);
assert.ok(missingIntake('unknown',[],[],false).length);
assert.ok(missingIntake('memory-book',requirements['memory-book'].questions.map(()=> 'Synthetic test answer'),[{mime:'image/jpeg',category:'photo'}],true).length);
assert.ok(missingIntake('headshots',requirements.headshots.questions.map(()=> 'Synthetic test answer'),[{mime:'application/pdf',category:'source document'}],true).length);
console.log('PASS 22 offering intake requirement contracts; missing fields, image minimums, consent and unknown offering rejection');
