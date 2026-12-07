// Fixed fictional acceptance references. No client records, external assets or tracking.
export async function fictionalReference(surface:'website'|'portal'):Promise<File>{
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=600;
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Unable to create fictional reference');
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
 const label=(value:string,x:number,y:number,size:number,color:string,weight=500)=>{ctx.font=weight+' '+size+'px system-ui, sans-serif';ctx.fillStyle=color;ctx.fillText(value,x,y);};
 rect(0,0,960,600,'#f5f7fa');rect(0,0,960,62,'#163149');
 label('ALPHA STUDIO  /  FICTIONAL DEMO',28,38,18,'#ffffff',700);
 if(surface==='website'){
  rect(0,62,960,270,'#214763');label('Make progress visible.',42,158,42,'#ffffff',700);
  label('A fictional community workspace',42,205,20,'#d9e6ef');
  rect(42,242,190,48,'#e1c18a');label('Explore the studio',58,272,16,'#163149',700);
  label('A clearer path forward',42,388,25,'#163149',700);
  ['One dashboard','Draft together','Stay informed'].forEach((t,i)=>{const x=42+i*299;rect(x,420,280,114,'#ffffff');rect(x,420,280,4,'#c4a16a');label(t,x+16,460,19,'#163149',700);label('Fictional example',x+16,490,14,'#526477');});
 }else{
  rect(0,62,200,538,'#e6edf3');
  ['Dashboard','Amplifi','Update Hub'].forEach((t,i)=>{label(t,25,124+i*54,17,'#163149',700);});
  label('Your workspace',230,124,34,'#163149',700);label('Fictional project overview',230,155,16,'#526477');
  ['Drafts','Updates','Progress'].forEach((t,i)=>{const x=230+i*235;rect(x,190,213,102,'#ffffff');label(t,x+18,220,16,'#526477');label(['2','3','40%'][i],x+18,265,28,'#163149',700);});
  rect(230,322,448,225,'#ffffff');label('Marketing drafts',248,358,22,'#163149',700);label('Review an internal sample',248,398,16,'#526477');label('Draft awaiting review',248,442,16,'#526477');
  rect(696,322,218,225,'#ffffff');label('Project updates',710,358,19,'#163149',700);label('Design review',710,402,15,'#526477');label('Next milestone',710,448,15,'#526477');
 }
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Unable to encode fictional reference')),'image/png'));
 if(blob.size>1500000)throw new Error('Fictional reference exceeds upload limit');
 return new File([blob],'alpha-fictional-'+surface+'.png',{type:'image/png'});
}
