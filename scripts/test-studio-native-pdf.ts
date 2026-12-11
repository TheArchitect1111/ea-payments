import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { renderStudioPdf, StudioPdfError } from '../lib/studio/native-pdf';
import { routeRenderers } from '../lib/studio/renderers';
async function main(){
const spec={title:'Studio native PDF acceptance',pages:Array.from({length:12},(_,i)=>({width:612,height:792,elements:[
  {kind:'rect',x:0,y:0,width:612,height:12,color:[0,0.13,0.41]},
  {kind:'text',x:48,y:48,size:24,font:'serif',text:'Page '+(i+1)},
  {kind:'text',x:48,y:110,size:12,text:'Searchable text (test) \\ & café\nLine two — 2027.'},
  {kind:'text',x:48,y:742,size:10,text:'Footer '+(i+1)},
]}))};
const pdf=renderStudioPdf(spec);
assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
assert.ok(pdf.length<5_000_000);
assert.deepEqual(renderStudioPdf(spec),pdf);
const parser=new PDFParse({data:new Uint8Array(pdf)});
try{
  const parsed=await parser.getText();
  assert.equal(parsed.total,12);
  for(let i=1;i<=12;i++){assert.ok(parsed.text.includes('Page '+i));assert.ok(parsed.text.includes('Footer '+i));}
  assert.ok(parsed.text.includes('café'));
  assert.ok(parsed.text.includes('Line two — 2027.'));
}finally{await parser.destroy();}
const rejects=(value:unknown)=>assert.throws(()=>renderStudioPdf(value),StudioPdfError);
rejects(null);
rejects({title:'Empty',pages:[]});
rejects({...spec,pages:Array.from({length:41},()=>spec.pages[0])});
rejects({title:'Overflow',pages:[{width:612,height:792,elements:[{kind:'text',x:610,y:10,size:20,text:'No'}]}]});
rejects({title:'Overflow',pages:[{width:612,height:792,elements:[{kind:'text',x:48,y:790,size:20,text:'No'}]}]});
rejects({title:'Image',pages:[{width:612,height:792,elements:[{kind:'image',x:10,y:10,width:100,height:100,jpeg:'AAAA'}]}]});
rejects({title:'Unsupported',pages:[{width:612,height:792,elements:[{kind:'text',x:48,y:48,size:12,text:'🙂'}]}]});
assert.ok(routeRenderers({projectType:'presentation',direction:'corporate-modern',needsPdf:true}).includes('ea-native-pdf'));
assert.ok(!routeRenderers({projectType:'website',direction:'corporate-modern'}).includes('ea-native-pdf'));
console.log('NATIVE STUDIO PDF: 12-page parser roundtrip, searchable text, bounds, input rejection and renderer routing PASS');

}
void main().catch(error=>{console.error(error);process.exitCode=1;});
