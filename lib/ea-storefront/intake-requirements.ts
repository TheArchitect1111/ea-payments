// Preview intake requirements. Preserve the existing renderer's positional inputs;
// these additional requirements are captured separately and must not be discarded.
export const requirements = {
 'business-launch-kit': { questions:['Business name and description','Ideal customer and brand personality','Preferred colors, fonts, style and references','Public contact details and launch channels','Deliverable formats and brand usage'], assets:['logo','brand reference','photo'], minImages:0 },
 'brand-identity': {questions:['Business name and exact wording','Audience and competitors','Colors, typography and visual direction','Logo usage, formats and examples to avoid'],assets:['logo','brand reference'],minImages:0},
 'marketing-design': {questions:['Campaign goal and target audience','Offer, dates and approved copy','Channels, dimensions and quantity','Call to action and destination'],assets:['logo','brand reference','photo'],minImages:0},
 'presentations': {questions:['Title, topic and audience','Source material, key facts and narrative','Slide count, format and style','Approved branding and output format'],assets:['source document','logo','photo'],minImages:0},
 'career-kit': {questions:['Name and authorized contact details','Work history with dates, education and achievements','Target role and job description','Skills, credentials and preferences'],assets:['resume','job description','source document'],minImages:0},
 'headshots': {questions:['Intended use and required dimensions','Preferred wardrobe, backdrop and lighting','Identity-preserving adjustments and restrictions'],assets:['portrait'],minImages:1},
 'portfolio': {questions:['Name, biography and audience','Work samples with titles, dates and outcomes','Achievements, testimonials and contact links','Desired layout and format'],assets:['work sample','photo','source document'],minImages:0},
 'media-kit': {questions:['Name and biography','Verified achievements and metrics with sources','Booking contact and approved links','Audience, style and intended media format'],assets:['portrait','logo','source document'],minImages:1},
 'websites': {questions:['Business name, purpose and target audience','Services and approved content for each page','Required pages, navigation and calls to action','Domain and publishing preferences','Forms, integrations and accessibility needs'],assets:['logo','photo','source document','brand reference'],minImages:0},
 'automation': {questions:['Process steps and current pain points','Systems, triggers and data inputs','Decision rules, exceptions and human approvals','Expected outputs and failure handling','Authorized integration scope; never supply passwords'],assets:['process document','sample data'],minImages:0},
 'portals': {questions:['Organization and user roles','Permissions and role-specific tasks','Required modules, data and workflows','Security, privacy and access requirements','Branding and handover requirements'],assets:['logo','process document','sample data'],minImages:0},
 'customer-acquisition': {questions:['Target audience and geographic scope','Offer, objective and approved claims','Channels, budget and campaign dates','Landing link, lead handling and success metrics'],assets:['logo','photo','brand reference'],minImages:0},
 'qr': {questions:['Destination URL'],assets:['logo'],minImages:0},
 'digital-card': {questions:['Display name, role and company','Contact details and approved public fields','Website and social links','Style and sharing preferences'],assets:['portrait','logo'],minImages:0},
 'invitations': {questions:['Occasion, host and names','Date, time, location and RSVP details','Exact approved invitation wording','Theme, dimensions and output format'],assets:['logo','photo','brand reference'],minImages:0},
 'celebration-kit': {questions:['Occasion, host and names','Date, venue, menu and welcome wording','Invitation, thank-you and sign wording','Theme, dimensions and output format'],assets:['logo','photo','brand reference'],minImages:0},
 'memory-book': {questions:['Title, subject and occasion','Stories, dates and captions matched to photographs','Photo order, page count and audience','Tone, dedication and output format'],assets:['photo','source document'],minImages:2},
 'vision-board': {questions:['Goals and priorities','Time horizon and motivational wording','Visual themes and preferred layout','Intended dimensions and output format'],assets:['photo','brand reference'],minImages:0},
 'greeting-cards': {questions:['Recipient and occasion','Exact message, signature and tone','Theme, dimensions and output format'],assets:['photo','brand reference'],minImages:0},
 'digital-art': {questions:['Subject and art direction','Style, palette and details to avoid','Intended use, dimensions and file format'],assets:['photo','brand reference'],minImages:0},
 'planners': {questions:['Ready-made or personalized planner','Goals, schedule and preferred sections','Date range, layout and output format'],assets:['brand reference'],minImages:0},
 'resources': {questions:['Selected resource and intended use'],assets:[],minImages:0}
} as const;
export type IntakeSlug = keyof typeof requirements;
export type IntakeAsset = {slot:number;name:string;mime:string;size:number;sha256:string;category:string};
export function intakeRequirements(slug:string) {
 return Object.prototype.hasOwnProperty.call(requirements,slug) ? requirements[slug as IntakeSlug] : null;
}
export function missingIntake(slug:string, answers:string[], assets:Pick<IntakeAsset,'mime'|'category'>[], permission:boolean) {
 const spec=intakeRequirements(slug); if(!spec) return ['Select a valid offering.'];
 const missing:string[]=spec.questions.flatMap((q,i)=> typeof answers[i]!=='string'||answers[i].trim().length<3 ? [q] : []);
 const category=(spec.assets as readonly string[]).includes('portrait') ? 'portrait' : 'photo';
 const images=assets.filter(a=>a.category===category && (a.mime==='image/jpeg'||a.mime==='image/png')).length;
 if(images<spec.minImages) missing.push(`Add ${spec.minImages} authorized photograph(s).`);
 if(assets.length&&!permission) missing.push('Confirm permission to use the attached materials.');
 return missing;
}
