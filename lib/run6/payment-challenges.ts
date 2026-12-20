import { legalQuery } from '../trust-engine/native-agreement-store';
import { run6ConfiguredIdentity } from '../factory-preview-identity';
import { hash } from './scope.mjs';

type Challenge = { email: string; nonce: string; release: string; role: string; exp: number };
function binding(t: Challenge) {
  const account = run6ConfiguredIdentity(t.email);
  if (!account) throw new Error('Synthetic account required');
  const actor = { organizationId: account.organizationId, subject: hash(account.email),
    clientId: 'portal_' + account.portalSlug, email: account.email };
  return { actor, args: [actor.organizationId, actor.subject, t.release, t.role, hash(t.nonce)] };
}

// One active challenge per account, release and purpose. Concurrent attempts
// contend on the same row. The transaction must commit before issuing a cookie.
export const challengeStore = {
  query: legalQuery,
  async issue(t: Challenge) {
    const { actor, args } = binding(t);
    const result = await this.query(actor, `
      INSERT INTO ea_run6.payment_mfa AS m
        (org,subject,release_hash,purpose,nonce_hash,expires_at)
      VALUES ($1,$2,$3,$4,$5,to_timestamp($6::double precision/1000))
      ON CONFLICT (org,subject,release_hash,purpose) DO UPDATE SET
        nonce_hash=excluded.nonce_hash, expires_at=excluded.expires_at,
        consumed=false, attempts=0,
        issues=CASE WHEN m.window_start <= now()-interval '10 minutes' THEN 1 ELSE m.issues+1 END,
        window_start=CASE WHEN m.window_start <= now()-interval '10 minutes' THEN now() ELSE m.window_start END
      WHERE m.issues < 3 OR m.window_start <= now()-interval '10 minutes'
      RETURNING 1`, [...args,t.exp]);
    return result.rowCount === 1;
  },
  async attempt(t: Challenge, correct: boolean) {
    const { actor, args } = binding(t);
    const result = await this.query(actor, `
      UPDATE ea_run6.payment_mfa SET attempts=attempts+1, consumed=$6
      WHERE org=$1 AND subject=$2 AND release_hash=$3 AND purpose=$4
        AND nonce_hash=$5 AND expires_at>clock_timestamp() AND NOT consumed AND attempts<5
      RETURNING consumed`, [...args,correct]);
    return result.rowCount === 1 && result.rows[0].consumed === true;
  }
};
