import {createPublicKey,verify} from 'node:crypto'
import type {EAJob} from './workflows.js'
import type {GateEvidence} from './evidence.js'

// A controller can run in a separate image. Consume the issuer's signed plan,
// never an unsigned instruction from the job payload.
export function stackReceipt(job:EAJob,gate:GateEvidence,stage:'plan'|'review'){
 const {statement,signature}=gate.stack??{}
 if(!statement||!signature)throw Error('Missing signed Stack First receipt')
 const key=createPublicKey((process.env.EA_STACK_REVIEW_PUBLIC_KEY||'').replaceAll('\\n','\n'))
 if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(statement),key,Buffer.from(signature,'base64')))throw Error('Untrusted receipt')
 const p=JSON.parse(statement)
 if(p.version!==1||p.project!==job.project||p.job!==job.id||p.artifact!==job.artifactId||
    p.manifest!==job.manifestRef||p.outcome!==job.deliverable||
    !['tools','knowledge','resources','protocols'].every(k=>Array.isArray(p[k])&&p[k].length&&p[k].every((s:string)=>typeof s==='string'&&s.trim()))||
    !['reuse','enhance','integrate','build'].includes(p.decision)||
    (p.decision!=='reuse'&&!p.gapEvidence?.trim()))throw Error('Invalid discovery receipt')
 if(stage==='review'&&(['functional','desktopVisual','mobileVisual','creativeCritic'].some(k=>!gate.gates[k]?.proof?.trim())||p.inspected!==true||p.criticalDefects!==0||!p.reviewer?.trim()||p.tools.includes(p.reviewer)||
    !Number.isFinite(p.score)||p.score<9||p.score>10||!p.comparison?.trim()||
    !/^[a-f0-9]{64}$/.test(p.renderSha256)||!gate.sourceCommit||p.commit!==gate.sourceCommit||
    JSON.stringify(p.gates)!==JSON.stringify(gate.gates)))throw Error('Missing bound premium review')
 return statement
}
