// Bounded AI development: the model chooses a pure expression; only an allowlisted AST is compiled.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const ops={add:'+',sub:'-',mul:'*',div:'/',max:'Math.max',min:'Math.min'};
export function compileExpression(source){
 if(typeof source!=='string'||source.length>160)throw Error('Invalid expression length');
 const s=source.replace(/\s+/g,'');let i=0,nodes=0;
 function parse(depth=0){
  if(depth>6||++nodes>25)throw Error('Expression budget exceeded');
  const match=/^(?:[a-z]+|[0-9]+)/.exec(s.slice(i));
  if(!match)throw Error('Expected atom');
  const token=match[0];i+=token.length;
  if(token==='a'||token==='b')return token;
  if(/^\d+$/.test(token)&&Number(token)<=100)return String(Number(token));
  if(!Object.hasOwn(ops,token)||s[i++]!=='(')throw Error('Unknown operation');
  const left=parse(depth+1);if(s[i++]!==',')throw Error('Expected comma');
  const right=parse(depth+1);if(s[i++]!==')')throw Error('Expected close');
  const op=ops[token];return token==='max'||token==='min'?op+'('+left+','+right+')':'('+left+op+right+')';
 }
 const result=parse();if(i!==s.length)throw Error('Unexpected suffix');return result;
}
const cases=[
 {id:'remaining-work',objective:'Build a function that returns the remaining number of unfinished tasks. Input a is total task count; input b is completed task count. Never return a negative number even when completed exceeds total.',examples:[[12,5,7],[0,0,0],[3,8,0],[11,0,11],[7,7,0],[100,2,98]]},
 {id:'capacity-limit',objective:'Build a function that returns the total number of active jobs after accepting new requests, but cap the result at two. Input a is active jobs; input b is new jobs.',examples:[[0,0,0],[0,1,1],[1,1,2],[1,9,2],[2,4,2],[0,8,2]]}
];
const grammar='root ::= expr\nexpr ::= "a" | "b" | [0-9] | "10" | op "(" expr "," expr ")"\nop ::= "add" | "sub" | "mul" | "div" | "max" | "min"';
const digest=value=>createHash('sha256').update(value).digest('hex');
export async function develop({id,objective,examples},infer,outDir){
 if(!/^[a-z][a-z0-9-]{1,50}$/.test(id))throw Error('Invalid assignment ID');
 let failure='';
 for(let attempt=1;attempt<=3;attempt++){
  const raw=await infer('Write one expression in the following prefix notation. Variables a and b. Allowed functions add(x,y), sub(x,y), mul(x,y), div(x,y), max(x,y), min(x,y). sub(x,y) means x minus y. max and min select the larger and smaller number. Example: twice the sum of a and b is mul(2,add(a,b)). Output only the expression. Task: '+objective+' Examples [a,b,expected]: '+JSON.stringify(examples.slice(0,3))+(failure?' Last attempt failed: '+failure:''));
  console.log('Model attempt '+id+' #'+attempt+': '+JSON.stringify(raw));
  let expr;
  try{expr=compileExpression(raw);}catch{failure='invalid expression '+raw.slice(0,100);continue;}
  const code='export function solve(a,b){return '+expr+';}\n';
  // The compiler emits pure arithmetic only. The model never receives shell, network, or credentials.
  const fn=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).solve;
  const wrong=examples.find(([a,b,want])=>fn(a,b)!==want);
  if(wrong){failure='for inputs '+wrong[0]+','+wrong[1]+' expected '+wrong[2]+' but got '+fn(wrong[0],wrong[1]);continue;}
  mkdirSync(outDir,{recursive:true});const path=join(outDir,id+'.mjs');
  writeFileSync(path,code,{flag:'wx'});if(readFileSync(path,'utf8')!==code)throw Error('Output readback failed');
  return {id,attempt,modelOutput:raw,sha256:digest(code),checks:examples.length,status:'passed'};
 }
 throw Error('AI development did not satisfy independent acceptance: '+id);
}
async function infer(prompt){
 const response=await fetch('http://127.0.0.1:18081/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'local-coder',messages:[{role:'system',content:'You are a software development worker. Follow the requested expression grammar.'},{role:'user',content:prompt}],grammar,temperature:0.15,max_tokens:96}),signal:AbortSignal.timeout(60000)});
 if(!response.ok)throw Error('Local model unavailable: '+response.status);
 const data=await response.json();const raw=data.choices?.[0]?.message?.content;
 if(typeof raw!=='string'||!raw.trim())throw Error('Model returned no output');
 return raw.trim();
}
async function main(){
 const dir=resolve('evidence/ai-generated');const results=[];
 for(const objective of cases)results.push(await develop(objective,infer,dir));
 mkdirSync('evidence',{recursive:true});writeFileSync('evidence/ai-development.json',JSON.stringify({model:'Qwen2.5-Coder-1.5B-Instruct Q4_K_M',results,releaseAuthorized:false},null,2)+'\n');
 console.log('AI GENERATED SOURCE ACCEPTANCE: '+JSON.stringify(results));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
