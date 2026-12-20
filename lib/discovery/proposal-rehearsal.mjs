import {composeProposal} from './compose-proposal.mjs';

// Controlled evidence only. No route accepts user-supplied proof, prices, or destinations.
const website={
  division:'factory',offering:'websites',client:'Our team cannot tell who owns each inquiry after the first handoff.  Who picks up an inquiry after I hand it off?',
  context:'The team shares responsibility for answering inquiries.',problem:'Unassigned inquiries',
  impact:'A request can wait for an owner.',goal:'Show a responsible owner at handoff.',
  deliverable:'Routing guide',approach:'Rehearse a handoff in the shared queue.',
  measure:'Visible ownership',target:'Every test inquiry shows the responsible person.',verification:'Inspect the queue after each handoff.',
};
const scenarios={
  handoff:website,
  qr:{division:'bricks',offering:'qr',client:'When my contact details change I have to replace the cards I hand out.',
    context:'Printed cards circulate after details change.',problem:'Outdated contact information',
    impact:'People may use an obsolete contact method.',goal:'Keep the same printed code after editing details.',
    deliverable:'Editable contact card with reusable QR code',approach:'Point the code at a stable card address.',
    measure:'Destination and displayed contact',target:'The original code opens the updated details at the same address.',verification:'Scan before and after an authorized edit.'},
  portal:{division:'factory',offering:'portals',client:'We answer the same questions manually every week.',
    context:'Staff handle recurring inquiries.',problem:'Repeated manual replies',impact:'Staff must respond to each repeat request.',
    goal:'Let members find approved answers without contacting staff.',deliverable:'Member self-service page',
    approach:'Publish approved answers behind member access.',measure:'Successful unaided lookups',
    target:'Every test question can be answered without a staff reply.',verification:'Run the agreed question list as a test member.'},
  automation:{division:'factory',offering:'custom',client:'We key the same order into both systems.',
    context:'The team uses separate order systems.',problem:'Duplicate entry',impact:'Each order requires another entry.',
    goal:'Transfer an authorized order once.',deliverable:'Scoped order integration',approach:'Match the source order identifier before writing.',
    measure:'Destination records per order',target:'Replaying the same order leaves a single record.',verification:'Compare both authorized test runs and deny an unauthorized request.'},
  academy:{division:'academy',offering:'academy',client:'We want staff to use AI in routine work.',
    context:'Staff need practical training.',problem:'Applying AI to a routine task',impact:'The team needs a way to demonstrate competence.',
    goal:'Complete an approved task and verify the result.',deliverable:'Practical AI workshop',approach:'Practice with synthetic material.',
    measure:'Demonstrated skills',target:'Each learner completes the task and identifies an incorrect answer.',verification:'Score the practical exercise against the agreed rubric.'},
  amplifi:{division:'amplifi',offering:'amplifi',client:'We need every campaign reviewed before it goes out.',
    context:'Campaign drafts require sign-off.',problem:'Unclear approval history',impact:'The team cannot confirm who approved a draft.',
    goal:'Keep each draft private until approval.',deliverable:'Campaign review workflow',approach:'Route a private draft to a named reviewer.',
    measure:'Approval records',target:'Each test draft has a recorded decision and remains unpublished.',verification:'Compare the review log with the draft state.'},
  rfp:website,
};
export function rehearsal(record){
  const scenario=record.scenario??'handoff';
  if(!Object.hasOwn(scenarios,scenario))throw Error('UNKNOWN_SCENARIO');
  const x=scenarios[scenario],formal=scenario==='rfp';
  const source={id:'notes',kind:'client_record',ref:'synthetic://proposal-pilot/'+scenario,verified:true,mayQuote:true,excerpt:x.client};
  const sources=[source];
  if(formal)sources.push({id:'format',requiredOrder:['investment','client','solution'],kind:'formal_requirement',verified:true,ref:'synthetic://rfp/order',excerpt:'Investment first, then client situation and response.'});
  const result=composeProposal({
    id:record.id,revision:record.revision,authorId:record.authorId,division:x.division,authoring:scenario==='portal'?'human':'factory',offering:x.offering,mode:'final',
    discovery:{client:'Example Organization (synthetic)',context:x.context,consequences:x.impact,sources,
      constraints:['Keep the current tools.'],unknowns:[],
      needs:[{id:'need',claimId:'reported',sourceId:'notes',priority:'High',problem:x.problem,desiredOutcome:x.goal,
        baseline:{state:'unknown',metric:x.measure,measurementPlan:'Record the initial result before the trial.'}}]},
    claims:[{id:'reported',kind:'quote',text:x.client,sourceId:'notes'}],
    solution:[{id:'response',needIds:['need'],evidenceId:'notes',deliverable:x.deliverable,approach:x.approach,
      acceptance:{measure:x.measure,target:x.target,verification:x.verification}}],
    commercial:{price:'$500 fixed synthetic amount',scope:x.deliverable,exclusions:'No subscriptions',
      obligations:'EA supplies the test fixture',timing:'At test kickoff',nextAction:'Review the rehearsal only',termsRef:'Synthetic terms appendix'},
    ...(formal?{formalException:{kind:'rfp',reason:sources[1].excerpt,sourceId:'format',order:['investment','client','solution']}}:{}),
  });
  if(result.errors.length)throw Error(result.errors.join(', '));
  return result;
}
