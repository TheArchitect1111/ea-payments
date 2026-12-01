import {certifyQrPreview} from '../src/bricks/ea-branded-qr/preview-db.mjs';
if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='feature/ea-branded-qr-20261201'){
 try {console.log('[EA-QR-HOSTED]',JSON.stringify(await certifyQrPreview()));}
 catch(e){console.error('[EA-QR-HOSTED] FAIL',String(e?.message||'Certification failed').startsWith('QR certification:')?e.message:'Configuration, connection or database check failed');process.exitCode=1;}
}
