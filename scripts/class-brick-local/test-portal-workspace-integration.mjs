import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSyntheticClassStore } from './sqlite-store.mjs';
import { createClassCore } from '../../lib/class-brick/core.mjs';
import { createPortalActions, projectLearningWorkspace } from '../../lib/class-brick/portal-workspace.mjs';

const dir=mkdtempSync(join(tmpdir(),'class-workspace-'));
const dbPath=join(dir,'workspace.db');
const a={organizationId:'recSyntheticAcademyAlpha',portalSlug:'synthetic-academy-alpha'};
const b={organizationId:'recSyntheticAcademyBeta',portalSlug:'synthetic-academy-beta'};
const actor=(tenant,role,actorId)=>({...tenant,role,actorId,active:true});
const roles={teacher:actor(a,'instructor','teacher1'),otherTeacher:actor(a,'instructor','teacher2'),admin:actor(a,'admin','admin1'),student:actor(a,'student','learner1'),otherStudent:actor(a,'student','learner2'),betaAdmin:actor(b,'admin','admin2')};
let db, checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++};
const deny=async f=>{await assert.rejects(f);checks++};
const transact=async(scope,op)=>{
  for(let i=0;i<4;i++){
    const prior=db.read(scope);if(!prior)throw Error('Missing synthetic tenant');
    const snapshot=JSON.stringify(prior.state);
    const result=await op(prior.state);
    if(snapshot===JSON.stringify(prior.state))return result;
    if(db.compareAndSwap(scope,prior.revision,prior.state))return result;
  }
  throw Error('Concurrent update');
};
const service=(name,tenant=a)=>createPortalActions({core:createClassCore({tenant,authenticate:async token=>roles[token],transact}),delivery:{},actor:roles[name],session:name,readState:async()=>db.read(tenant).state,project:projectLearningWorkspace});
try{
  db=openSyntheticClassStore(dbPath);db.provision(a);db.provision(b);
  const teacher=service('teacher'),otherTeacher=service('otherTeacher'),student=service('student'),admin=service('admin'),beta=service('betaAdmin',b);
  await teacher.execute({action:'save-course',course:{id:'course-a',title:'Synthetic leadership',lessonIds:['lesson1','lesson2']}});
  ok((await teacher.dashboard()).courses.length===1,'instructor sees own draft');
  ok((await otherTeacher.dashboard()).courses.length===0,'other instructor sees no draft');
  ok((await student.dashboard()).courses.length===0,'student sees no draft');
  ok((await admin.dashboard()).courses.length===1,'organization admin sees draft');
  await deny(()=>otherTeacher.execute({action:'publish-course',courseId:'course-a'}));
  await deny(()=>student.execute({action:'publish-course',courseId:'course-a'}));
  await teacher.execute({action:'publish-course',courseId:'course-a'});
  ok((await student.dashboard()).courses[0].enrollment==='not-enrolled','published course visible');
  await student.execute({action:'request-enrollment',courseId:'course-a'});
  await student.execute({action:'request-enrollment',courseId:'course-a'});
  ok((await admin.dashboard()).courses[0].counts.pending===1,'one pending enrollment');
  ok((await service('otherStudent').dashboard()).courses[0].enrollment==='not-enrolled','student privacy');
  ok((await student.dashboard()).courses[0].lessons.length===0,'pending lessons denied');
  await deny(()=>student.execute({action:'complete-lesson',courseId:'course-a',lessonId:'lesson1'}));
  await deny(()=>student.execute({action:'activate-payment',courseId:'course-a'}));
  // Synthetic owner-controlled fixture only: no activation API or real payment.
  await transact(a,s=>{s.enrollments[0].status='active'});
  ok((await student.dashboard()).courses[0].lessons.length===2,'active enrollment projection');
  await deny(()=>student.execute({action:'complete-lesson',courseId:'course-a',lessonId:'lesson1'}));
  ok(db.read(a).state.enrollments[0].completed.length===0,'no premature completion');
  ok((await beta.dashboard()).courses.length===0,'second tenant isolated');
  await deny(()=>service('betaAdmin').dashboard());
  db.close();db=openSyntheticClassStore(dbPath);
  ok((await admin.dashboard()).courses[0].counts.active===1,'portal state persists after reopening');
  ok((await beta.dashboard()).courses.length===0,'second tenant remains isolated');
  console.log(JSON.stringify({status:'PASS',checks,scope:'local SQLite role workspace integration; synthetic actors; no hosted login, content or payment'}));
}finally{db?.close();rmSync(dir,{recursive:true,force:true})}
