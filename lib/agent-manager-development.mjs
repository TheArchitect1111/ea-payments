// Restricted development executor: builds actual reviewable source changes from a committed work order.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

const sha = s => createHash('sha256').update(s).digest('hex');
const denied = () => { throw Error('Development work order denied'); };
const safePath = p => typeof p==='string' && /^lib\/agent-manager-generated\/[a-z][a-z0-9-]{1,64}\.mjs$/.test(p);
const validDigest = d => typeof d==='string' && /^[a-f0-9]{64}$/.test(d);
export function validateDevelopment(input){
  if(!input||Object.keys(input).some(k=>!['changes'].includes(k))||!Array.isArray(input.changes)||input.changes.length<1||input.changes.length>4)denied();
  const seen=new Set();
  const changes=input.changes.map(c=>{
    if(!c||Object.keys(c).some(k=>!['path','before','content'].includes(k))||!safePath(c.path)||seen.has(c.path)||!(c.before===null||validDigest(c.before))||typeof c.content!=='string'||!c.content.trim()||Buffer.byteLength(c.content)>12000||c.content.includes('\0'))denied();
    seen.add(c.path);
    return {path:c.path,before:c.before,content:c.content};
  });
  return {changes};
}
function target(root,p){
  const base=realpathSync(root);
  const dest=resolve(base,p);
  if(!dest.startsWith(base+sep))denied();
  for(const part of ['lib','lib/agent-manager-generated',p]){
    const location=resolve(base,part);
    if(existsSync(location)&&lstatSync(location).isSymbolicLink())denied();
  }
  return dest;
}
export function applyDevelopment(input,root=process.cwd()){
  const order=validateDevelopment(input);
  const prepared=order.changes.map(c=>{
    const dest=target(root,c.path);
    const prior=existsSync(dest)?sha(readFileSync(dest)):null;
    const after=sha(c.content);
    if(prior!==c.before&&prior!==after)throw Error('Development precondition mismatch');
    return {...c,dest,after,prior};
  });
  for(const c of prepared){
    if(c.prior!==c.after){mkdirSync(dirname(c.dest),{recursive:true});writeFileSync(c.dest,c.content,{mode:0o644});}
    const checked=spawnSync(process.execPath,['--check',c.dest],{cwd:root,env:{PATH:process.env.PATH||''},encoding:'utf8',shell:false,timeout:5000});
    if(checked.status!==0||sha(readFileSync(c.dest))!==c.after)throw Error('Development syntax or readback failed');
  }
  return prepared.map(c=>({path:c.path,sha256:c.after}));
}
export function verifyDevelopment(input,root=process.cwd()){
  const order=validateDevelopment(input);
  return order.changes.map(c=>{
    const dest=target(root,c.path);
    if(!existsSync(dest)||sha(readFileSync(dest))!==sha(c.content))throw Error('Development output missing or changed');
    return {path:c.path,sha256:sha(c.content)};
  });
}
