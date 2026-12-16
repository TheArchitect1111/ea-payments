import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {paymentActor} from './checkout.mjs';
import {hash} from './scope.mjs';
import {recoverPackage} from './delivery.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
// Exercise the real encrypted private package in a transaction-local restore target.
// Nothing can replace the source order or its entitlement.
export async function restoreDelivery(pool,actor,scope,body){
 assert.equal(scope.target,'disposable-preview');assert.equal(body.action,'restore');
 assert.equal(scope.requestId,body.requestId);
 const who=paymentActor(scope.tenant,hash(actor.subject));assert.equal(who.organizationId,actor.organizationId);
 const client=await pool.connect();
 const channel='ea653_'+randomUUID().replaceAll('-',''),alert=randomUUID();
 let listener,timer;
 try{
  listener=await pool.connect();
  await listener.query('listen '+channel);
  await client.query('begin');
  await client.query("select set_config('ea_legal.organization_id',$1,true),set_config('ea_legal.subject',$2,true)",
    [who.organizationId,who.subject]);
  const result=await client.query("select request_id,artifact_hash,sealed from ea_run6.checkout where org=$1 and subject=$2 and request_id=$3 and deployment=$4 and state='paid' for share",
   [who.organizationId,who.subject,body.requestId,scope.release.deployment]);
  assert.equal(result.rows.length,1);
  const row=result.rows[0];assert.equal(row.artifact_hash,scope.artifactHash);
  const backup=Buffer.from(row.sealed,'base64');
  await client.query('create temporary table run6_restore(package bytea not null) on commit drop');
  await client.query('insert into run6_restore values($1)',[backup]);
  const read=async()=> (await client.query('select package from run6_restore')).rows[0].package;
  const restored=await read();assert.equal(sha(restored),sha(backup));
  await client.query('savepoint healthy');
  await client.query('update run6_restore set package=set_byte(package,0,255-get_byte(package,0))');
  const damaged=await read();
  assert.throws(()=>recoverPackage(who,{...row,sealed:damaged.toString('base64')}));
  await client.query('rollback to healthy');
  const rolledBack=await read();
  const recovered=recoverPackage(who,{...row,sealed:rolledBack.toString('base64')});
  assert.equal(recovered.sha256,row.artifact_hash);assert.deepEqual(backup,rolledBack);
  const received=new Promise(resolve=>listener.once('notification',resolve));
  await client.query('select pg_notify($1,$2)',[channel,alert]);
  await client.query('commit');
  const notification=await Promise.race([received,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No alert receipt')),3000)})]);
  assert.equal(notification.channel,channel);assert.equal(notification.payload,alert);
  const check=await client.query("select to_regclass('pg_temp.run6_restore') as remaining");
  assert.equal(check.rows[0].remaining,null);
  return Response.json({requestId:body.requestId,backupHash:sha(backup),restoredHash:sha(restored),
   damagedHash:sha(damaged),rollbackHash:sha(rolledBack),artifactHash:recovered.sha256,
   alert,transport:'postgres-notify',listenerPid:listener.processID,cleaned:true,certificationCredit:0});
 }catch(error){await client.query('rollback').catch(()=>{});throw error}
 finally{clearTimeout(timer);listener?.release(true);client.release(true)}
}
