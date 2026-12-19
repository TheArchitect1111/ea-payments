import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
const gh=(...args)=>JSON.parse(execFileSync('gh',args,{maxBuffer:64000000,stdio:['ignore','pipe','ignore']}))
const records=[]
for(const {name} of gh('repo','list','TheArchitect1111','--limit','250','--json','name')){
 const base='repos/TheArchitect1111/'+name
 const r={name,samples:[]}
 records.push(r)
 try{
 const sha=r.sha=gh('api',base+'/commits/HEAD','--jq',' .sha | @json')
 const {tree,truncated}=gh('api',base+'/git/trees/'+sha+'?recursive=1')
 r.truncated=truncated
 const files=tree.filter(x=>x.type==='blob'&&!/(node_modules|dist|vendor|build|\.next|fixtures|test|generated|\.min\.)/i.test(x.path)&&/\.(tsx?|jsx?|mjs|py|php|html|vue|svelte|go|rs|cs|yml)$/.test(x.path)&&x.size<160000)
 r.sources=files.length
 r.guidance=tree.filter(x=>/AGENTS\.md$/.test(x.path)).length
 for(const x of files.sort((a,b)=>weight(b.path)-weight(a.path)).slice(0,3)){
 const code=Buffer.from(gh('api',base+'/git/blobs/'+x.sha).content,'base64')
 r.samples.push({path:x.path,blob:x.sha,digest:createHash('sha256').update(code).digest('hex'),symbols:[...code.toString().matchAll(/(?:function|class|def|export const)\s+(\w+)/g)].slice(0,15).map(m=>m[1])})
 }
 r.status=r.samples.length?'Implemented but uncertified':'No eligible source sampled'
 }catch{r.status='Blocked';try{const repo=gh('api',base);r.empty=repo.size===0;r.defaultBranch=repo.default_branch}catch{}}
 writeFileSync(process.argv[2],JSON.stringify(records,null,2))
 console.log(name,r.samples.length,r.status)
}
function weight(p){return Number(/orchestrat|capability|registry|workflow|factory|agent|automation/i.test(p))*10+Number(/(app|index|main|server|page)\./i.test(p))*5-p.length/100}
