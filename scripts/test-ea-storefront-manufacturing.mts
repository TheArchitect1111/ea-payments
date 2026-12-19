import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {manufactureStorefrontDraft}
  from '../lib/ea-storefront/manufacturing';
import {resolveOfferingWorkflow}
  from '../lib/ea-storefront/workflow';

for(const slug of ['websites','portfolio','portals']){
    const id=randomUUID();
    const workflow=resolveOfferingWorkflow(slug)!;

    const result=manufactureStorefrontDraft(
        'proj-syn-'+id,{
            id,
            offering:slug,
            inputs:workflow.requiredInputs.map(label=>({
                label,
                value:'Synthetic acceptance input'
            }))
        }
    );

    assert.equal(
        result.status,
        'structured-draft-generated'
    );

    assert.equal(result.deliveryBlocked,true);

    assert.ok(
        Buffer.byteLength(JSON.stringify(result),'utf8')
        < 60000
    );

    const forbidden=/(email|phone|password|credential|secret|token|payment|credit|ssn|tax.?id|access.?key)/i;

    function inspect(value:any){
        if(!value || typeof value!=='object')return;
        for(const [key,child] of Object.entries(value)){
            assert.ok(
                !forbidden.test(key),
                'Restricted storage field: '+key
            );
            inspect(child);
        }
    }

    inspect(result);

    console.log(
        'PASS: '+slug+
        ' builder draft, storage and delivery gates'
    );
}

console.log('=== MANUFACTURING REGRESSION PASSED ===');
