import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeAssignment } from '../lib/agent-manager-generated/assignment-summary.mjs';
test('summarizes real checkpoint counts without confusing a blocked or incomplete assignment with success',()=>{
 const state={assignmentId:'example',status:'queued',releaseAuthorized:false,tasks:{a:{status:'passed'},b:{status:'retry'},c:{status:'failed'}}};
 assert.deepEqual(summarizeAssignment(state),{id:'example',total:3,passed:1,failed:1,pending:1,verified:false,releaseAuthorized:false});
 const complete={...state,status:'verified',tasks:{a:{status:'passed'}}};
 assert.equal(summarizeAssignment(complete).verified,true);
 assert.equal(summarizeAssignment({...complete,tasks:{a:{status:'queued'}}}).verified,false);
 assert.equal(summarizeAssignment({...complete,tasks:{}}).verified,false);
 assert.equal(summarizeAssignment({...complete,releaseAuthorized:true}).verified,false);
});
