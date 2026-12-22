import {DurableObject} from 'cloudflare:workers';
import {handleLedger,handleIssue} from './close-ledger-core.mjs';
export class LedgerRuntimeFixture extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.s=ctx.storage;this.e=env}
 async fetch(req){return (new URL(req.url).pathname==='/close-issue'?handleIssue:handleLedger)(req,this.e,this.s,{fetcher:async()=>Response.json(JSON.parse(this.e.FIXTURE_JWKS)),now:1900000000})}
}
export default {fetch(req,env){return env.LEDGER.getByName('EA-CLOSE-MANDATE-V1').fetch(req)}};
