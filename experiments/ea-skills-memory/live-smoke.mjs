import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {resolve,join} from "node:path";
import {createPilotMemory,PILOT_SCOPES} from "./pilot.mjs";
const dir=resolve(process.env.EA_PILOT_DIR || "");
if (!process.env.EA_PILOT_DIR || !dir.includes("ea-memory-pilot-")) throw Error("dedicated disposable data directory required");
const project="synthetic-shared", workOrderId="workorder-pilot-resume-"+(process.env.EA_PILOT_NONCE||"fixture");
const commit="a".repeat(40),sha256="b".repeat(64);
const mode=process.argv[2], credentialFile=join(dir,"test-credentials.json");
const origin=process.env.EA_PILOT_ORIGIN||"http://127.0.0.1:3611";
if(mode==="provision"){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const credentials=Object.fromEntries(["writer","reader","beta"].map(id=>[id,randomBytes(32).toString("hex")]));
  const principals=Object.entries(credentials).map(([id,token])=>({id,tokenSha256:createHash("sha256").update(token).digest("hex"),grants:[{team:id==="beta"?PILOT_SCOPES.beta:PILOT_SCOPES.alpha,permissions:id==="writer"?["read","write"]:["read"]}]}));
  writeFileSync(join(dir,"workspaces.json"),JSON.stringify({principals}),{mode:0o600,flag:"wx"});
  // Credentials are ephemeral and never printed or committed. Mount policy only on a trusted disposable runner.
  writeFileSync(credentialFile,JSON.stringify(credentials),{mode:0o600,flag:"wx"});
  console.log("PASS disposable principals provisioned");
}else{
  const {readFileSync}=await import("node:fs");
  const keys=JSON.parse(readFileSync(credentialFile,"utf8"));
  const client=(id,scope="alpha")=>createPilotMemory({origin,token:keys[id],scope,project});
  const checkpoint={workOrderId,commit,eventId:"resume-checkpoint",artifactId:"artifact-pilot-acceptance",sha256,state:"verified"};
  const writer=client("writer"),reader=client("reader"),beta=client("beta","beta");
  if(mode==="write"){
    const first=await writer.saveCheckpoint(checkpoint), replay=await writer.saveCheckpoint(checkpoint);
    assert.ok(first.id); assert.equal(first.id,replay.id);
    await assert.rejects(reader.saveCheckpoint({...checkpoint,eventId:"reader-denied"}),/HTTP 403/);
    await assert.rejects(client("beta").searchCheckpoint(workOrderId),/HTTP 403/);
    assert.deepEqual((await beta.searchCheckpoint(workOrderId)).results,[]);
    console.log("PASS save, replay, read-only permission, cross-team denial");
  }else if(mode==="recall"){
    const matches=(await reader.searchCheckpoint(workOrderId)).results;
    assert.ok(Array.isArray(matches)&&matches.length>0,"checkpoint must survive restart and new client");
    const record=await reader.getSource(matches[0].sourceId);
    assert.ok(JSON.stringify(record).includes(workOrderId));
    assert.ok(JSON.stringify(record).includes(checkpoint.artifactId));
    assert.deepEqual((await beta.searchCheckpoint(workOrderId)).results,[]);
    console.log("PASS independent reader, restart persistence and tenant separation");
  }else throw Error("expected provision, write or recall");
}
