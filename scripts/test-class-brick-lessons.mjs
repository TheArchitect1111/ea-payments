import {createLessonWorkspace} from '../lib/class-brick/lesson-workspace.mjs';
async function testLessons(make){
 const t={organizationId:"recSyntheticAlpha",portalSlug:"synthetic-alpha"},b={organizationId:"recSyntheticBeta",portalSlug:"synthetic-beta"};
 let state={...t,version:1,courses:[{id:"c",title:"Synthetic",published:false,instructorId:"t",lessonIds:["l1","l2"]}],enrollments:[{courseId:"c",studentId:"s",status:"pending",completed:[]}]};
 const actors={t:{...t,active:true,role:"instructor",actorId:"t"},u:{...t,active:true,role:"instructor",actorId:"u"},s:{...t,active:true,role:"student",actorId:"s"},other:{...t,active:true,role:"student",actorId:"other"},beta:{...b,active:true,role:"student",actorId:"s"}};
 const l=make({tenant:t,authenticate:async x=>actors[x],transact:async(_t,op)=>{const next=JSON.parse(JSON.stringify(state));const r=await op(next);state=next;return r}});
 let n=0;const ok=(v,m)=>{if(!v)throw Error(m);n++};async function deny(f){let rejected=false;try{await f()}catch{rejected=true}ok(rejected,"Expected denial")}
 const input={courseId:"c",lessonId:"l1",title:"Example",body:"Synthetic class content"};
 await deny(()=>l.publish("t","c"));await deny(()=>l.saveLesson("s",input));await deny(()=>l.saveLesson("u",input));await deny(()=>l.saveLesson("t",{...input,body:""}));
 ok((await l.saveLesson("t",input)).saved,"draft content");await deny(()=>l.publish("t","c"));
 await l.saveLesson("t",{...input,lessonId:"l2"});ok((await l.publish("t","c")).published,"ready course");
 await deny(()=>l.saveLesson("t",input));await deny(()=>l.open("s","c","l1"));state.enrollments[0].status="active";
 await deny(()=>l.open("other","c","l1"));await deny(()=>l.open("beta","c","l1"));await deny(()=>l.complete("s","c","l1"));await deny(()=>l.open("s","c","foreign"));
 ok((await l.open("s","c","l1")).body===input.body,"authorized content");ok((await l.complete("s","c","l1")).completed,"completion");
 await l.complete("s","c","l1");ok(state.enrollments[0].completed.length===1,"no duplicate");
 state.enrollments[0].status="revoked";await deny(()=>l.open("s","c","l2"));await deny(()=>l.complete("s","c","l1"));
 return n;
}
console.log('Class Brick protected lesson checks:',await testLessons(createLessonWorkspace));
