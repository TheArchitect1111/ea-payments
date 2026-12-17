import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import JSZip from 'jszip';
import { renderDetailedProof, validateDetailedSources, type DetailedDraft, type DetailedSource } from '../lib/ea-storefront/detailed-render.ts';

const photo=async(slot:number,name:string,category:string,background:string):Promise<DetailedSource>=>{
 const bytes=await sharp({create:{width:800,height:1000,channels:3,background}}).jpeg({quality:91}).toBuffer();
 return {meta:{slot,name,category,mime:'image/jpeg',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},bytes};
};
const first=await photo(0,'first.jpg','photo','#9a604d');
const second=await photo(1,'second.jpg','photo','#32688a');
const draft:DetailedDraft={slug:'memory-book',answers:['A lifetime of memories\nOur family album.','first.jpg | Our first home\nsecond.jpg | Our next adventure','second.jpg\nfirst.jpg','For our family, with love.'],assets:[first.meta,second.meta],permission:true,reviewed:true};
const memory=await renderDetailedProof(draft,[first,second]);
assert.equal(memory.mime,'application/pdf');
assert.equal(memory.sourceCount,2);
const pdf=await PDFDocument.load(memory.bytes);
assert.equal(pdf.getPageCount(),3);
assert.equal(pdf.getTitle(),'A lifetime of memories');
assert.ok(memory.bytes.length>4000);
await assert.rejects(()=>renderDetailedProof({...draft,reviewed:false},[first,second]),/Confirm all required/);
await assert.rejects(()=>renderDetailedProof({...draft,answers:[draft.answers[0],draft.answers[1],'first.jpg\nfirst.jpg',draft.answers[3]]},[first,second]),/every uploaded photograph/);
await assert.rejects(()=>renderDetailedProof({...draft,answers:[draft.answers[0],'first.jpg | One caption',draft.answers[2],draft.answers[3]]},[first,second]),/matching caption/);
await assert.rejects(()=>renderDetailedProof(draft,[first,{...second,bytes:first.bytes}]),/manifest mismatch/);
assert.throws(()=>validateDetailedSources({...draft,permission:false},[first,second]),/Confirm all required/);
const p1=await photo(0,'portrait-a.jpg','portrait','#506b84');
const p2=await photo(1,'portrait-b.jpg','portrait','#644b76');
const portraits:DetailedDraft={slug:'headshots',answers:['Professional profile, 600 x 800','Keep original wardrobe and background','Crop and light correction only'],assets:[p1.meta,p2.meta],permission:true,reviewed:true};
const proof=await renderDetailedProof(portraits,[p1,p2]);
assert.equal(proof.mime,'application/zip');assert.equal(proof.sourceCount,2);
const zip=await JSZip.loadAsync(proof.bytes);
assert.deepEqual(Object.keys(zip.files).sort(),['portrait-01.jpg','portrait-02.jpg','review.txt']);
for(const name of ['portrait-01.jpg','portrait-02.jpg']){
 const meta=await sharp(await zip.file(name)!.async('nodebuffer')).metadata();
 assert.equal(meta.width,600);assert.equal(meta.height,800);
}
assert.notDeepEqual(await zip.file('portrait-01.jpg')!.async('nodebuffer'),await zip.file('portrait-02.jpg')!.async('nodebuffer'));
await assert.rejects(()=>renderDetailedProof({...portraits,answers:['Profile, 2000 x 2400',...portraits.answers.slice(1)]},[p1,p2]),/resolution is too low/);
await assert.rejects(()=>renderDetailedProof({...portraits,answers:[portraits.answers[0],'Change my background',portraits.answers[2]]},[p1,p2]),/not supported/);
console.log('PASS detailed memory-book PDF and portrait ZIP manufacturing: 4 input photos, exact output geometry, caption/order validation, permission, integrity, and fail-closed styling checks');
