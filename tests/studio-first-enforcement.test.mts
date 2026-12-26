import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluatePremiumGate,type StudioBrief,type RenderEvidence} from '../lib/studio/production';

const brief:StudioBrief={title:'Brunson Invitational (private regression fixture)',projectType:'event-creative',audience:'Golf supporters',facts:['Synthetic test only'],referenceSignals:['Editorial layout'],outputs:['poster'],assets:[{id:'logo',kind:'logo',approved:true,label:'Fixture logo'},{id:'qr',kind:'qr',approved:true,label:'Fixture QR'}]};
const evidence:RenderEvidence={approvedAssetIds:['logo','qr'],hasPrimaryImage:true,hasHeritageImage:true,hasRequiredQr:true,overflowCount:0,collisionCount:0,brokenImageCount:0,contrastFailures:0,mobileReviewed:true,desktopReviewed:true,printReviewed:true,purposeClear:true,creativeScore:9,brandScore:9,artifactClassCorrect:true,threeSecondComprehension:true,referenceMatchScore:9,subjectRequirementsMet:true,originalityVerified:true,compositionVerified:true,assetRightsVerified:true,deliveryTarget:'draft'};

test('complete claims can only become review-ready, never approved',()=>{
 const result=evaluatePremiumGate(brief,evidence);
 assert.equal(result.pass,true);assert.equal(result.status,'REVIEW_READY');assert.equal(result.approvalAuthorized,false);
});
for(const key of Object.keys(evidence).filter(k=>!['hasPrimaryImage','hasHeritageImage'].includes(k))){
 test('missing '+key+' fails closed',()=>{const input={...evidence};delete (input as unknown as Record<string,unknown>)[key];assert.equal(evaluatePremiumGate(brief,input).pass,false);});
}
for(const key of ['creativeScore','brandScore','referenceMatchScore'] as const){
 for(const value of [8.9,NaN,Infinity,10.1,'9',null]){
  test(key+' rejects '+String(value),()=>assert.equal(evaluatePremiumGate(brief,{...evidence,[key]:value} as RenderEvidence).pass,false));
 }
}
test('generic artwork is blocked',()=>assert.equal(evaluatePremiumGate(brief,{...evidence,originalityVerified:false}).pass,false));
test('missing approved assets block',()=>assert.equal(evaluatePremiumGate(brief,{...evidence,approvedAssetIds:['logo']}).pass,false));
test('blocked or malformed brief cannot pass',()=>{assert.equal(evaluatePremiumGate({...brief,assets:[]},evidence).pass,false);assert.equal(evaluatePremiumGate({...brief,projectType:'invalid'} as unknown as StudioBrief,evidence).pass,false);});
test('live delivery requires explicit verification and still cannot approve',()=>{assert.equal(evaluatePremiumGate(brief,{...evidence,deliveryTarget:'live'}).pass,false);const result=evaluatePremiumGate(brief,{...evidence,deliveryTarget:'live',liveVerified:true});assert.equal(result.pass,true);assert.equal(result.approvalAuthorized,false);});
test('negative counts and truthy strings cannot pass',()=>{assert.equal(evaluatePremiumGate(brief,{...evidence,collisionCount:-1}).pass,false);assert.equal(evaluatePremiumGate(brief,{...evidence,mobileReviewed:'yes'} as unknown as RenderEvidence).pass,false);});
