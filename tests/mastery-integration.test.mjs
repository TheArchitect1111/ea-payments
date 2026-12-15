import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMasteryStore} from '../lib/bricks/mastery/store.mjs';
import {pilotEnabled,masteryView,masteryEnroll,masteryAnswer,masterySessionId} from '../lib/bricks/mastery/pilot.mjs';
test('preview-only admission, no Amanda, fail closed',()=>{
 const env={VERCEL_ENV:'preview',EA_MASTERY_ENABLED:'1',EA_MASTERY_PREVIEW_TENANTS:'[{"slug":"alpha","organizationId":"recA"}]'};
 assert.equal(pilotEnabled(env,'alpha','recA'),true);
 for(const bad of [{...env,VERCEL_ENV:'production'},{...env,EA_MASTERY_ENABLED:'0'},{...env,EA_MASTERY_PREVIEW_TENANTS:'{bad'}])assert.equal(pilotEnabled(bad,'alpha','recA'),false);
 assert.equal(pilotEnabled(env,'beta','recA'),false);
 assert.equal(pilotEnabled(env,'alpha','recB'),false);
 assert.equal(pilotEnabled({...env,EA_MASTERY_PREVIEW_TENANTS:'[{"slug":"amanda-catherine","organizationId":"recA"}]'},'amanda-catherine','recA'),false);
});
test('REST storage contract: enrollment, scoped filters, concurrency, replay, isolation and fail-closed',async()=>{
 const rows=new Map();let fail=false;
 const fetcher=async(url,options)=>{
  if(fail)return {ok:false};
  const query=Object.fromEntries(url.split('?')[1].split('&').map(s=>{const [k,v]=s.split('=');return [k,decodeURIComponent(v)]}));
  const body=options.body?JSON.parse(options.body):null;
  const key=['organization_id','portal_slug','learner_id','session_id'].map(k=>options.method==='POST'?body[k]:query[k]?.slice(3)).join('|');
  const old=rows.get(key);
  let response=[];
  if(options.method==='POST'&&!old){rows.set(key,structuredClone(body));response=[body]}
  else if(options.method==='PATCH'&&old&&query.version==='eq.'+old.version){const row={...old,...body};rows.set(key,structuredClone(row));response=[row]}
  else if(options.method==='GET'&&old)response=[old];
  return {ok:true,json:async()=>structuredClone(response)};
 };
 const store=createMasteryStore({projectRef:'abcdefghijklmnopqrst',key:'fake-test-credential-no-network-123456',fetcher});
 const alpha={organizationId:'recA',portalSlug:'alpha',learnerId:'recLearnerA'};
 const peer={...alpha,learnerId:'recLearnerB'},beta={...alpha,organizationId:'recB',portalSlug:'beta'};
 assert.equal((await masteryView(store,alpha)).step,null);
 const initial=await masteryEnroll(store,alpha);
 assert.equal(initial.step.version,0);
 assert.equal((await masteryEnroll(store,alpha)).step.version,0);
 assert.equal(rows.size,1);
 assert.equal((await masteryView(store,peer)).step,null);
 assert.equal((await masteryView(store,beta)).step,null);
 assert.equal(Object.hasOwn(initial.step.question,'correct'),false);
 const command={eventId:'one',questionId:initial.step.question.id,choiceId:'b',confidence:'high',expectedVersion:0};
 const result=await masteryAnswer(store,alpha,command);
 assert.equal(result.feedback.correct,true);assert.equal(result.step.version,1);
 assert.equal((await masteryAnswer(store,alpha,command)).step.version,1);
 await assert.rejects(()=>masteryAnswer(store,alpha,{...command,eventId:'different'}),/Version conflict/);
 await assert.rejects(()=>masteryAnswer(store,peer,command),/Session not found/);
 const next={...command,eventId:'two',questionId:result.step.question.id,expectedVersion:1};
 const outcomes=await Promise.allSettled([masteryAnswer(store,alpha,next),masteryAnswer(store,alpha,{...next,eventId:'three'})]);
 assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
 assert.equal((await masteryView(store,alpha)).step.version,2);
 await masteryEnroll(store,beta);assert.equal((await masteryView(store,beta)).step.version,0);
 fail=true;await assert.rejects(()=>masteryView(store,alpha),/unavailable/);
 fail=false;assert.equal((await masteryView(store,alpha)).step.version,2);
 const corrupt=structuredClone(rows.get('recA|alpha|recLearnerA|'+masterySessionId));corrupt.state.scope.learnerId='wrong';
 rows.set('recA|alpha|recLearnerA|'+masterySessionId,corrupt);
 await assert.rejects(()=>masteryView(store,alpha),/scope/);
});
