import { inquiryOfferingAllowed } from './inquiry-scope';
export type InquiryOffering='qr'|'websites';
export const customerGoals=[
 {id:'start',title:'Start my business',description:'Give your idea a place in the world.',image:'business-launch-kit',offerings:['business-launch-kit','brand-identity'],startingPoint:'websites'},
 {id:'attract',title:'Attract more customers',description:'Help people discover, remember and choose you.',image:'qr',offerings:['websites','qr','digital-card','customer-acquisition','marketing-design'],startingPoint:'websites'},
 {id:'simplify',title:'Simplify my work',description:'Make more room for the things that matter.',image:'automation',offerings:['automation','portals'],startingPoint:null},
 {id:'career',title:'Advance my career',description:'Put your best work and experience forward.',image:'career-kit',offerings:['career-kit','headshots','portfolio','media-kit','presentations'],startingPoint:null},
 {id:'celebrate',title:'Celebrate and create',description:'Make meaningful moments yours.',image:'celebration-kit',offerings:['invitations','celebration-kit','memory-book','vision-board','greeting-cards','digital-art','planners','resources'],startingPoint:null}
] as const;
export type GoalId=typeof customerGoals[number]['id'];
export const solutionStories={
 websites:{title:'A website worth showing off.',problem:'People want to learn about your business, but finding the right information or contacting you takes too much effort.',outcome:'Give your business a professional online home that looks like you, explains what you offer and gives interested customers a clear way to get in touch.',why:'A website that reflects your brand gives people a clear place to discover your business, explore your services and contact you.',next:'Discuss your website goals',image:'websites',scope:'Website inquiry. We confirm content, features, hosting, price and timing before any commitment.'},
 qr:{title:'Make your next connection count.',problem:'You meet someone who could become a customer. Later, they cannot remember your name, find your menu or get back to your business.',outcome:'Put your logo on a QR code and give customers a simple way to reach your menu, website, profile or event details.',why:'A QR code can connect a physical moment to a chosen online destination.',next:'Discuss your QR solution',image:'qr',scope:'QR inquiry. We confirm your destination, branding, availability and delivery before any commitment.'}
} as const;
export const sampleDestination='https://efficiencyarchitects.online/';
export function goalFor(value:unknown){return typeof value==='string'?customerGoals.find(g=>g.id===value):undefined;}
export function recommendGoal(value:unknown):{goal:GoalId|null;offering:InquiryOffering|null}{
 const g=goalFor(value);
 return {goal:g?.id??null,offering:inquiryOfferingAllowed(g?.startingPoint)?g.startingPoint:null};
}
// No model calls, tracking, remote search or submission of free text. Ambiguous
// and unsupported needs lead to discovery rather than an invented recommendation.
export function recommendSituation(value:unknown):{goal:GoalId|null;offering:InquiryOffering|null}{
 if(typeof value!=='string'||value.length>180)return {goal:null,offering:null};
 const q=value.normalize('NFKC').replace(/[’‘]/g,"'").toLowerCase().trim();
 if(!q||/\b(not|don't|do not|no need|without|isn't|can't decide|never|instead of)\b/.test(q))return {goal:null,offering:null};
 const qr=/\b(qr(?:\s+code)?s?|scan(?:ning)?|menu code|networking|lose connections|lose touch|stay connected)\b/.test(q);
 const card=/\b(digital (?:business )?card|business card|vcard|contact card)\b/.test(q);
 const web=/\b(website|web site|web design|online presence|find my business|find me online)\b/.test(q);
 const start=/\b(start(?:ing)? (?:a|my|new) business|new business|business idea|launch(?:ing)? (?:a|my) business)\b/.test(q);
 const attract=/\b(more customers|attract customers|more inquiries|get noticed|grow my business)\b/.test(q);
 const simplify=/\b(automat\w*|repetitive|manual(?:ly)?|save time|simplify|too much work|portal)\b/.test(q);
 const career=/\b(career|job|resume|résumé|headshot|portfolio|employment|interview)\b/.test(q);
 const celebrate=/\b(celebrat\w*|wedding|birthday|invitation|memories|memory book|milestone|planner)\b/.test(q);
 if(card&&!qr)return {goal:'attract',offering:null};
 if([qr,web,simplify,career,celebrate].filter(Boolean).length>1)return {goal:null,offering:null};
 if(qr)return {goal:'attract',offering:'qr'};
 if(web)return {goal:start?'start':'attract',offering:'websites'};
 const goals=[start?'start':null,attract?'attract':null,simplify?'simplify':null,career?'career':null,celebrate?'celebrate':null].filter(Boolean);
 return goals.length===1?recommendGoal(goals[0]):{goal:null,offering:null};
}
export function inquiryContext(goal:unknown,offering:unknown){
 const g=goalFor(goal),o=inquiryOfferingAllowed(offering)?offering:undefined;
 // A catalog item may complement a goal, but do not attach incompatible context.
 const compatible=!!g&&(!o||(g.id==='attract'||g.id==='start'&&o==='websites'));
 const context=compatible?g:undefined;
 return {goal:context?.id,offering:o,message:context?'My goal: '+context.title+'.'+(o?' I would like to discuss '+(o==='qr'?'QR solutions':'a website')+'.':' I would like guidance on the right next step.'):''};
}
export function inquiryHref(goal:unknown,offering:unknown){
 const c=inquiryContext(goal,offering),params=new URLSearchParams();
 if(c.offering)params.set('offering',c.offering);
 if(c.goal)params.set('goal',c.goal);
 return '/contact'+(params.size?'?'+params.toString():'');
}
