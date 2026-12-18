import {projectLearningWorkspace,createPortalActions} from '../lib/class-brick/portal-workspace.mjs';
async function testProjection(project,actions){
 let n=0;const ok=(v,m)=>{if(!v)throw Error(m);n++};async function deny(f){let x=false;try{await f()}catch{x=true}ok(x,"Expected refusal")}
 const t={organizationId:"recSynthetic",portalSlug:"synthetic"},state={...t,version:1,courses:[{id:"a",title:"Course A",published:true,instructorId:"t1",lessonIds:["lesson1"]},{id:"b",title:"Draft B",published:false,instructorId:"t2",lessonIds:["lesson2"]}],enrollments:[{studentId:"s1",courseId:"a",status:"active",completed:["lesson1"]},{studentId:"s2",courseId:"a",status:"pending",completed:[]}]};
 const actor=(role,actorId)=>({...t,role,actorId,active:true});
 const a=project(state,actor("student","s1"));ok(a.courses.length===1&&a.courses[0].lessons[0].completed,"own learning");ok(!JSON.stringify(a).includes("s2"),"no other students");
 const b=project(state,actor("student","s2"));ok(b.courses[0].lessons.length===0&&b.courses[0].enrollment==="pending","pending has no lessons");
 const c=project(state,actor("instructor","t1"));ok(c.courses.length===1&&c.courses[0].counts.completed===1,"instructor scope");
 const d=project(state,actor("admin","a1"));ok(d.courses.length===2,"admin scope");
 await deny(()=>project(state,{...actor("admin","a1"),organizationId:"recOther"}));
 await deny(()=>project(state,{...actor("admin","a1"),active:false}));
 await deny(()=>project(state,actor("owner","a1")));
 const called=[];const core={requestEnrollment:async(_,id)=>called.push(id),saveCourse:async(_,input)=>called.push(input.id),publishCourse:async(_,id)=>called.push(id)};const delivery={};
 const svc=r=>actions({core,delivery,actor:actor(r,r==="student"?"s1":"t1"),session:{},readState:async()=>state,project});
 await svc("student").execute({action:"request-enrollment",courseId:"a"});ok(called[0]==="a","student action");
 await deny(()=>svc("student").execute({action:"publish-course",courseId:"a"}));
 await deny(()=>svc("student").execute({action:"save-course",course:{id:"a"}}));
 await deny(()=>svc("instructor").execute({action:"request-enrollment",courseId:"a"}));
 await svc("instructor").execute({action:"save-course",course:{id:"new"}});ok(called[1]==="new","instructor action");
 await deny(()=>svc("admin").execute({action:"activate-payment",courseId:"a"}));
 return n;
}
console.log('Class Brick role workspace checks:',await testProjection(projectLearningWorkspace,createPortalActions));
