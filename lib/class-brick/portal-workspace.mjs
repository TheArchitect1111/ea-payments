// Server-owned role projections. Never return raw tenant state to a client.
export function projectLearningWorkspace(state,actor){
 const fail=()=>{throw Error("Workspace access denied")};
 if(!state||state.version!==1||state.organizationId!==actor?.organizationId||state.portalSlug!==actor?.portalSlug||actor.active!==true||!["student","instructor","admin"].includes(actor.role)||!Array.isArray(state.courses)||!Array.isArray(state.enrollments))fail();
 const available=state.courses.filter(c=>actor.role==="admin"||(actor.role==="instructor"?c.instructorId===actor.actorId:c.published===true));
 const courses=available.map(c=>{
  const base={id:c.id,title:c.title,published:c.published,lessonCount:c.lessonIds.length};
  if(actor.role==="student"){
   const e=state.enrollments.find(x=>x.courseId===c.id&&x.studentId===actor.actorId);
   return {...base,enrollment:e?.status??"not-enrolled",lessons:e?.status==="active"?c.lessonIds.map(id=>({id,completed:e.completed.includes(id),available:!!c.lessonContent?.find(l=>l.id===id&&l.body)})):[]}
  }
  const es=state.enrollments.filter(e=>e.courseId===c.id);
  return {...base,lessonIds:[...c.lessonIds],lessonDrafts:c.lessonIds.map(id=>({id,title:c.lessonContent?.find(l=>l.id===id)?.title??'',body:c.lessonContent?.find(l=>l.id===id)?.body??''})),counts:{pending:es.filter(e=>e.status==="pending").length,active:es.filter(e=>e.status==="active").length,revoked:es.filter(e=>e.status==="revoked").length,completed:es.filter(e=>e.status==="active"&&c.lessonIds.every(id=>e.completed.includes(id))).length}}
 });
 return {role:actor.role,courses};
}
export function createPortalActions({core,delivery,lessons,actor,session,readState,project}){
 if(typeof readState!=="function"||typeof project!=="function"||actor?.active!==true)throw Error("Workspace unavailable");
 const role=actor.role;
 const id=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
 const need=(v)=>{if(!v)throw Error("Action not allowed")};
 return Object.freeze({
  async dashboard(){return project(await readState(),actor)},
  async execute(input){
   need(input&&typeof input==="object"&&!Array.isArray(input));
   const action=input.action,courseId=input.courseId;
   if(action==="save-course"){need(["instructor","admin"].includes(role));return core.saveCourse(session,input.course)}
   need(id(courseId));
   if(role==="student"){
    switch(action){
     case "request-enrollment":return core.requestEnrollment(session,courseId);
     // Content delivery is not certified yet; do not allow a client to self-mark inaccessible lessons.
     case "open-lesson":need(lessons&&id(input.lessonId));return lessons.open(session,courseId,input.lessonId);
     case "complete-lesson":need(lessons&&id(input.lessonId));return lessons.complete(session,courseId,input.lessonId);
     case "welcome-kit":return delivery.welcomeKit(session,courseId);
     case "certificate":return delivery.issueCertificate(session,courseId);
     default:throw Error("Action not allowed");
    }
   }
   if(["instructor","admin"].includes(role)){
    if(action==="save-lesson"){need(lessons&&input.lesson?.courseId===courseId);return lessons.saveLesson(session,input.lesson)}
    if(action==="publish-course")return lessons?lessons.publish(session,courseId):core.publishCourse(session,courseId);
    if(action==="configure-delivery"){need(input.policy?.courseId===courseId);return delivery.configure(session,input.policy)}
    if(action==="record-assessment"){need(input.assessment?.courseId===courseId);return delivery.recordAssessment(session,input.assessment)}
   }
   throw Error("Action not allowed");
  }
 });
}
