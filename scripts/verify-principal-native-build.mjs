import {spawnSync} from 'node:child_process';
if(process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='ea/principal-execution-20261207'){
 const result=spawnSync(process.execPath,['--import','tsx','--test','--test-concurrency=1','tests/final-nine.test.mts','tests/capture-family.test.mts','tests/content-family.test.mts','tests/ea-principal-native-bricks.test.mts','tests/portal-route-authorization.test.mts','tests/ea-client-workspace.test.mts','tests/ea-preview-workspace-actor.test.mts'],{stdio:'inherit',timeout:90000});
 if(result.status!==0||result.error){console.error('Native Brick regression failed');process.exit(1);}
 console.log('Native Brick shared-engine regression passed');
 // Explicit synthetic acceptance rehearsal for this Preview branch only.
 // Never executed on Production or ordinary builds. No credentials printed.
 const hosted=spawnSync(process.execPath,['--import','tsx','scripts/verify-hosted-client-workspace.mts'],{stdio:'inherit',timeout:90000});
 if(hosted.status!==0||hosted.error){console.error('Hosted synthetic client acceptance failed');process.exit(1);}
 const handoff=spawnSync(process.execPath,['--import','tsx','scripts/verify-hosted-principal-handoff.mts'],{stdio:'inherit',timeout:90000});
 if(handoff.status!==0||handoff.error){console.error('Autonomous handoff acceptance failed');process.exit(1);}
 const mapping=spawnSync(process.execPath,['--test','tests/factory-principal-vision.test.mjs'],{stdio:'inherit',timeout:30000});
 if(mapping.status!==0||mapping.error){console.error('Requirement mapping regression failed');process.exit(1);}
 const vision=spawnSync(process.execPath,['--import','tsx','scripts/verify-hosted-principal-vision.mts'],{stdio:'inherit',timeout:300000});
 if(vision.status!==0||vision.error){console.error('Image-driven acceptance failed');process.exit(1);}
 const delivery=spawnSync(process.execPath,['--import','tsx','scripts/verify-stage4-delivery.mts'],{stdio:'inherit',timeout:120000});
 if(delivery.status!==0||delivery.error){console.error('Stage 4 synthetic delivery rehearsal failed');process.exit(1);}

}
