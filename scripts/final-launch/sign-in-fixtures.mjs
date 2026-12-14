import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync('app/factory-preview/sign-in/sign-in-form.tsx','utf8');
const body=stripTypeScriptTypes(source.slice(source.indexOf('  async function submit'),source.indexOf('  return (\n    <main')));
const make=new Function('fetch','FormData','window','setStep','setError','step','next','const busy=false, checking=false, realm="client", setBusy=()=>{};'+body+';return submit');
const next='/factory-preview/delivery/ea-factory-preview-alpha/proj-syn-alpha-bricks-20261212-e886edb4';
async function tryForm(step,status,result,input='fixture') {
 let calls=0,error='',state=step,redirect='';
 class FakeForm {get(key){return key==='email'?'a@example.invalid':input}}
 const submit=make(async()=>{calls++;if(!status)throw new TypeError('Failed to fetch');return Response.json(result,{status})},FakeForm,{location:{assign:url=>redirect=url}},s=>state=s,e=>error=e,step,next);
 await submit({preventDefault(){}});
 assert.ok(calls<=1);
 return {calls,state,error,redirect};
}
assert.equal((await tryForm('password',200,{},'a@example.invalid')).calls,0);
assert.match((await tryForm('password',401,{})).error,/rejected/);
assert.match((await tryForm('password',503,{error:'Could not send the verification code.'})).error,/send the email/);
assert.match((await tryForm('password',0,{})).error,/No usable response/);
assert.equal((await tryForm('password',200,{})).state,'password');
assert.equal((await tryForm('password',200,{requiresMfa:true})).state,'mfa');
assert.equal((await tryForm('mfa',401,{})).redirect,'');
assert.equal((await tryForm('mfa',200,{ok:true})).redirect,next);
console.log('8 simulated sign-in cases passed');
