import 'server-only';
import NativeEventRehearsal from './NativeEventRehearsal';
import {staffPreviewScope,previewStore,eventSummary} from '@/lib/events/native-preview.mjs';
export default async function NativeEventStaffPanel({organizationId,role,slug}:{organizationId?:string;role?:string;slug:string}){
 let scope;
 try{scope=staffPreviewScope({organizationId,role,admitted:true});}catch{return <p className="ep-module-card-note">Native event preview configuration is incomplete.</p>}
 if(!scope)return null;
 try{
  const s=eventSummary(await previewStore(scope).read(scope),scope);
  return <section className="ep-module-card" aria-label="Native event preview"><h2 className="ep-module-card-title">Native event operations (preview)</h2><p className="ep-module-card-note">Synthetic rehearsal only. Public checkout is disabled.</p><dl><dt>Event</dt><dd>{s.eventId}</dd><dt>Paid participants</dt><dd>{s.paid} / {s.capacity}</dd><dt>Reserved places</dt><dd>{s.held}</dd><dt>Waitlisted participants</dt><dd>{s.waitlisted}</dd><dt>Refund exceptions</dt><dd>{s.refunds}</dd><dt>Provider-accepted notifications</dt><dd>{s.providerAccepted}</dd><dt>Notification exceptions</dt><dd>{s.notificationReview}</dd></dl>{process.env.EA_NATIVE_EVENTS_GOLF_PREVIEW==='1'?<p><a className="ep-btn" href={'/api/portal/'+encodeURIComponent(slug)+'/events/golf-packet'}>Download synthetic tournament packet</a> <a href={'/api/portal/'+encodeURIComponent(slug)+'/events/golf-packet?format=csv'}>CSV roster</a></p>:null}{process.env.EA_NATIVE_EVENTS_GOLF_PREVIEW==='1'?<NativeEventRehearsal slug={slug}/>:null}</section>;
 }catch{return <section className="ep-module-card"><h2 className="ep-module-card-title">Native event operations (preview)</h2><p role="status">Preview storage unavailable. No registration or payment action was taken.</p></section>}
}
