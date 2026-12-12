import Link from 'next/link';
import {twinCityGolf as event} from '@/lib/events/golf-profile.mjs';
import styles from './golf.module.css';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState} from '@/lib/events/golf-public-runtime.mjs';
import GolfRegistration from './GolfRegistration';
export const dynamic='force-dynamic';
export function generateMetadata(){let enabled=false;try{enabled=Boolean(approvedGolfRelease())}catch{/* fail closed */}return {title:'Twin City Kappas Provincial Golf Tournament | March 11, 2027',description:'Tournament details, individual and two-player entry information, and organizer access.',robots:{index:enabled,follow:enabled}}}
const hero='https://static.wixstatic.com/media/422737_410fa7359edf4b6abff836c5d1dad2c6~mv2.jpg/v1/fill/w_1800,h_1200,al_c,q_90/2025%20Kappa%20Golf%20Tournament%20Promo_20260128_125931_0000.jpg';
const crest='https://static.wixstatic.com/media/422737_1deb9fb5ddcc41f696905e21582a40ee~mv2.png/v1/fill/w_280,h_220,al_c,q_90/422737_1deb9fb5ddcc41f696905e21582a40ee~mv2.png';
export default async function TwinCityGolfLanding(){
 let release=null;try{const candidate=approvedGolfRelease();if(candidate){await verifiedGolfState(scopedGolfStore(candidate),candidate);release=candidate;}}catch{/* fail closed */}
 return <main className={styles.site}>
 <a className={styles.skip} href="#details">Skip to tournament details</a>
 <header className={styles.mast}><Link className={styles.brand} href="/twin-city-kappas"><img src={crest} alt="Twin City Kappas crest"/><span><b>TWIN CITY KAPPAS</b><small>WINSTON-SALEM ALUMNI CHAPTER</small></span></Link><nav aria-label="Tournament"><a href="#details">Details</a><a href="#register">Registration</a><a href="#faq">FAQ</a></nav></header>
 <section className={styles.hero}>
 <div className={styles.photo} style={{backgroundImage:'url('+hero+')'}} aria-hidden="true"/>
 <div className={styles.heroContent}><div className={styles.eyebrow}>2027 PROVINCIAL MEETING <span> / </span> WINSTON-SALEM, NC</div>
 <h1>Brotherhood<br/><i>on the green.</i></h1><p className={styles.heroSub}>The Twin City Kappas Provincial Golf Tournament</p>
 <div className={styles.heroActions}><a className={styles.primary} href="#register">Registration details <span aria-hidden="true">↗</span></a><a className={styles.secondary} href="#details">Explore the event</a></div></div>
 <div className={styles.heroDate}><span>MAR</span><strong>11</strong><span>2027 · THU</span></div>
 </section>
 <section className={styles.strip} aria-label="Key event facts"><div><span>01 / DATE</span><strong>March 11, 2027</strong></div><div><span>02 / START</span><strong>8:00 AM</strong></div><div><span>03 / ENTRY</span><strong>$85 / golfer</strong></div><div><span>04 / FORMAT</span><strong>Two-player teams</strong></div></section>
 <section id="details" className={styles.details}><div><div className={styles.eyebrow}>THE EXPERIENCE</div><h2>Achievement in<br/>every swing.</h2><p>Competition, fellowship and connection in conjunction with the Kappa Provincial Meeting. Bring a partner or enter individually and be paired with another golfer.</p></div><aside><span className={styles.eyebrow}>THE COURSE</span><h3>{event.venue}</h3><p>{event.address}</p><p>{event.date}<br/>{event.time} planned start</p><a href="https://www.google.com/maps/search/?api=1&query=3535+Winston+Lake+Road+Winston-Salem+NC" target="_blank" rel="noreferrer">Course directions ↗</a></aside></section>
 <section id="register" className={styles.register}><div className={styles.eyebrow}>JOIN THE FIELD</div><h2>Choose your entry.</h2><p>{release?'Choose an individual or two-player entry.':'Planned entry fees. Registration and online payments are not yet open.'}</p>
 <div className={styles.prices}><article><span>INDIVIDUAL</span><strong>$85</strong><p>One golfer. The planned pairing system matches individual players.</p></article><article><span>TEAM</span><strong>$170</strong><p>Two golfers. Register together and preserve your pairing.</p></article></div>
 {release?<GolfRegistration terms={release.terms} termsRevision={release.termsRevision} registrationOpen={Date.now()+31*60000<release.closesAt}/>:<div className={styles.notice} role="status"><b>Registration opens after organizer approval.</b><p>The tournament details shown here are the current planning information. No registration or payment is being collected from this page.</p></div>}
 </section>
 <section id="faq" className={styles.faq}><div><div className={styles.eyebrow}>GOOD TO KNOW</div><h2>Before you tee off.</h2></div><div>{[['Can I enter without a partner?','Individual entry and automatic pairing are planned.'],['How much is entry?','$85 per golfer, or $170 for two golfers.'],['When will I receive confirmation?','Once online registration opens, verified paid registrations will receive confirmation and a receipt.'],['What are the scoring rules?','Course capacity, scoring rules, refund policy and final registration deadline will be published after organizer approval.']].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
 <footer className={styles.footer}><span>Twin City Alumni Chapter · Kappa Alpha Psi Fraternity, Inc.</span><Link href="/portal/login">Organizer access</Link></footer>
 </main>;
}
