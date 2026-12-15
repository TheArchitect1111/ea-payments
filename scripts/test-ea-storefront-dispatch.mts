import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

Object.assign(process.env,{NODE_ENV:'development'});
process.env.HOSTNAME='127.0.0.1';
process.env.EA_FACTORY_SYNTHETIC_MODE='1';
process.env.EA_FACTORY_SYNTHETIC_SQLITE_PATH=
  join(process.cwd(),'.next','ea-factory-synthetic-'+randomUUID().replace(/-/g,''),'projects.sqlite');

delete process.env.VERCEL;

const {dispatchStorefrontFactoryOrder}=await import(
  '../lib/ea-storefront/factory-dispatch'
);

const {resolveOfferingWorkflow}=await import(
  '../lib/ea-storefront/workflow'
);

const context={
  organizationId:'recStorefrontAlpha',
  actor:{
    email:'fixture@example.invalid',
    role:'owner'
  },
  membership:{
    id:'recStorefrontMember',
    organizationId:'recStorefrontAlpha',
    userEmail:'fixture@example.invalid',
    role:'owner',
    status:'active'
  }
};

let failures=0;

for(const offering of ['websites','portfolio','portals']){
  try{
    const workflow=resolveOfferingWorkflow(offering);
    assert.ok(workflow);

    const order={
      id:randomUUID(),
      offering,
      inputs:workflow.requiredInputs.map(label=>({
        label,value:'Synthetic customer requirement'
      }))
    };

    const first=await dispatchStorefrontFactoryOrder(
      context as any,'synthetic-alpha',order
    );

    const replay=await dispatchStorefrontFactoryOrder(
      context as any,'synthetic-alpha',order
    );

    assert.equal(first.projectId,replay.projectId);
    assert.equal(first.replayed,false);
    assert.equal(replay.replayed,true);

    console.log('PASS: '+offering+' durable creation and replay');
  }catch(error){
    failures++;
    console.error('FAIL: '+offering,error);
  }
}

console.log('Integration failures: '+failures);
process.exitCode=failures ? 1 : 0;


