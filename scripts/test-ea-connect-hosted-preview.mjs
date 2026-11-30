// Only this isolated branch, using the existing Preview-only storage switch.
import {cardFeatureEnabled,probeHostedRuntime} from '../src/bricks/ea-connect-digital-cards/preview-db.mjs';
if(process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='feature/ea-connect-digital-cards-20261130'){
 if(!cardFeatureEnabled())console.log('[EA-CONNECT-HOSTED-PROBE] NOT_ENABLED; no database connection attempted');
 else try{const result=await probeHostedRuntime();console.log('[EA-CONNECT-HOSTED-PROBE] '+JSON.stringify(result));if(result.status!=='PASS')process.exitCode=1;}catch{console.error('[EA-CONNECT-HOSTED-PROBE] FAIL: protected runtime verification failed (details redacted)');process.exitCode=1;}
}
