import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFactoryDeliveryArtifact,
  FactoryDeliveryAction,
  FactoryDeliveryArtifact,
} from '../lib/factory-preview-delivery-artifact.ts';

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
