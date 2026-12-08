// A scoped integration worker: copy reviewed, immutable source objects into an isolated checkout.
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {existsSync,lstatSync,readFileSync,writeFileSync,mkdirSync,realpathSync,renameSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
const allowedSource='99775426ed81ab1b88c3c508d283d0bdaa344fba';
const allowedPaths=new Set([
 'app/admin/qr-generator/QrGenerator.tsx','app/admin/qr-generator/page.tsx',
 'app/api/admin/qr-campaigns/route.ts','app/qr-go/[id]/route.ts',
 'lib/bricks/ea-branded-qr.ts','scripts/test-ea-branded-qr-hosted.mjs',
 'src/bricks/ea-branded-qr/preview-db.mjs','src/bricks/ea-branded-qr/preview-schema.sql',
 'src/bricks/ea-branded-qr/repository.mjs','tests/ea-branded-qr.test.mts'
]);
const denied=()=>{throw Error('Source integration work order denied')};
const hex40=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const blobSha=data=>createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
const digest=data=>createHash('sha256').update(data).digest('hex');
export function validateSourcePort(input){
 if(!input||Object.keys(input).some(k=>!['sourceCommit','files'].includes(k))||input.sourceCommit!==allowedSource||!Array.isArray(input.files)||input.files.length<1||input.files.length>allowedPaths.size)denied();
 const paths=new Set();
 const files=input.files.map(f=>{
  if(!f||Object.keys(f).some(k=>!['path','blobSha','before'].includes(k))||!allowedPaths.has(f.path)||paths.has(f.path)||!hex40(f.blobSha)||!(f.before===null||hex40(f.before)))denied();
  paths.add(f.path);return {path:f.path,blobSha:f.blobSha,before:f.before};
 });
 return {sourceCommit:input.sourceCommit,files};
}
function git(root,args){
 const r=spawnSync('git',args,{cwd:root,env:{PATH:process.env.PATH||'',HOME:process.env.HOME||'',GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1'},timeout:35000,maxBuffer:1024*1024,shell:false});
 if(r.status!==0||r.error)throw Error('Pinned source object unavailable');
 return r.stdout;
}
function dest(root,path){
 const base=realpathSync(root),parts=path.split('/');
 let current=base;
 for(const part of parts){current=resolve(current,part);if(!current.startsWith(base+sep)||existsSync(current)&&lstatSync(current).isSymbolicLink())denied();}
 return current;
}
function sourceObjects(order,root){
 try{git(root,['cat-file','-t',order.sourceCommit]);}catch{
  git(root,['-c','credential.helper=','fetch','--no-tags','--depth=1','https://github.com/TheArchitect1111/ea-payments.git',order.sourceCommit]);
 }
 return order.files.map(f=>{
  const row=git(root,['ls-tree',order.sourceCommit,'--',f.path]).toString().trim();
  if(!row.startsWith('100644 blob '+f.blobSha+'\t')&&!row.startsWith('100755 blob '+f.blobSha+'\t'))denied();
  const data=git(root,['show',order.sourceCommit+':'+f.path]);
  if(data.length>256000||blobSha(data)!==f.blobSha)denied();
  return {...f,data,destination:dest(root,f.path)};
 });
}
export function verifySourcePort(input,root=process.cwd()){
 const order=validateSourcePort(input);
 return order.files.map(f=>{
  const location=dest(root,f.path);
  if(!existsSync(location))throw Error('Integrated file missing');
  const actual=readFileSync(location);
  if(blobSha(actual)!==f.blobSha)throw Error('Integrated file digest mismatch');
  return {path:f.path,blobSha:f.blobSha,sha256:digest(actual)};
 });
}
export function applySourcePort(input,root=process.cwd()){
 const order=validateSourcePort(input);
 const files=sourceObjects(order,root);
 for(const f of files){
  const prior=existsSync(f.destination)?blobSha(readFileSync(f.destination)):null;
  if(prior!==f.before&&prior!==f.blobSha)throw Error('Integration precondition mismatch');
 }
 for(const f of files){
  if(existsSync(f.destination)&&blobSha(readFileSync(f.destination))===f.blobSha)continue;
  mkdirSync(dirname(f.destination),{recursive:true});
  const temp=f.destination+'.ea-port-tmp';
  if(existsSync(temp))denied();
  writeFileSync(temp,f.data,{flag:'wx',mode:0o644});renameSync(temp,f.destination);
 }
 return verifySourcePort(order,root);
}
