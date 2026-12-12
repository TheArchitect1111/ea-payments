import 'server-only';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState} from '@/lib/events/golf-public-runtime.mjs';
import {eventSummary} from '@/lib/events/native-preview.mjs';
import {buildGolfRoster} from '@/lib/events/golf-profile.mjs';
export default async function GolfOperationsPanel({slug,organizationId}:{slug:string;organizationId?:string}){
 try{
  const c=approvedGolfRelease();if(!c||c.portalSlug!==slug||c.tenantId!==organizationId)return null;
  const state=await verifiedGolfState(scopedGolfStore(c),c),s=eventSummary(state,c.scope),r=buildGolfRoster(state,c.scope,c.slots);
  const packet='/api/portal/'+encodeURIComponent(slug)+'/events/golf-packet';
  return <section className="ep-module-card" aria-label="Golf tournament operations"><h2 className="ep-module-card-title">Tournament operations</h2><p className="ep-module-card-note">Live verified registrations. The roster is assembled automatically from paid records.</p><dl><dt>Paid golfers</dt><dd>{s.paid} / {s.capacity}</dd><dt>Teams</dt><dd>{r.teams.length}</dd><dt>Waitlisted</dt><dd>{s.waitlisted}</dd><dt>Unpaired golfers</dt><dd>{r.unpaired.length}</dd><dt>Unassigned teams</dt><dd>{r.unassignedTeams}</dd><dt>Refunds pending</dt><dd>{s.refunds}</dd><dt>Notification exceptions</dt><dd>{s.notificationReview}</dd></dl><p role="status">{r.ready?'Team list ready for download.':'Roster contains exceptions; review the packet.'}</p><a className="ep-btn" href={packet}>Download tournament packet</a> <a href={packet+'?format=csv'}>CSV roster</a></section>;
 }catch{return <p role="status">Tournament operations unavailable. No data has been changed.</p>}
}
