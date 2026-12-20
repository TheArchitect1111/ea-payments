import catalog from '../../config/ea-storefront-catalog.json' with { type:'json' };
import {policy,reviewProposal} from '../client-first-policy/gate.mjs';
import {proposalBrief} from './proposal-brief.mjs';

const offerings = new Set(catalog.products.map(p => p.slug));
const labels = {client:'Your priorities',solution:'What we propose',investment:'Investment and next steps'};
const terms = {price:'Price',scope:'Scope',exclusions:'Exclusions',obligations:'Responsibilities',timing:'Timing',nextAction:'Next step',termsRef:'Terms'};
const present = x => typeof x === 'string' && !!x.trim();
const forbidden = /[“”"]|\b(?:roi|payback|savings|guaranteed|return on investment|testimonial)\b/iu;

// Server-only. Source verification, quotation permission and commercial terms
// must come from authorized records. This function cannot approve or dispatch.
export function composeProposal(input) {
  const {discovery:d,solution,commercial,formalException:exception}=input;
  const sections=Object.keys(labels);
  const order=exception?.order ?? sections;
  if (!Array.isArray(order) || order.length!==3 || !sections.every(s=>order.includes(s)))
    throw Error('REQUIRED_SECTION_MISSING');
  if (!offerings.has(input.offering) && !['custom','academy','amplifi'].includes(input.offering))
    throw Error('UNKNOWN_PROPOSAL_OFFERING');
  const errors=new Set();
  const sourceRefs=[];
  if (input.authoring!=='factory' && input.authoring!=='human') errors.add('AUTHORING_PATH_REQUIRED');
  const claims=input.claims ?? [];
  if (exception && (!exception.order || !d.sources.some(s=>s.id===exception.sourceId && s.kind==='formal_requirement' && s.verified && present(s.excerpt)))) errors.add('REQUIRED_ORDER_UNVERIFIED');
  if (d.unknowns.some(u=>forbidden.test(u.description))) errors.add('UNSUPPORTED_DISCOVERY_COPY');
  const blocks=d.needs.map(n=>{
    const claim=claims.find(c=>c.id===n.claimId);
    const src=d.sources.find(s=>s.id===n.sourceId);
    if (!claim || !src || src.kind!=='client_record' || claim.sourceId!==src.id ||
        !['quote','paraphrase'].includes(claim.kind) || !src.verified)
      errors.add('CLIENT_EVIDENCE_REQUIRED');
    if (claim?.kind==='paraphrase' && (!claim.reviewed || forbidden.test(claim.text) || /\p{N}/u.test(claim.text)))
      errors.add('PARAPHRASE_REQUIRES_REVIEW');
    if (src) sourceRefs.push({need:n.id,ref:src.ref,excerpt:src.excerpt,permission:src.mayQuote===true});
    const opening=claim?.kind==='quote'?'“'+claim.text+'”':'Paraphrase: '+(claim?.text??'Clarification required');
    const baseline=n.baseline?.state==='measured'?n.baseline.value:'To establish: '+(n.baseline?.measurementPlan??'');
    const detail=[d.context,n.problem,d.consequences,n.priority,n.desiredOutcome,...d.constraints,baseline];
    if (detail.some(x=>forbidden.test(x))) errors.add('UNSUPPORTED_DISCOVERY_COPY');
    return {section:'client',needId:n.id,claimIds:claim?[claim.id]:[],text:[
      opening,d.context,'Challenge: '+n.problem,'Impact: '+d.consequences,
      'Priority: '+n.priority,'Desired result: '+n.desiredOutcome,'Baseline: '+baseline,
      'Constraints: '+d.constraints.join(' · '),...d.unknowns.map(u=>'Open question: '+u.description),
    ].join('\n')};
  });
  for (const item of solution) {
    const evidence=d.sources.find(s=>s.id===item.evidenceId);
    if (!evidence?.verified || !d.needs.some(n=>item.needIds?.includes(n.id)&&n.sourceId===evidence.id) || !present(item.evidenceId))
      errors.add('RESPONSE_EVIDENCE_MISSING');
    const a=item.acceptance??{};
    blocks.push({section:'solution',text:[
      item.deliverable,'Addresses: '+d.needs.filter(n=>item.needIds?.includes(n.id)).map(n=>n.problem).join(' · '),
      item.approach,'Measure: '+a.measure,'Target: '+a.target,'Verify: '+a.verification,
    ].join('\n')});
  }
  const fields=policy.requiredCommercialFields;
  if (fields.some(k=>!present(commercial[k])||/^(?:tbd|unknown|pending|to be confirmed|n\/a|[-?]+)$/i.test(commercial[k].trim())||forbidden.test(commercial[k])))
    errors.add('COMMERCIAL_CLARIFICATION_REQUIRED');
  blocks.push({section:'investment',text:fields.map(k=>terms[k]+': '+(commercial[k]??'To clarify')).join('\n')});
  const narrative=order.flatMap(section=>blocks.filter(b=>b.section===section));
  const proposal={...input,policyId:policy.id,narrative};
  if (exception && !d.sources.some(s=>s.id===exception.sourceId &&
    Array.isArray(s.requiredOrder) && s.requiredOrder.join('|')===order.join('|')))
    errors.add('ORDER_NOT_BOUND_TO_REQUIREMENT');
  // The canonical release gate still requires a separate authorized review and
  // exact artifact bytes. Only structural checks run during drafting.
  const preflight=reviewProposal({...proposal,mode:'preliminary'});
  for(const code of preflight.errors)errors.add(code);
  if (errors.size || input.mode!=='final') proposal.mode='preliminary';
  const body=narrative.map(b=>labels[b.section]+'\n'+b.text).join('\n\n');
  return {proposal,sourceRefs,errors:[...errors],body:(proposal.mode==='final'?'':'Preliminary draft · clarification required\n\n')+body,
    guidance:proposalBrief().outline,allocation:preflight.allocation,warnings:preflight.warnings.filter(w=>w==='CHECK_NARRATIVE_BALANCE')};
}
