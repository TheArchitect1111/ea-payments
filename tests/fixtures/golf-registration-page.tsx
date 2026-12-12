// Copied into a temporary app route by the isolated browser workflow only.
import GolfRegistration from '@/app/twin-city-kappas/golf/GolfRegistration';
import styles from '@/app/twin-city-kappas/golf/golf.module.css';
export default function Fixture(){return <main className={styles.site}><section className={styles.register}><h1>Fictional registration test</h1><GolfRegistration terms="Fictional terms for local browser tests only." termsRevision={'a'.repeat(64)} registrationOpen={true}/></section></main>}
