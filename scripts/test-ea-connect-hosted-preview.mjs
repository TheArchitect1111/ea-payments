// Certification runs only on the designated Preview branches.
import {cardFeatureEnabled,isConnectCardCertificationPreview,probeHostedRuntime,probeHostedCardLifecycle} from '../src/bricks/ea-connect-digital-cards/preview-db.mjs';
if(isConnectCardCertificationPreview()){
 if(!cardFeatureEnabled()){console.error('[EA-CONNECT-HOSTED-PROBE] NOT_ENABLED');process.exitCode=1;}
 else try {
  const result=await probeHostedRuntime();
  console.log('[EA-CONNECT-HOSTED-PROBE] '+JSON.stringify(result));
  if(result.status!=='PASS')process.exitCode=1;
  else {
   const lifecycle=await probeHostedCardLifecycle();
   console.log('[EA-CONNECT-HOSTED-LIFECYCLE] '+JSON.stringify(lifecycle));
   if(lifecycle.status!=='PASS')process.exitCode=1;
  }
 }catch{console.error('[EA-CONNECT-HOSTED-PROBE] FAIL: protected verification failed (details redacted)');process.exitCode=1;}
}
