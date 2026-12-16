// Strict synthetic template binding; only reviewed, pinned template fields.
// Customer text is data, never SVG markup or executable code. Does not approve a product.
export function bindTemplate(original,spec){
 if(original?.id!==spec.id||!Array.isArray(original.pages)||!original.pages.length)throw Error('Template identity mismatch');
 const result=structuredClone(original), seen=new Set();
 result.id='ea-pilot-'+spec.offering;
 result.name='EA synthetic '+spec.offering;
 for(const e of result.pages.flatMap(p=>p.elements)){
  if(e.type==='text'){
   const before=e.text;
   if(!Object.hasOwn(spec.fields,before))throw Error('Unmapped sample text: '+before);
   const after=spec.fields[before];
   if(typeof after!=='string'||!after.trim()||after.length>240||/[<>]/.test(after))throw Error('Invalid bound text');
   seen.add(before);
   e.text=after;
   e.h=Math.ceil(e.fontSize*e.lineHeight*e.text.split('\n').length);
  }
  if(e.type==='image'&&!/^lib:(tex|art|photos)\/[a-zA-Z0-9_.-]+$/.test(e.assetId))throw Error('Unapproved asset reference');
 }
 if(seen.size!==Object.keys(spec.fields).length)throw Error('Unused input binding');
 return result;
}
export const templateSpecs=[
 {offering:'invitations',vibe:'quiet-luxury',id:'lux-private-viewing-invite',fields:{
 'You are invited':'You are invited','Elise\nMarchetti':'Cedar\nStudio','Opening of the new atelier':'Grand opening of our pottery studio','Thursday the twelfth of March\nSeven in the evening':'May 10, 2027\nTwo in the afternoon','14 Rue des Arches, Paris':'Cedar Studio, Charlotte','Reply by the first of March':'Reply by May 3'}},
 {offering:'marketing-design',vibe:'earthy-organic',id:'earthy-giant-letters',fields:{
 'CL':'CL','AY':'AY','Open studio':'Cedar Studio','Saturday 9 November, 11 to 17\nMeet the potters, try the wheel,\nbuy seconds at half price.':'May 10, 2 to 5 PM\nMeet the potters, try the wheel,\nmake your first cup.'}},
 {offering:'celebration-invitation',vibe:'folk-pattern',id:'folk-bird-invitation',fields:{
 'Anna\n& Jonas':'Maya\n& Jordan','are getting married':'are getting married','Saturday 8 August 2026':'Saturday 8 May 2027','Kyrkbacken, then the barn':'Cedar Garden, Charlotte','The day':'The day','14:00':'14:00','Ceremony in the church':'Garden ceremony','15:30':'15:30','Coffee and cake in the garden':'Coffee and cake in the garden','18:00':'18:00','Dinner in the barn':'Dinner under the lights','21:00':'21:00','Dancing, a fiddler and a band':'Dancing and live music','Please reply by 1 June to\nanna.jonas@example.com or 070 123 45 67':'Please reply by 1 April to\ncelebration@example.invalid'}},
 {offering:'celebration-menu',vibe:'fine-stationery',id:'stationery-arch-menu',fields:{
 'Menu':'Menu','Elin and Oskar   14 June 2026':'Maya and Jordan   8 May 2027','To begin':'To begin','Chilled pea soup':'Spring garden salad','mint, creme fraiche, sourdough crisp':'herbs, lemon, toasted seeds','Fish':'Fish','Hake with brown butter':'Roasted salmon','new potatoes, dill, pickled green strawberries':'new potatoes, dill, lemon butter','Main':'Main','Slow roast lamb':'Herb roast chicken','charred leeks, anchovy, rosemary jus':'spring vegetables, rosemary jus','Cheese':'Cheese','Vasterbotten, well aged':'Local cheese selection','cloudberry jam, rye crackers':'fruit preserves, crisp crackers','To finish':'To finish','Burnt honey cake':'Vanilla celebration cake','whipped cream, wild blueberries':'whipped cream, fresh berries','Please tell us about allergies before the day.':'Please tell us about allergies before the day.'}},
 {offering:'greeting-cards',vibe:'folk-pattern',id:'folk-holiday-postcard',fields:{
 'Season’s greetings':'Thank you','Dear all,':'Dear friends,','A card from a cold and bright corner of the world. We hope the year ends softly for you and the next one starts slowly. Come by when you can, there is always coffee on.':'Thank you for celebrating with us. Your kindness made our day special. We look forward to sharing more memories together.','Love, the three of us':'With love, Maya and Jordan'}},
 {offering:'business-card-design',vibe:'swiss-grid',id:'swiss-name-card',fields:{
 'Elin Strand':'Cedar Studio','Graphic design':'Ceramics and workshops','Fabriksgatan 12\n413 03 Göteborg':'Charlotte\nNorth Carolina','elin@strand.example\n+46 70 123 45 67':'cedar@example.invalid\n+1 202 555 0120','ES':'CS','strand.example':'cedar.example.invalid'}}
];
