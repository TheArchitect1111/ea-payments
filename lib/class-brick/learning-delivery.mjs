// Class Brick educational delivery domain; trusted server adapters only, no email or PDF rendering.
export function createLearningDelivery({tenant,authenticate,transact,clock}){
  const key=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,120}$/.test(v);
  const need=(v,m)=>{if(!v)throw Error(m)};
  const str=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
  need(/^rec[a-zA-Z0-9]+$/.test(tenant?.organizationId??"")&&key(tenant?.portalSlug)&&typeof authenticate==="function"&&typeof transact==="function"&&typeof clock==="function","Trusted adapters required");
  const scope=Object.freeze({organizationId:tenant.organizationId,portalSlug:tenant.portalSlug});
  const owned=x=>x?.organizationId===scope.organizationId&&x?.portalSlug===scope.portalSlug;
  async function run(session,roles,op){
    const a=await authenticate(session,scope);
    need(owned(a)&&a.active===true&&key(a.actorId)&&roles.includes(a.role),"Access denied");
    const now=clock();
    need(typeof now==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(now)&&Number.isFinite(Date.parse(now)),"Trusted time required");
    return transact(scope,s=>{
      need(owned(s)&&s.version===1&&Array.isArray(s.courses)&&Array.isArray(s.enrollments),"Invalid tenant state");
      s.learningDelivery??={policies:[],assessments:[],certificates:[]};
      const d=s.learningDelivery;
      need(["policies","assessments","certificates"].every(k=>Array.isArray(d[k])),"Invalid delivery state");
      return op(s,d,a,now);
    });
  }
  const course=(s,id)=>s.courses.find(c=>c.id===id);
  const policy=(d,id)=>d.policies.find(p=>p.courseId===id);
  function requireEnrollment(s,a,courseId){
    const c=course(s,courseId),e=s.enrollments.find(e=>e.studentId===a.actorId&&e.courseId===courseId);
    need(c?.published===true&&e?.status==="active","Active enrollment required");
    return {c,e};
  }
  function allowTeacher(c,a){need(c&&(c.instructorId===a.actorId||a.role==="admin"),"Course ownership required")}
  return Object.freeze({
    async configure(session,input){
      return run(session,["instructor","admin"],(s,d,a)=>{
        const c=course(s,input?.courseId);allowTeacher(c,a);
        need(key(input.version)&&str(input.instructorName,120)&&str(input.overview,2000)&&Array.isArray(input.objectives)&&input.objectives.length>=1&&input.objectives.length<=20&&input.objectives.every(v=>str(v,300))&&str(input.schedule,300)&&str(input.requiredMaterials,1000)&&str(input.technicalRequirements,1000)&&str(input.supportInstructions,1000)&&key(input.policyVersion),"Invalid delivery policy");
        need(Array.isArray(input.assessmentIds)&&input.assessmentIds.length>=1&&input.assessmentIds.length<=50&&input.assessmentIds.every(key)&&new Set(input.assessmentIds).size===input.assessmentIds.length&&Number.isInteger(input.passingPercent)&&input.passingPercent>=1&&input.passingPercent<=100,"Invalid assessment policy");
        need(!policy(d,c.id),"Policy immutable; create a new course version");
        const p={courseId:c.id,version:input.version,instructorName:input.instructorName,overview:input.overview,objectives:[...input.objectives],schedule:input.schedule,requiredMaterials:input.requiredMaterials,technicalRequirements:input.technicalRequirements,supportInstructions:input.supportInstructions,policyVersion:input.policyVersion,assessmentIds:[...input.assessmentIds],passingPercent:input.passingPercent};
        d.policies.push(p);return {courseId:c.id,version:p.version};
      });
    },
    async welcomeKit(session,courseId){
      return run(session,["student"],(s,d,a)=>{
        const {c}=requireEnrollment(s,a,courseId),p=policy(d,courseId);need(p,"Delivery policy missing");
        return {courseId,title:c.title,enrollmentStatus:"active",instructor:p.instructorName,overview:p.overview,objectives:[...p.objectives],schedule:p.schedule,requiredMaterials:p.requiredMaterials,technicalRequirements:p.technicalRequirements,preClassAssessments:[...p.assessmentIds],policyVersion:p.policyVersion,support:p.supportInstructions,accessPath:"/portal/"+scope.portalSlug+"/class-brick",deliveryStatus:"prepared-not-sent"};
      });
    },
    async recordAssessment(session,input){
      return run(session,["instructor","admin"],(s,d,a,now)=>{
        const c=course(s,input?.courseId);allowTeacher(c,a);
        const p=policy(d,c.id);need(p&&p.assessmentIds.includes(input.assessmentId)&&key(input.studentId)&&Number.isInteger(input.score)&&input.score>=0&&input.score<=100&&key(input.evidenceId),"Invalid assessment evidence");
        need(s.enrollments.some(e=>e.studentId===input.studentId&&e.courseId===c.id&&e.status==="active"),"Active enrollment required");
        const row={courseId:c.id,studentId:input.studentId,assessmentId:input.assessmentId,evidenceId:input.evidenceId,score:input.score,recordedBy:a.actorId,recordedAt:now,policyVersion:p.version};
        const prev=d.assessments.find(x=>x.evidenceId===row.evidenceId);
        if(prev){need(prev.courseId===row.courseId&&prev.studentId===row.studentId&&prev.assessmentId===row.assessmentId&&prev.score===row.score&&prev.recordedBy===row.recordedBy,"Assessment evidence conflict");return {...prev,replayed:true}}
        need(!d.certificates.some(x=>x.courseId===c.id&&x.studentId===input.studentId),"Certificate already issued; reviewed correction required");
        d.assessments.push(row);return {...row,replayed:false};
      });
    },
    async issueCertificate(session,courseId){
      return run(session,["student"],(s,d,a,now)=>{
        const {c,e}=requireEnrollment(s,a,courseId),p=policy(d,courseId);need(p,"Delivery policy missing");
        need(c.lessonIds.length>0&&c.lessonIds.every(id=>e.completed.includes(id)),"Lessons incomplete");
        for(const assessmentId of p.assessmentIds){
          const evidence=d.assessments.filter(x=>x.courseId===c.id&&x.studentId===a.actorId&&x.assessmentId===assessmentId&&x.policyVersion===p.version);
          need(evidence.length>0&&evidence[evidence.length-1].score>=p.passingPercent,"Assessment incomplete or below threshold");
        }
        const prev=d.certificates.find(x=>x.courseId===c.id&&x.studentId===a.actorId);
        if(prev)return {...prev,replayed:true};
        const row={courseId:c.id,courseTitle:c.title,studentId:a.actorId,issuedAt:now,policyVersion:p.version,kind:"certificate-of-completion",accredited:false};
        d.certificates.push(row);return {...row,replayed:false};
      });
    },
    async ownCertificate(session,courseId){
      return run(session,["student"],(s,d,a)=>{
        requireEnrollment(s,a,courseId);
        const c=d.certificates.find(x=>x.courseId===courseId&&x.studentId===a.actorId);
        return c?{...c}:null;
      });
    }
  });
}
