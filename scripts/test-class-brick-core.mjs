import { createClassCore } from '../lib/class-brick/core.mjs';
async function testClassCore(create){
  const a={organizationId:"recAlpha",portalSlug:"alpha"},b={organizationId:"recBeta",portalSlug:"beta"};
  const states=new Map([a,b].map(t=>[t.organizationId,{...t,version:1,courses:[],enrollments:[]}]));
  const sessions={teacher:{...a,actorId:"t1",role:"instructor",active:true},teacher2:{...a,actorId:"t2",role:"instructor",active:true},student:{...a,actorId:"s1",role:"student",active:true},other:{...a,actorId:"s2",role:"student",active:true},beta:{...b,actorId:"s1",role:"student",active:true},inactive:{...a,actorId:"s3",role:"student",active:false},unknown:{...a,actorId:"s4",role:"owner",active:true}};
  const adapters={authenticate:async token=>sessions[token],transact:async (scope,fn)=>{const state=JSON.parse(JSON.stringify(states.get(scope.organizationId)));const result=await fn(state);states.set(scope.organizationId,state);return result}};
  const core=create({tenant:a,...adapters}),otherCore=create({tenant:b,...adapters});
  let passed=0;
  const check=(value,message)=>{if(!value)throw Error(message);passed++};
  async function rejects(fn){let denied=false;try{await fn()}catch{denied=true}check(denied,"Expected rejection")}
  const c={id:"course1",title:"Synthetic course",lessonIds:["lesson1","lesson2"]};
  await rejects(()=>core.saveCourse("student",c));
  await rejects(()=>core.saveCourse("teacher",{...c,lessonIds:["lesson1","lesson1"]}));
  check((await core.saveCourse("teacher",c)).published===false,"draft");
  await rejects(()=>core.publishCourse("teacher2",c.id));
  await rejects(()=>core.requestEnrollment("student",c.id));
  check((await core.publishCourse("teacher",c.id)).published,"publish");
  await rejects(()=>core.saveCourse("teacher",c));
  await rejects(()=>core.requestEnrollment("beta",c.id));
  await rejects(()=>core.requestEnrollment("inactive",c.id));
  await rejects(()=>core.requestEnrollment("unknown",c.id));
  await rejects(()=>otherCore.requestEnrollment("beta",c.id));
  check((await core.requestEnrollment("student",c.id)).status==="pending","pending");
  check((await core.requestEnrollment("student",c.id)).status==="pending"&&states.get(a.organizationId).enrollments.length===1,"duplicate request");
  await rejects(()=>core.studentProgress("student",c.id));
  await rejects(()=>core.completeLesson("student",c.id,"lesson1"));
  check((await core.ownCourses("other")).length===0,"student isolation");
  // Test fixture only. No public or core activation path exists; production must use trusted fulfillment.
  states.get(a.organizationId).enrollments[0].status="active";
  await rejects(()=>core.completeLesson("other",c.id,"lesson1"));
  await rejects(()=>core.completeLesson("student",c.id,"foreign"));
  check((await core.completeLesson("student",c.id,"lesson1")).completed,"complete");
  await core.completeLesson("student",c.id,"lesson1");
  check((await core.studentProgress("student",c.id)).completed.length===1,"deduplication");
  await core.completeLesson("student",c.id,"lesson2");
  check((await core.studentProgress("student",c.id)).allLessonsCompleted,"progress");
  const corrupt=create({tenant:a,...adapters,transact:async(_scope,fn)=>fn(states.get(b.organizationId))});
  await rejects(()=>corrupt.ownCourses("student"));
  check(states.get(b.organizationId).enrollments.length===0,"second tenant untouched");
  await rejects(()=>Promise.resolve(create({tenant:{organizationId:"org_fake",portalSlug:"fake"},...adapters})));
  return passed;
}
console.log('Class Brick domain checks passed:', await testClassCore(createClassCore));
