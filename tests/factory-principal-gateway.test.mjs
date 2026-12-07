import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePrincipalGateway,analyzePrincipalGateway} from '../lib/factory-principal-gateway.mjs';
const env={VERCEL:'1',VERCEL_ENV:'preview'};
const cfg={providers:[{id:'gateway',baseUrl:'https://ai-gateway.vercel.sh/v1',apiKey:''}]};
test('only configured Preview gateway with credential resolves',()=>{
 assert.equal(resolvePrincipalGateway(cfg,'',env),null);
 assert.equal(resolvePrincipalGateway(cfg,'fixture',{...env,VERCEL_ENV:'production'}),null);
 assert.equal(resolvePrincipalGateway({providers:[{...cfg.providers[0],baseUrl:'https://untrusted.invalid'}]},'fixture',env),null);
 assert.equal(resolvePrincipalGateway(cfg,'fixture',env).model,'openai/gpt-4.1-mini');
});
test('gateway vision request includes bounded image and JSON format',async()=>{
 const gateway=resolvePrincipalGateway(cfg,'fixture',env);
 const result=await analyzePrincipalGateway(gateway,'abc','image/jpeg','fictional',async(url,init)=>{
  assert.equal(url,'https://ai-gateway.vercel.sh/v1/responses');assert.equal(init.headers.Authorization,'Bearer fixture');
  const body=JSON.parse(init.body);assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,abc');assert.equal(body.max_output_tokens,1600);assert.equal(body.store,false);
  return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{"ok":true}'}]}]})};
 });
 assert.equal(result.text,'{"ok":true}');assert.equal(result.provider.id,'vercel-ai-gateway');assert.equal('credential' in result.provider,false);
});
test('unsupported mime prevents network call',async()=>{
 const result=await analyzePrincipalGateway(resolvePrincipalGateway(cfg,'fixture',env),'abc','image/gif','fictional',async()=>{throw Error('unexpected request')});
 assert.equal(result.text,null);
});
