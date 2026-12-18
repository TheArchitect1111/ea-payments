// EA Class Brick experimental domain core. No routes, payments, or production adapters.
// authenticate and transact must be trusted server-side adapters; transact must be atomic, isolated and durable.
// Enrollment stays pending until a separately verified fulfillment integration exists.
export function createClassCore({tenant, authenticate, transact}) {
  const key = v => typeof v==="string" && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
  const require = (v,m) => {if(!v)throw Error(m)};
  require(key(tenant?.organizationId)&&key(tenant?.portalSlug)&&tenant.organizationId.startsWith("rec")&&tenant.organizationId.length>3,"Persisted tenant required");
  require(typeof authenticate==="function"&&typeof transact==="function","Trusted adapters required");
  const scope=Object.freeze({organizationId:tenant.organizationId,portalSlug:tenant.portalSlug});
  const own=x=>x?.organizationId===scope.organizationId&&x?.portalSlug===scope.portalSlug;
  const validText=x=>typeof x==="string"&&x.trim().length>0&&x.length<=200;
  async function actor(session,roles){
    const a=await authenticate(session,scope);
    require(own(a)&&a.active===true&&key(a.actorId)&&roles.includes(a.role),"Access denied");
    return a;
  }
  async function run(session,roles,operation){
    const a=await actor(session,roles);
    return transact(scope, async state=>{
      require(own(state)&&state.version===1&&Array.isArray(state.courses)&&Array.isArray(state.enrollments),"Tenant state mismatch");
      return operation(state,a);
    });
  }
  const course=(s,id)=>s.courses.find(c=>c.id===id);
  const enrollment=(s,id,student)=>s.enrollments.find(e=>e.courseId===id&&e.studentId===student);
  function visible(c){return {id:c.id,title:c.title,lessonIds:[...c.lessonIds],published:c.published}}
  return Object.freeze({
    async saveCourse(session,input){
      return run(session,["instructor","admin"],(s,a)=>{
        require(key(input?.id)&&validText(input.title)&&Array.isArray(input.lessonIds)&&input.lessonIds.length>0&&input.lessonIds.length<=200&&input.lessonIds.every(key)&&new Set(input.lessonIds).size===input.lessonIds.length,"Invalid course");
        const prior=course(s,input.id);
        require(!prior||prior.instructorId===a.actorId||a.role==="admin","Course ownership required");
        require(!prior?.published,"Published course immutable; create a new version");
        const next={id:input.id,title:input.title.trim(),lessonIds:[...input.lessonIds],instructorId:prior?.instructorId??a.actorId,published:false};
        s.courses=s.courses.filter(c=>c.id!==next.id).concat(next);
        return visible(next);
      });
    },
    async publishCourse(session,id){
      return run(session,["instructor","admin"],(s,a)=>{
        const c=course(s,id);
        require(c&&(c.instructorId===a.actorId||a.role==="admin"),"Course ownership required");
        c.published=true;
        return visible(c);
      });
    },
    async requestEnrollment(session,courseId){
      return run(session,["student"],(s,a)=>{
        require(course(s,courseId)?.published===true,"Course unavailable");
        let e=enrollment(s,courseId,a.actorId);
        if(!e){e={courseId,studentId:a.actorId,status:"pending",completed:[]};s.enrollments.push(e)}
        return {courseId,status:e.status};
      });
    },
    async studentProgress(session,courseId){
      return run(session,["student"],(s,a)=>{
        const e=enrollment(s,courseId,a.actorId),c=course(s,courseId);
        require(e?.status==="active"&&c?.published,"Enrollment required");
        return {courseId,completed:[...e.completed],total:c.lessonIds.length,allLessonsCompleted:c.lessonIds.every(id=>e.completed.includes(id))};
      });
    },
    async completeLesson(session,courseId,lessonId){
      return run(session,["student"],(s,a)=>{
        const e=enrollment(s,courseId,a.actorId),c=course(s,courseId);
        require(e?.status==="active"&&c?.published&&c.lessonIds.includes(lessonId),"Lesson access denied");
        if(!e.completed.includes(lessonId))e.completed.push(lessonId);
        return {courseId,lessonId,completed:true};
      });
    },
    async ownCourses(session){
      return run(session,["student"],(s,a)=>s.enrollments.filter(e=>e.studentId===a.actorId).map(e=>({courseId:e.courseId,status:e.status})));
    }
  });
}
