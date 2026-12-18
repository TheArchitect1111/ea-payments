// Preview lesson authoring and student delivery. Plain text only; no external files or real coursework seeded.
export function createLessonWorkspace({tenant,authenticate,transact}){
 const need=(v,m)=>{if(!v)throw Error(m)};
 const key=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
 const txt=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
 const own=x=>x?.organizationId===tenant.organizationId&&x?.portalSlug===tenant.portalSlug;
 need(/^rec[a-zA-Z0-9]+$/.test(tenant?.organizationId??"")&&key(tenant.portalSlug)&&typeof authenticate==="function"&&typeof transact==="function","Trusted scope required");
 async function run(session,roles,courseId,op){
  need(key(courseId),"Invalid course");const a=await authenticate(session,tenant);
  need(own(a)&&a.active===true&&roles.includes(a.role)&&key(a.actorId),"Access denied");
  return transact(tenant,s=>{
   need(own(s)&&s.version===1&&Array.isArray(s.courses)&&Array.isArray(s.enrollments),"Invalid scope");
   const c=s.courses.find(c=>c.id===courseId);need(c&&Array.isArray(c.lessonIds),"Course unavailable");
   return op(s,c,a);
  })
 }
 function teacher(c,a){need(a.role==="admin"||c.instructorId===a.actorId,"Course ownership required")}
 function enrollment(s,c,a){const e=s.enrollments.find(e=>e.courseId===c.id&&e.studentId===a.actorId);need(c.published===true&&e?.status==="active","Active enrollment required");return e}
 function lesson(c,id){need(key(id)&&c.lessonIds.includes(id),"Lesson unavailable");return (c.lessonContent??[]).find(l=>l.id===id)}
 return Object.freeze({
  async saveLesson(session,input){return run(session,["instructor","admin"],input?.courseId,(_s,c,a)=>{
   teacher(c,a);need(c.published!==true,"Published course immutable");lesson(c,input.lessonId);
   need(txt(input.title,200)&&txt(input.body,10000),"Lesson title and text required");
   const next={id:input.lessonId,title:input.title.trim(),body:input.body.trim()};
   c.lessonContent=(c.lessonContent??[]).filter(l=>l.id!==next.id).concat(next);
   return {courseId:c.id,lessonId:next.id,saved:true}
  })},
  async publish(session,courseId){return run(session,["instructor","admin"],courseId,(_s,c,a)=>{
   teacher(c,a);need(c.lessonIds.length>0&&c.lessonIds.every(id=>{const l=lesson(c,id);return l&&txt(l.title,200)&&txt(l.body,10000)}),"Every lesson needs content before publishing");
   c.published=true;return {courseId:c.id,published:true}
  })},
  async open(session,courseId,lessonId){return run(session,["student"],courseId,(s,c,a)=>{
   const e=enrollment(s,c,a),l=lesson(c,lessonId);need(l&&txt(l.body,10000),"Lesson content unavailable");
   e.opened??=[];need(Array.isArray(e.opened),"Invalid progress state");if(!e.opened.includes(l.id))e.opened.push(l.id);
   return {kind:"lesson",courseId:c.id,lessonId:l.id,title:l.title,body:l.body,completed:e.completed.includes(l.id)}
  })},
  async complete(session,courseId,lessonId){return run(session,["student"],courseId,(s,c,a)=>{
   const e=enrollment(s,c,a),l=lesson(c,lessonId);need(l&&txt(l.body,10000)&&Array.isArray(e.opened)&&e.opened.includes(l.id),"Open the published lesson first");
   if(!e.completed.includes(l.id))e.completed.push(l.id);
   return {courseId:c.id,lessonId:l.id,completed:true}
  })}
 })
}
