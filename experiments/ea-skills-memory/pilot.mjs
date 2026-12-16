// Isolated engineering pilot. No production imports, automatic hooks or approval authority.
// AgentMemory workspace contract pinned in upstream.json. Only synthetic checkpoint references.
export const PILOT_SCOPES = Object.freeze({alpha:"ea-pilot-alpha",beta:"ea-pilot-beta"});
const validId = v => typeof v === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const isSha = v => typeof v === "string" && /^[a-f0-9]{40}$/.test(v);
const isDigest = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };

// Evaluate approved work-order criteria. Evidence must come from an independent trusted
// runner, not an agent's recollection. This is a completeness result, never release authority.
export function evaluateCompletion({workOrder,commit,evidence}) {
  requireThat(validId(workOrder?.id) && validId(workOrder?.projectId) && isSha(commit), "invalid work order or commit");
  const criteria = workOrder.acceptanceCriteria;
  requireThat(Array.isArray(criteria) && criteria.length > 0 && criteria.every(c=>typeof c==="string"&&c.trim()), "approved criteria required");
  requireThat(new Set(criteria).size===criteria.length, "duplicate criteria");
  requireThat(Array.isArray(evidence), "evidence array required");
  const rows = criteria.map((criterion,index)=>{
    const matches=evidence.filter(e=>e?.criterion===criterion && e?.workOrderId===workOrder.id && e?.projectId===workOrder.projectId && e?.commit===commit);
    const e=matches[0];
    const passed=matches.length===1 && e?.passed===true && validId(e.artifactId) && isDigest(e.sha256);
    return {index,criterion,passed,artifactId:passed?e.artifactId:null};
  });
  return {workOrderId:workOrder.id,projectId:workOrder.projectId,commit,rows,complete:rows.every(r=>r.passed),requiresIndependentApproval:true};
}

// Enforce fixed scope and loopback origin. Server tokens never enter payloads.
// The memory contains only structured synthetic evidence pointers; no customer text,
// raw logs, transcripts, approval decisions, payment details or arbitrary messages.
export function createPilotMemory({origin,token,scope,project,transport=globalThis.fetch}) {
  requireThat(typeof origin==="string" && /^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(origin), "loopback origin required");
  requireThat(Object.hasOwn(PILOT_SCOPES,scope), "synthetic scope required");
  requireThat(typeof token==="string" && token.length>=43 && /^[a-zA-Z0-9_-]+$/.test(token), "workspace credential required");
  requireThat(validId(project) && project.startsWith("synthetic-"), "synthetic project required");
  requireThat(typeof transport==="function", "HTTP transport required");
  const team=PILOT_SCOPES[scope];
  async function call(op,args,expected) {
    const res=await transport(origin+"/agentmemory/workspace",{
      method:"POST",redirect:"error",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({...args,op,team,project}),signal:AbortSignal.timeout(10000)
    });
    if (!expected.includes(res.status)) throw new Error("AgentMemory "+op+" HTTP "+res.status);
    return res.json();
  }
  return Object.freeze({
    saveCheckpoint({workOrderId,commit,eventId,artifactId,sha256,state}) {
      requireThat(validId(workOrderId)&&isSha(commit)&&validId(eventId)&&validId(artifactId)&&isDigest(sha256)&&["pending","verified","blocked"].includes(state),"invalid checkpoint reference");
      const content=JSON.stringify({workOrderId,commit,artifactId,sha256,state});
      return call("save",{eventId,session:workOrderId,messages:[{role:"assistant",content}]},[200,201]);
    },
    searchCheckpoint(workOrderId) {
      requireThat(validId(workOrderId),"invalid work order ID");
      return call("search",{query:workOrderId,limit:10},[200]);
    },
    getSource(id) {
      requireThat(validId(id),"invalid source ID");
      return call("get",{id},[200]);
    }
  });
}
