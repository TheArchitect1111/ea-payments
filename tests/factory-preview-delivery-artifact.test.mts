import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFactoryDeliveryArtifact,
  FactoryDeliveryAction,
  FactoryDeliveryArtifact,
  buildFactorySolutionSnapshot,
} from '../lib/factory-preview-delivery-artifact';

const input = {
  action: 'prepare' as const,
  title: ' Fictional onboarding ',
  documents: [
    { key: 'work-plan', title: 'Work plan', body: 'Client-visible action plan.' },
    { key: 'contact', title: 'Contacts', body: 'Fictional contacts only.' },
  ],
};

test('delivery prepares client documents and a report derived from their real keys', () => {
  const prepare = FactoryDeliveryAction.parse(input);
  assert.equal(prepare.action, 'prepare');
  const artifact = buildFactoryDeliveryArtifact('recDeliveryTest', 'proj-syn-delivery-test', prepare);
  assert.equal(
    artifact,
    buildFactoryDeliveryArtifact('recDeliveryTest', 'proj-syn-delivery-test', { ...prepare, documents: [...prepare.documents].reverse() }),
  );
  const parsed = FactoryDeliveryArtifact.parse(JSON.parse(artifact));
  assert.equal(parsed.title, 'Fictional onboarding');
  assert.deepEqual(parsed.documents, [...input.documents].reverse().map((document) => ({ ...document, visibility: 'member' })));
  assert.deepEqual(parsed.report, {
    source: 'documents',
    tenant: 'recDeliveryTest',
    sourceCount: 2,
    sourceKeys: ['contact', 'work-plan'],
  });
});

test('delivery rejects duplicate Documents IDs and mutable publication requests', () => {
  assert.equal(FactoryDeliveryAction.safeParse({ ...input, documents: [input.documents[0], input.documents[0]] }).success, false);
  assert.equal(FactoryDeliveryAction.safeParse({ action: 'publish', sha256: 'a'.repeat(64), ...{ documents: input.documents } }).success, false);
  assert.equal(FactoryDeliveryAction.safeParse({ action: 'approve', sha256: 'different' }).success, false);
});

test('immutable approved solution contains only bounded customer-facing content, never staff data or provider links',()=>{
 const org='org_preview_alpha',project='proj-syn-alpha';
 const a={organizationId:org,projectId:project,releaseAuthorized:false,requestDigest:'a'.repeat(64),
  website:{puckData:{root:{props:{title:'Fictional studio',primaryColor:'#19364a',accentColor:'#e1c18a'}},content:[{type:'EAHero',props:{title:'Make progress visible',subtitle:'A fictional workshop',ctaHref:'https://untrusted.invalid'}}]},presentation:{layout:'split',tone:'light',density:'comfortable',ctaLabel:'Explore studio',sections:[{kind:'proof',title:'Outcomes',body:'Unverified claims'}]}},
  portal:{headline:'Your workspace',description:'Project overview',bricks:['dashboard','amplifi','update-hub'].map(id=>({id,name:id,href:'https://untrusted.invalid'}))},plan:{bricks:['dashboard','amplifi','update-hub']},nativeRecords:{private:'not for member'}};
 const snapshot=buildFactorySolutionSnapshot(a,org,project);
 const prepare=FactoryDeliveryAction.parse(input);
 assert.equal(prepare.action,'prepare');
 const artifact=buildFactoryDeliveryArtifact(org,project,prepare,snapshot);
 assert.deepEqual(FactoryDeliveryArtifact.parse(JSON.parse(artifact)).solution,snapshot);
 assert.ok(!artifact.includes('untrusted.invalid')&&!artifact.includes('not for member')&&!artifact.includes('Unverified claims'));
 assert.throws(()=>buildFactorySolutionSnapshot(a,'org_preview_other',project));
 assert.throws(()=>buildFactorySolutionSnapshot({...a,portal:{...a.portal,bricks:[]}},org,project));
 assert.equal(FactoryDeliveryAction.safeParse({...input,solution:snapshot}).success,false);
});
