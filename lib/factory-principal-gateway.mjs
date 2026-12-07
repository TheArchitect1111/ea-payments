// Principal-only, bounded Vercel AI Gateway vision path.
export function resolvePrincipalGateway(config,requestOidc,env=process.env){
 if(env.VERCEL!=='1'||!(env.VERCEL_ENV==='preview'||env.VERCEL_ENV==='production'&&env.EA_FACTORY_PRINCIPAL_LIVE_ENABLED==='1'&&env.EA_FACTORY_PREVIEW_STORAGE!=='1'))return null;
 const candidate=config.providers?.find(p=>p.id==='gateway');
 if(!candidate||candidate.baseUrl!=='https://ai-gateway.vercel.sh/v1')return null;
 const credential=candidate.apiKey?.trim()||requestOidc?.trim();
 if(!credential)return null;
 return {credential,baseUrl:candidate.baseUrl,model:'openai/gpt-4.1-mini'};
}
export async function analyzePrincipalGateway(gateway,base64,mime,prompt,fetcher=fetch){
 const provider={id:'vercel-ai-gateway',ready:true,model:gateway.model};
 if(!['image/png','image/jpeg'].includes(mime))return {text:null,provider};
 const response=await fetcher(gateway.baseUrl+'/responses',{
  method:'POST',headers:{Authorization:'Bearer '+gateway.credential,'Content-Type':'application/json'},
  body:JSON.stringify({model:gateway.model,max_output_tokens:1600,temperature:0.2,store:false,
   text:{format:{type:'json_object'}},input:[{role:'user',content:[{type:'input_text',text:prompt},{type:'input_image',image_url:'data:'+mime+';base64,'+base64}]}]}),
  signal:AbortSignal.timeout(45000)
 });
 if(!response.ok){console.warn('[principal-vision] gateway rejected request',{status:response.status});return {text:null,provider};}
 const data=await response.json();
 const text=typeof data.output_text==='string'?data.output_text:data.output?.flatMap(item=>item.content??[]).filter(item=>item.type==='output_text').map(item=>item.text??'').join('\n');
 return {text:typeof text==='string'&&text.trim()?text.trim():null,provider};
}
