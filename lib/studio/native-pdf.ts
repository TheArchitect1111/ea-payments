/**
 * Native Studio PDF renderer. Input coordinates are points from the top left.
 * No browser process, remote asset fetch, or filesystem access is required.
 * Deliberately limited to explicit pages, standard PDF fonts and RGB JPEGs.
 */
type RGB = [number, number, number];
type Element =
  | {kind:'text';x:number;y:number;text:string;size:number;color?:RGB;font?:'regular'|'bold'|'serif';lineHeight?:number}
  | {kind:'rect';x:number;y:number;width:number;height:number;color:RGB}
  | {kind:'image';x:number;y:number;width:number;height:number;jpeg:string};
export type StudioPdfDocument = {title:string;pages:{width:number;height:number;elements:Element[]}[]};
export class StudioPdfError extends Error {}
const MAX_OUTPUT = 4_400_000;
function requireThat(condition:unknown,message:string): asserts condition {
  if(!condition) throw new StudioPdfError(message);
}
function num(value:unknown,min:number,max:number):number {
  requireThat(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max,'Invalid coordinate or dimension.');
  return Math.round(value*1000)/1000;
}
function obj(value:unknown):Record<string,unknown>{
  requireThat(value!==null&&typeof value==='object'&&!Array.isArray(value),'Expected an object.');
  return value as Record<string,unknown>;
}
function rgb(value:unknown):string {
  requireThat(Array.isArray(value)&&value.length===3,'Expected RGB color.');
  return value.map(c=>num(c,0,1)).join(' ');
}
const cp1252:Record<string,number>={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
function literal(value:string):string{
  let s='';
  for(const c of value.normalize('NFC')){
    const n=cp1252[c]??c.codePointAt(0)!;
    requireThat((n>=32&&n<=126)||(n>=160&&n<=255)||Object.hasOwn(cp1252,c),'Unsupported character in Studio PDF text: '+c);
    s+='\\'+n.toString(8).padStart(3,'0');
  }
  return '('+s+')';
}
function jpegInfo(bytes:Buffer){
  requireThat(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217,'Invalid JPEG.');
  let i=2;
  while(i+4<=bytes.length){
    requireThat(bytes[i++]===255,'Invalid JPEG marker.');
    while(bytes[i]===255)i++;
    const marker=bytes[i++];
    if(marker===218||marker===217)break;
    requireThat(i+2<=bytes.length,'Truncated JPEG.');
    const len=bytes.readUInt16BE(i);
    requireThat(len>=2&&i+len<=bytes.length,'Truncated JPEG segment.');
    if(marker===192||marker===194){
      requireThat(len>=8&&bytes[i+2]===8&&bytes[i+7]===3,'Only 8-bit RGB JPEG images are supported.');
      const height=bytes.readUInt16BE(i+3),width=bytes.readUInt16BE(i+5);
      requireThat(width>0&&height>0&&width*height<=16_000_000,'JPEG dimensions exceed limit.');
      return {width,height};
    }
    i+=len;
  }
  throw new StudioPdfError('JPEG has no supported image frame.');
}
export function renderStudioPdf(input:unknown):Buffer{
  const doc=obj(input);
  requireThat(typeof doc.title==='string'&&doc.title.length>0&&doc.title.length<=200,'Document title required.');
  requireThat(Array.isArray(doc.pages)&&doc.pages.length>=1&&doc.pages.length<=40,'Use 1 to 40 explicit pages.');
  const objects:Buffer[]=[];
  const reserve=()=>{objects.push(Buffer.alloc(0));return objects.length;};
  const put=(id:number,value:string|Buffer)=>{objects[id-1]=typeof value==='string'?Buffer.from(value,'ascii'):value;};
  const add=(value:string|Buffer)=>{const id=reserve();put(id,value);return id;};
  const stream=(dictionary:string,bytes:Buffer)=>Buffer.concat([Buffer.from('<< '+dictionary+' /Length '+bytes.length+' >>\nstream\n','ascii'),bytes,Buffer.from('\nendstream','ascii')]);
  const catalog=reserve(),tree=reserve();
  const fonts=['Helvetica','Helvetica-Bold','Times-Roman'].map(f=>add('<< /Type /Font /Subtype /Type1 /BaseFont /'+f+' /Encoding /WinAnsiEncoding >>'));
  const info=add('<< /Title '+literal(doc.title)+' /Producer (EA Design Studio) >>');
  const pageIds:number[]=[];let totalImages=0;
  const images=new Map<string,{id:number;width:number;height:number}>();
  for(const rawPage of doc.pages){
    const page=obj(rawPage),w=num(page.width,144,1440),h=num(page.height,144,1440);
    requireThat(Array.isArray(page.elements)&&page.elements.length<=200,'A page may have up to 200 elements.');
    const commands:string[]=[];
    const refs:string[]=[];
    for(const raw of page.elements){
      const e=obj(raw),x=num(e.x,0,w),y=num(e.y,0,h);
      if(e.kind==='text'){
        requireThat(typeof e.text==='string'&&e.text.length<=6000,'Invalid text block.');
        const size=num(e.size,7,100),lh=num(e.lineHeight??size*1.35,size,200);
        const font=e.font??'regular';
        requireThat(font==='regular'||font==='bold'||font==='serif','Unknown font.');
        const f=font==='bold'?2:font==='serif'?3:1;
        const lines=e.text.split(/\r?\n/);
        requireThat(y+size+(lines.length-1)*lh<=h-2,'Text extends below page.');
        commands.push(rgb(e.color??[0,0,0])+' rg');
        for(let i=0;i<lines.length;i++){
          // Conservative upper bound for standard Type 1 font glyph widths.
          // Explicit line breaks are preserved, never silently clipped.
          requireThat(Array.from(lines[i]).length*size*1.05<=w-x,'Text line exceeds available width; wrap it before export.');
          commands.push('BT /F'+f+' '+size+' Tf 1 0 0 1 '+x+' '+(h-y-size-i*lh)+' Tm '+literal(lines[i])+' Tj ET');
        }
      }else if(e.kind==='rect'||e.kind==='image'){
        const width=num(e.width,1,w),height=num(e.height,1,h);
        requireThat(x+width<=w&&y+height<=h,'Element extends beyond page.');
        if(e.kind==='rect') commands.push(rgb(e.color)+' rg '+[x,h-y-height,width,height].join(' ')+' re f');
        else{
          requireThat(typeof e.jpeg==='string'&&e.jpeg.length<=2_800_000&&/^[A-Za-z0-9+/]+={0,2}$/.test(e.jpeg)&&e.jpeg.length%4===0,'Invalid base64 JPEG.');
          let image=images.get(e.jpeg);
          if(!image){
            const bytes=Buffer.from(e.jpeg,'base64');
            requireThat(bytes.toString('base64')===e.jpeg,'Noncanonical JPEG encoding.');
            totalImages+=bytes.length;
            requireThat(totalImages<=3_500_000,'Document image budget exceeded.');
            const dimensions=jpegInfo(bytes);
            const id=add(stream('/Type /XObject /Subtype /Image /Width '+dimensions.width+' /Height '+dimensions.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',bytes));
            image={id,...dimensions};images.set(e.jpeg,image);
          }
          const name='Im'+image.id;
          if(!refs.includes('/'+name+' '+image.id+' 0 R'))refs.push('/'+name+' '+image.id+' 0 R');
          // Fit without stretching.
          const scale=Math.min(width/image.width,height/image.height);
          const iw=image.width*scale,ih=image.height*scale;
          commands.push('q '+[iw,0,0,ih,x+(width-iw)/2,h-y-(height+ih)/2].map(n=>n.toFixed(4)).join(' ')+' cm /'+name+' Do Q');
        }
      }else throw new StudioPdfError('Unknown page element.');
    }
    const content=add(stream('',Buffer.from(commands.join('\n'),'ascii')));
    const id=add('<< /Type /Page /Parent '+tree+' 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /Font << '+fonts.map((f,i)=>'/F'+(i+1)+' '+f+' 0 R').join(' ')+' >> /XObject << '+refs.join(' ')+' >> >> /Contents '+content+' 0 R >>');
    pageIds.push(id);
  }
  put(catalog,'<< /Type /Catalog /Pages '+tree+' 0 R >>');
  put(tree,'<< /Type /Pages /Kids ['+pageIds.map(p=>p+' 0 R').join(' ')+'] /Count '+pageIds.length+' >>');
  const parts=[Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n','latin1')];
  const offsets=[0];let length=parts[0].length;
  objects.forEach((value,i)=>{
    offsets.push(length);
    const part=Buffer.concat([Buffer.from((i+1)+' 0 obj\n'),value,Buffer.from('\nendobj\n')]);
    length+=part.length;requireThat(length<=MAX_OUTPUT,'PDF exceeds export size budget.');parts.push(part);
  });
  const xref='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root '+catalog+' 0 R /Info '+info+' 0 R >>\nstartxref\n'+length+'\n%%EOF\n';
  parts.push(Buffer.from(xref,'ascii'));
  const result=Buffer.concat(parts);
  requireThat(result.length<=MAX_OUTPUT,'PDF exceeds export size budget.');
  return result;
}
