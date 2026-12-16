import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PDFDocument} from 'pdf-lib';
import sharp from 'sharp';
import {describeTemplateFile,encryptTemplateFile,decryptTemplateFile,prepareTemplateFileDelivery,approvedTemplateFile} from '../lib/ea-storefront/template-file-package.ts';
const scope={organizationId:'org_preview_asset-alpha',projectId:'proj-syn-large-file'};
const foreign={...scope,organizationId:'org_preview_asset-beta'};
test('multi-megabyte original artwork and document survive encrypted storage, reference-only Factory approval and readback',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ea-template-file-'));
 try{
 const secret=randomBytes(32);
 const original=await sharp(randomBytes(1400*1800*3),{raw:{width:1400,height:1800,channels:3}}).png().toBuffer();
 assert.ok(original.length>1024*1024);
 const pdf=await PDFDocument.create();const img=await pdf.embedPng(original);
 pdf.addPage([700,900]).drawImage(img,{x:0,y:0,width:700,height:900});
 const bytes=Buffer.from(await pdf.save());
 const files=[describeTemplateFile('artwork.png',original),describeTemplateFile('memory-book.pdf',bytes)];
 const bundle=prepareTemplateFileDelivery('memory-book',scope,files);
 assert.ok(Buffer.byteLength(bundle.artifact)<47000);
 assert.equal(bundle.approvalRequired,true);assert.equal(bundle.published,false);assert.equal(bundle.fulfillmentComplete,false);
 for(const [i,file] of files.entries()){
  const data=[original,bytes][i],sealed=encryptTemplateFile(secret,scope,file,data);
  writeFileSync(join(dir,file.sha256),sealed,{mode:0o600});
  const approved=approvedTemplateFile(bundle.artifact,bundle.sha256,scope,file.name);
  assert.deepEqual(decryptTemplateFile(secret,scope,approved,readFileSync(join(dir,file.sha256))),data);
  assert.throws(()=>decryptTemplateFile(secret,foreign,approved,sealed));
  assert.throws(()=>decryptTemplateFile(secret,{...scope,projectId:'proj-syn-foreign'},approved,sealed));
  const altered=Buffer.from(sealed);altered[20]^=1;assert.throws(()=>decryptTemplateFile(secret,scope,file,altered));
  assert.throws(()=>decryptTemplateFile(randomBytes(32),scope,file,sealed));
  assert.throws(()=>encryptTemplateFile(secret,scope,file,Buffer.from('changed')));
 }
 assert.throws(()=>approvedTemplateFile(bundle.artifact,'0'.repeat(64),scope,files[0].name),/digest/);
 assert.throws(()=>approvedTemplateFile(bundle.artifact,bundle.sha256,foreign,files[0].name),/scope/);
 assert.throws(()=>approvedTemplateFile(bundle.artifact,bundle.sha256,scope,'other.pdf'),/not in approved/);
 assert.throws(()=>prepareTemplateFileDelivery('memory-book',scope,[files[0],files[0]]));
 assert.throws(()=>describeTemplateFile('../bad.pdf',bytes));
 console.log('PASS encrypted reference round trip; original bytes',original.length,'PDF bytes',bytes.length,'Factory manifest bytes',Buffer.byteLength(bundle.artifact));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
