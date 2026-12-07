import test from 'node:test';
import assert from 'node:assert/strict';
import {premiumExperienceGate,PREMIUM_EXPERIENCE_CRITERIA} from '../lib/ea-principal-experience-gate.mjs';
test('premium experience requires separate evidence, never self-certifies',()=>{
 const gate=premiumExperienceGate();
 assert.equal(gate.required,true);assert.equal(gate.verified,false);assert.equal(gate.releaseAuthorized,false);
 assert.equal(gate.status,'independent-review-required');
 assert.equal(gate.criteria.length,6);
 assert.equal(Object.isFrozen(PREMIUM_EXPERIENCE_CRITERIA),true);
});
test('caller cannot remove a required criterion from subsequent evaluations',()=>{
 const gate=premiumExperienceGate();gate.criteria.length=0;gate.verified=true;
 const next=premiumExperienceGate();assert.equal(next.criteria.length,6);assert.equal(next.verified,false);
});
