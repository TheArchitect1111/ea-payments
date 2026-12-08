import test from 'node:test';
import assert from 'node:assert/strict';
import { createQrArtwork, validateQrDestination, qrFilename } from '../lib/bricks/ea-branded-qr';

test('valid destination is canonicalized', () => {
  assert.equal(validateQrDestination(' https://efficiencyarchitects.online '), 'https://efficiencyarchitects.online/');
  assert.equal(validateQrDestination('https://example.com/path?a=1'), 'https://example.com/path?a=1');
});
test('unsafe and malformed links fail closed', () => {
  for (const link of ['', 'javascript:alert(1)', 'data:text/html,test', '//example.com', 'https://user:pass@example.com', 'https://example.com/\npath', 'https://example.com/'+ 'a'.repeat(512)]) assert.throws(()=>validateQrDestination(link));
});
test('filenames are bounded and safe', () => {
  assert.equal(qrFilename('../ EA & Client', 'svg'), 'ea-client.svg');
  assert.equal(qrFilename('!!!', 'png'), 'ea-qr.png');
  assert.ok(qrFilename('x'.repeat(100),'svg').length <= 68);
});
test('both PNG and SVG artwork are generated', async () => {
  const art = await createQrArtwork('https://efficiencyarchitects.online/');
  assert.match(art.png, /^data:image\/png;base64,/);
  assert.match(art.svg, /<svg\b/);
  assert.match(art.svg, /viewBox="0 0 \d+ \d+"/);
  assert.equal(art.destination,'https://efficiencyarchitects.online/');
});

import { logoPlacement } from '../lib/bricks/ea-branded-qr';
test('logo knockout is centered and at most 14 percent of symbol width',()=>{for(let n=21;n<=177;n+=4){const p=logoPlacement(n);assert.ok(p.size/n<=0.14);assert.equal(p.start+p.size/2,4+n/2);}});

import { createBrandedQrSvg } from '../lib/bricks/ea-branded-qr';
test('branded SVG embeds only a bounded PNG and emits synthetic scan fixture',async()=>{
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAX0lEQVR4nO2WQQoAIAgE2+j/X7ZbBEFKaLLgnILAhdEwiEiLpIdW/xEw1gmAY91lnl9RBaiMy539DV4mkF9Rag92TsvGDvErqgAV6xQ9b1Z+Rak9cNnS/IoqQAX1+dWYXM4SQxqFEkkAAAAASUVORK5CYII=';
 const svg=await createBrandedQrSvg('https://efficiencyarchitects.online/',logo);
 assert.match(svg,/<image href="data:image\/png;base64,/);
 assert.match(svg,/<rect x=/);
 await assert.rejects(()=>createBrandedQrSvg('https://efficiencyarchitects.online/','data:image/svg+xml,<svg/>'));
 if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='feature/ea-branded-qr-20261201') {const fixture=Buffer.from(svg).toString('base64');for(let i=0;i<fixture.length;i+=900)console.log('[EA-QR-SCAN-CHUNK]',i/900,fixture.slice(i,i+900));}
});
