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


const logo=await photo(2,'logo.jpg','logo','#2f456a');
const website:DetailedDraft={slug:'websites',answers:['Example Studio\nCreative work for real people\nWe make useful things.','Services\nApproved service copy.\n\nAbout\nOur studio history.','About\nServices\nContact | https://example.com/contact','Requested domain: example.com','Static proof only\nfirst.jpg | Studio work table\nsecond.jpg | Studio landscape'],assets:[first.meta,second.meta,logo.meta],permission:true,reviewed:true};
const site=await renderDetailedProof(website,[first,second,logo]);
const siteZip=await JSZip.loadAsync(site.bytes);
const html=await siteZip.file('index.html')!.async('string');
assert.match(html,/Creative work for real people/);
assert.match(html,/Studio work table/);assert.match(html,/Studio landscape/);
assert.match(html,/https:\/\/example.com\/contact/);assert.ok(html.indexOf('id="section-1"><h2>About')<html.indexOf('id="section-2"><h2>Services'));
assert.equal((html.match(/data:image\//g)||[]).length,3);
await assert.rejects(()=>renderDetailedProof({...website,answers:[...website.answers.slice(0,4),'Static proof only']},[first,second,logo]),/alternative text/);
await assert.rejects(()=>renderDetailedProof({...website,answers:[...website.answers.slice(0,2),'About\nServices\nContact | javascript:alert(1)',...website.answers.slice(3)]},[first,second,logo]),/HTTPS/);
const card:DetailedDraft={slug:'digital-card',answers:['Example Person\nDesigner\nExample Studio','Phone | +1 555 123 4567 | public\nEmail | hidden@example.com | private','Website | https://example.com | public\nLinkedIn | https://linkedin.com/in/private-example | private','Private proof only\n#163b59'],assets:[p1.meta,logo.meta],permission:true,reviewed:true};
const cardProof=await renderDetailedProof(card,[p1,logo]);
const cardZip=await JSZip.loadAsync(cardProof.bytes);
const cardHtml=await cardZip.file('card.html')!.async('string'),vcard=await cardZip.file('contact.vcf')!.async('string');
assert.match(cardHtml,/Example Person/);assert.match(vcard,/TEL;TYPE=WORK,VOICE:/);
assert.ok(!cardHtml.includes('hidden@example.com')&&!vcard.includes('hidden@example.com')&&!cardHtml.includes('private-example'));
assert.ok(cardZip.file('website-qr.svg'));assert.equal((cardHtml.match(/data:image\//g)||[]).length,3);
await assert.rejects(()=>renderDetailedProof({...card,answers:[...card.answers.slice(0,3),'Publish immediately\n#163b59']},[p1,logo]),/Private proof only/);
console.log('PASS detailed website and digital card proofs: approved copy, navigation, all photos, explicit privacy, contact download, QR, unsafe destination rejection');
