import {createHash} from 'node:crypto';
const key=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,20);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
export const twinCityGolf=Object.freeze({title:'Twin City Kappas Provincial Golf Tournament',date:'Thursday, March 11, 2027',time:'8:00 AM',startsAt:'2027-03-11T08:00:00-05:00',venue:'Winston Lake Golf Course',address:'3535 Winston Lake Road, Winston-Salem, NC 27105',unitAmount:8500,currency:'usd',teamSize:2});
/** Read-only derivation from verified paid orders. No random pairing or mutable roster.
 * Course allocation must be explicitly supplied; no invented course capacity.
 * A two-player order is preserved. Singles pair in paid-order creation order.
 * Team changes after a packet is generated require regenerating from latest version.
 */
export function buildGolfRoster(state,scope,slots){
 fail(state?.config?.tenantId===scope.tenantId&&state.config.eventId===scope.eventId,'tenant/event mismatch');
 fail(Number.isSafeInteger(state.version)&&state.version>=0,'invalid roster version');
 fail(Array.isArray(slots)&&slots.length>0&&slots.length<=200&&slots.every(s=>Number.isInteger(s.hole)&&s.hole>=1&&s.hole<=18&&typeof s.label==='string'&&/^[A-Za-z0-9]{1,8}$/.test(s.label)),'approved starting slots required');
 fail(new Set(slots.map(s=>s.hole+':'+s.label)).size===slots.length,'duplicate starting slot');
 const paid=state.orders.filter(o=>o.status==='paid').sort((a,b)=>a.createdAt-b.createdAt||cmp(a.id,b.id));
 fail(paid.every(o=>o.paymentReference&&o.currency==='usd'&&o.amount===8500*o.attendees.length&&o.attendees.length>=1&&o.attendees.length<=2),'invalid golf paid order');
 fail(new Set(paid.map(o=>o.id)).size===paid.length,'duplicate order');
 const pairs=[],singles=[];
 const members=o=>o.attendees.map((a,i)=>({id:key([o.id,i]),name:a.name,orderId:o.id}));
 for(const o of paid){const m=members(o);if(m.length===2)pairs.push(m);else singles.push(m[0]);}
 while(singles.length>=2)pairs.push(singles.splice(0,2));
 const sortedSlots=[...slots].sort((a,b)=>a.hole-b.hole||cmp(a.label,b.label));
 const teams=pairs.map((m,i)=>({id:key(m.map(p=>p.id)),number:i+1,members:m,startingSlot:sortedSlots[i]??null}));
 const roster=teams.flatMap(t=>t.members.map(p=>({...p,team:t.number,hole:t.startingSlot?.hole??null,label:t.startingSlot?.label??null}))).concat(singles.map(p=>({...p,team:null,hole:null,label:null}))).sort((a,b)=>cmp(a.name.toLowerCase(),b.name.toLowerCase())||cmp(a.id,b.id));
 return {version:state.version,teams,roster,unpaired:singles,unassignedTeams:teams.filter(t=>!t.startingSlot).length,paidParticipants:roster.length,ready:singles.length===0&&teams.every(t=>t.startingSlot)&&roster.length>0};
}
const cell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function golfRosterCsv(report){
 const lines=[['Player','Team','Starting hole','Slot','Payment status'],...report.roster.map(r=>[r.name,r.team??'UNPAIRED',r.hole??'UNASSIGNED',r.label??'','Verified paid'])];
 return lines.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
export function golfPacketHtml(report,{synthetic=true}={}){
 const rows=report.teams.map(t=>'<tr><td>'+t.number+'</td><td>'+esc(t.members.map(m=>m.name).join(' / '))+'</td><td>'+esc(t.startingSlot?t.startingSlot.hole+' '+t.startingSlot.label:'UNASSIGNED')+'</td></tr>').join('');
 const roster=report.roster.map(r=>'<tr><td>☐</td><td>'+esc(r.name)+'</td><td>'+esc(r.team??'UNPAIRED')+'</td><td>'+esc(r.hole??'UNASSIGNED')+'</td></tr>').join('');
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tournament packet</title><style>body{font:15px system-ui;color:#222;margin:2rem;max-width:900px}h1,h2{color:#79142d}table{width:100%;border-collapse:collapse;margin:1rem 0}td,th{padding:8px;border:1px solid #aaa;text-align:left}thead{background:#f5e9df}tr{break-inside:avoid}@media print{body{margin:0}h2{break-after:avoid}}</style><h1>'+esc(twinCityGolf.title)+'</h1><p>'+esc(twinCityGolf.date+' · '+twinCityGolf.time+' · '+twinCityGolf.venue)+'</p><p><strong>'+esc(synthetic?'SYNTHETIC REHEARSAL — NOT FOR EVENT USE':report.ready?'Roster ready':'REVIEW REQUIRED')+'</strong> | Source version '+report.version+' | '+report.paidParticipants+' paid participants</p><p>Unpaired players: '+report.unpaired.length+' | Teams without starting slot: '+report.unassignedTeams+'</p><h2>Teams and starting slots</h2><table><thead><tr><th>Team</th><th>Players</th><th>Starting slot</th></tr></thead><tbody>'+rows+'</tbody></table><h2>Alphabetical check-in roster</h2><table><thead><tr><th>Check-in</th><th>Player</th><th>Team</th><th>Hole</th></tr></thead><tbody>'+roster+'</tbody></table><p>Use the latest roster version; scoring format and course rules require organizer confirmation.</p></html>';
}
