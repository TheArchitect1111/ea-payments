// Synthetic professional briefs. Templates retain upstream layout; every text slot must be bound.
import {bindStorefrontText} from '../../lib/ea-storefront/template-brief.ts';
import {resolveOfferingWorkflow} from '../../lib/ea-storefront/workflow.ts';
const inputs=(slug,values)=>resolveOfferingWorkflow(slug).requiredInputs.map((label,i)=>({label,value:values[i]}));
export const presentationInput=inputs('presentations',['Cedar Studio','Pottery for beginners\nSaturday workshops for first-time makers\nPinch pot: Learn to shape clay by hand\nCoil and slab: Build a cup and small planter\nGlaze day: Finish your own piece\nClay and firing included\n$120\nThree Saturdays, all materials included\nRegister at cedar.example.invalid','Warm editorial']);
const [presenter,program]=bindStorefrontText('presentations',presentationInput);
const [title,subtitle,pinch,coil,glaze,included,price,details,cta]=program.split('\n');
if(program.split('\n').length!==9)throw Error('Incomplete presentation fixture');
const pair=s=>s.split(': ');
const [pTitle,pBody]=pair(pinch),[cTitle,cBody]=pair(coil),[gTitle,gBody]=pair(glaze);
export const professionalSpecs=[
 {offering:'presentations',vibe:'earthy-organic',id:'earthy-pottery-slides',fields:{
 'Pottery\nfor\nbeginners':title.replace(' for ','\nfor\n'),'Six Tuesday evenings in the studio on Verkstadsgatan. No experience needed, bring an apron.':subtitle,'Autumn term  •  8 places':presenter,
 'What you will make':'What you will make','1':'1','A pinch pot':pTitle,'Week one. Learn how the clay moves and what a thumb can do.':pBody,
 '2':'2','Coil and slab':cTitle,'Weeks two to four. A tall jug, a plate and a small planter.':cBody,
 '3':'3','Glaze day':gTitle,'Weeks five and six. Colours, wax resist and a first firing.':gBody,'All firings and clay are included.':included,
 'Join us':'Join us','1 800 kr':price,'for six evenings, clay and firing.\nStudents 1 400 kr.':details,'Sign up at\nstudio.example/course\nor ask at the counter.':cta.replace(' at ',' at\n')
 }},
 {offering:'portfolio',vibe:'swiss-grid',id:'swiss-portfolio-deck',fields:{
 'Halm\nStudio':'Cedar\nStudio','Portfolio\n2021 to 2026':'Portfolio\n2027 sample','Identity, editorial\nand wayfinding':'Ceramics, classes\nand studio work','Gothenburg and anywhere with wifi':'Charlotte, North Carolina',
 '01':'01','Nordlys\nBakery':'Open\nStudio','Client':'Project','Nordlys Bageri':'Cedar Studio','Year':'Year','2025':'2027','Scope':'Scope','Identity, packaging':'Workshop design','Result':'Outcome','+34 % web orders':'Sample project','02 / 05':'02 / 05',
 '02':'02','Signs for a\nharbour hospital':'A place to\nmake things','Wayfinding that works at walking pace and in a hurry.':'A welcoming space for new makers.','03 / 05':'03 / 05',
 'What we do':'What we do','Identity':'Stoneware','Editorial':'Workshops','Wayfinding':'Glazing','03':'03','Packaging':'Studio events','04':'04','Websites':'Commissions','05':'05','04 / 05':'04 / 05',
 'Say hello':'Say hello','hej@halm.example':'cedar@example.invalid','Magasinsgatan 21\n411 18 Göteborg':'Charlotte\nNorth Carolina','halm.example\n@halmstudio':'cedar.example.invalid\n@cedarstudio'
 }},
 {offering:'media-kit-cover',vibe:'magazine-cover',id:'magazine-hand-lettered',fields:{
 'Atelier*':'Cedar*','THE INTERNATIONAL DESIGN MAGAZINE':'STUDIO PROFILE AND MEDIA KIT','MARCH 2026':'MAY 2027','HAND\nMADE':'HAND\nMADE','In praise of the thumbprint':'Meet Cedar Studio','Nine potters, one kiln, and a week of mistakes that stayed in.':'Independent ceramics, community workshops and the joy of making.'
 }},
 {offering:'professional-proposal',vibe:'corporate-clean',id:'corporate-proposal',fields:{
 'Proposal 2025 / 114':'Proposal 2027 / 001','Website\nand brand\nrefresh':'Website\nand brand\nrefresh','Prepared for Lindgren Logistics':'Prepared for Cedar Studio','Valid until 30 November 2025':'Valid until 30 June 2027','Studio Norr  /  hello@norr.example':'EA sample  /  example.invalid',
 '02  Scope and timeline':'02  Scope and timeline','Twelve weeks from kick off to launch':'Twelve weeks from kickoff to launch','Wk 1':'Wk 1','Wk 3':'Wk 3','Wk 5':'Wk 5','Wk 7':'Wk 7','Wk 9':'Wk 9','Wk 11':'Wk 11',
 'Discovery':'Discovery','4 800':'200','Brand direction':'Brand direction','9 200':'400','Design system':'Design system','12 500':'500','Build':'Build','21 000':'800','Launch':'Launch','3 500':'100','Total in EUR, excluding VAT':'Sample total USD, before tax','51 000':'2 000','Included':'Included','Two rounds of changes per phase, hosting for the first year and training for four people.':'Illustrative scope only. Not an EA price quote or agreement.','Sign here':'Review only'
 }}
];
