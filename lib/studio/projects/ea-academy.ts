import { buildStudioPlan, type StudioBrief } from '../production';

// Editorial proposal only. Never publish or expand to the full prospectus without founder approval.
export const academyBrief: StudioBrief = {
  title: 'EA Academy | 2027 Professional Education & Training Prospectus',
  projectType: 'presentation', // Current Studio taxonomy: use the existing editorial planning adapter only.
  industry: 'Professional education, corporate training and workforce development',
  audience: 'Continuing education directors, workforce development leaders, Small Business Center directors, HR and learning leaders, chamber and association program managers',
  requestedDirection: 'luxury-editorial',
  keywords: ['institutional buyers', 'professional education', 'workforce development', 'executive editorial', 'corporate training'],
  facts: [
    'EA Academy is a proposed professional education offering under Efficiency Architects.',
    'Initial offerings span AI and automation, leadership, business and entrepreneurship, financial education.',
    'Lead instructor Robert Brickey is a Duke University graduate with more than two decades of coaching and instructional experience, a financial advisory background and applied AI studies beginning in 2025.',
    'Proposed delivery: live virtual, in-person and hybrid; duration and customization agreed per engagement.',
    'Programs are proposed offerings; complete curricula and availability must be confirmed before accepting bookings.',
    'Contact: brickmail1@gmail.com; 919-896-2389; efficiencyarchitects.online.'
  ],
  assets: [
    {id:'ea-existing-mark',kind:'logo',url:'/ea-logo.png',label:'Existing EA brand asset referenced by current admin portal; confirm suitability in visual proof.',approved:false},
    {id:'authentic-robert-photo',kind:'photo',label:'Authentic instructor portrait, selected from approved professional photographs; no invented likeness.',approved:false},
    {id:'learning-visuals',kind:'photo',label:'Licensed or approved authentic training imagery; no suggestion that stock subjects are actual EA customers.',approved:false}
  ],
  outputs: ['Approval proof: page 1 cover, pages 2 and 3 as facing spread', 'After approval: eight-page US Letter portrait PDF, phone-readable and print-ready, target under 4.4 MB'],
  referenceSignals: [
    'Founder selected an executive-education brochure reference: large editorial headings, asymmetrical column structure, generous margins, full-bleed human photography and a colored editorial panel.',
    'Derive composition principles, not another institution’s identity or artwork.',
    'Use EA navy, ivory, restrained accent; no imitation school marks, ornamental gold curves, oversized portrait or generic AI imagery.',
    'Program buyer is the focal point. Professional instructor biography is secondary.',
    'Use four program-family pages with consistent hierarchy, readable type, compact outcomes and explicit indicative duration.',
    'Approval proof must look like the real document, not a perspective mockup.'
  ],
  nonNegotiables: [
    'Artifact is an institutional sales prospectus, not a resume, slide deck, textbook or speaker brochure.',
    'No generated or substituted likeness of Robert Brickey.',
    'No accreditation, guaranteed ROI, booked customers, ready-made curricula or unverified qualifications claimed.',
    'No public pricing in this edition; provide a custom quote on request.',
    'Financial instruction is general education, not individualized financial or investment advice; appropriate compliance review before delivery.',
    'Freeze approved composition, palette, typography, photo selection and page templates before full production.',
    'Do not mark assets approved or design approved until confirmed. No production deployment in this design stage.'
  ],
};

export const academyPages = [
  {page:1, eyebrow:'EFFICIENCY ARCHITECTS | EA ACADEMY', title:'Education that transforms.', copy:'2027 Professional Education & Training Prospectus. Practical learning for a more capable workforce.', design:'Minimal, strong editorial title. Authentic learning or collaboration imagery. Four discipline names in restrained typography. EA brand secondary.'},
  {page:2, eyebrow:'WHY PARTNER WITH EA ACADEMY?', title:'Turn knowledge into capability.', copy:'Organizations need more than information. They need people who can apply what they learn. EA Academy proposes practical, engaging learning experiences designed around workplace challenges, with clear objectives, guided practice and useful takeaways. We work with education providers and employers to align instruction with participant experience, organizational priorities and available training time.', design:'Bold left-column title, clean content column and four compact benefits: Practical application; Flexible delivery; Relevant instruction; Customized learning. No oversized portrait.'},
  {page:3, eyebrow:'ARTIFICIAL INTELLIGENCE & AUTOMATION', title:'Put intelligence to work.', copy:'Help your people move from curiosity about AI to responsible, practical application. Beginner-friendly instruction emphasizes useful business tasks, human review, data protection and repeatable workflows.', design:'Feature Putting AI to Work; four compact course listings, one meaningful image. Include indicative duration and audience.'},
  {page:4, eyebrow:'LEADERSHIP & ORGANIZATIONAL PERFORMANCE', title:'Develop people. Elevate performance.', copy:'Translate coaching and leadership principles into practical habits for managers, teams and emerging leaders.', design:'Feature Building a Championship Team. Authentic team collaboration imagery; outcomes aligned to workplace performance.'},
  {page:5, eyebrow:'BUSINESS & ENTREPRENEURSHIP', title:'Make better work possible.', copy:'Equip business owners and teams with practical methods to clarify goals, improve processes and turn ideas into execution.', design:'Feature Work Smarter, Not Harder and From Idea to Enterprise; course listings, clear business outcomes.'},
  {page:6, eyebrow:'FINANCIAL EDUCATION', title:'Build financial understanding.', copy:'Accessible financial education helps participants understand core concepts, evaluate tradeoffs and approach financial decisions more thoughtfully. General education only; not individualized financial advice.', design:'Feature Escaping the Financial Matrix; no return promises, product promotion or advisor solicitation.'},
  {page:7, eyebrow:'INSTITUTIONAL PARTNERSHIPS', title:'Your audience. Your objectives.', copy:'Choose a proposed program or discuss a customized training engagement. Available formats are live virtual, in-person and hybrid, subject to scheduling. We agree on learning objectives, audience, scope, duration, materials and evaluation before delivery. Request a course outline and quote for your institution.', design:'Simple engagement pathway: Discuss needs; Agree scope; Deliver learning; Gather feedback. Concise format guide.'},
  {page:8, eyebrow:'MEET YOUR LEAD INSTRUCTOR', title:'Experience that connects disciplines.', copy:'Robert Brickey, founder of Efficiency Architects, brings experience in collegiate and professional basketball coaching, financial education, entrepreneurship and applied AI. A Duke University graduate, he emphasizes research, preparation, explanation, demonstration, practice, application, evaluation and refinement. Request his full professional instructor portfolio. Discuss your next training program: brickmail1@gmail.com | 919-896-2389 | efficiencyarchitects.online.', design:'Small authentic portrait, restrained biography, one clear call to action and contact information.'}
] as const;

export const academyPrograms = [
  {page:3,title:'Putting AI to Work',audience:'Business owners, managers, employees',duration:'2 hours or half-day',outcome:'Identify useful AI tasks, practice prompting and evaluate outputs responsibly.'},
  {page:3,title:'Building Your AI Workforce',audience:'Business owners and managers',duration:'90 minutes or half-day',outcome:'Distinguish AI assistants, agents and automation; map a supervised workflow.'},
  {page:3,title:'Responsible AI in the Workplace',audience:'Employees and team leaders',duration:'90 minutes',outcome:'Recognize privacy, accuracy and oversight considerations.'},
  {page:3,title:'AI for Business Process Improvement',audience:'Operations teams and managers',duration:'Half-day',outcome:'Identify repetitive tasks and estimate potential benefits.'},
  {page:3,title:'AI for Leaders and Managers',audience:'Managers and executives',duration:'2 hours',outcome:'Prioritize adoption opportunities and define evaluation criteria.'},
  {page:4,title:'Building a Championship Team',audience:'Managers and team leaders',duration:'Half-day',outcome:'Apply coaching principles to team goals, roles and accountability.'},
  {page:4,title:'Coaching for Employee Performance',audience:'Managers and supervisors',duration:'2 hours',outcome:'Practice feedback and performance development conversations.'},
  {page:4,title:'Essential Skills for New Managers',audience:'Emerging and first-time managers',duration:'Half-day',outcome:'Practice delegation, goal setting and communication.'},
  {page:4,title:'Communication & Conflict Resolution',audience:'Employees and managers',duration:'2 hours',outcome:'Use listening and constructive resolution techniques.'},
  {page:4,title:'Practical Facilitation Skills',audience:'Team leaders and trainers',duration:'Half-day',outcome:'Structure inclusive, purpose-driven learning and meetings.'},
  {page:5,title:'Work Smarter, Not Harder',audience:'Operations teams and small business owners',duration:'Half-day',outcome:'Map workflows, identify redundancy and propose improvements.'},
  {page:5,title:'From Idea to Enterprise',audience:'Aspiring and current entrepreneurs',duration:'Half-day',outcome:'Clarify customer needs, value proposition and next actions.'},
  {page:5,title:'Business Analysis Fundamentals',audience:'Business owners and team leaders',duration:'2 hours',outcome:'Translate business needs into clear requirements.'},
  {page:5,title:'Managing Projects for Results',audience:'Managers and project leads',duration:'Half-day',outcome:'Define scope, milestones and ownership.'},
  {page:5,title:'Performance Metrics & Accountability',audience:'Managers and operations teams',duration:'2 hours',outcome:'Choose meaningful measures and review progress.'},
  {page:6,title:'Escaping the Financial Matrix',audience:'Adults and employee groups',duration:'Half-day',outcome:'Explore financial habits, priorities and decision-making frameworks.'},
  {page:6,title:'Personal Financial Planning Essentials',audience:'Adult learners',duration:'2 hours',outcome:'Understand goal setting, budgeting and saving concepts.'},
  {page:6,title:'Understanding Investment Fundamentals',audience:'Adult learners',duration:'2 hours',outcome:'Understand risk, diversification and investment basics.'},
  {page:6,title:'Retirement Planning Fundamentals',audience:'Working adults',duration:'2 hours',outcome:'Explore retirement goals, time horizons and planning concepts.'},
  {page:6,title:'Financial Decision-Making for Managers',audience:'Managers and business owners',duration:'2 hours',outcome:'Interpret basic financial tradeoffs and resource allocation.'}
] as const;

export const academyPlan = () => buildStudioPlan(academyBrief);
export const academyApproval = {status:'DRAFT_AWAITING_CONTENT_AND_DESIGN_APPROVAL',approved:false,productionAllowed:false,proofPages:[1,2,3],fullPageCount:8} as const;
