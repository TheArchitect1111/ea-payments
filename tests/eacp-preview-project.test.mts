import assert from 'node:assert/strict';
import test from 'node:test';
import { previewProjectIdForLaunch, previewProjectStateForLaunch } from '../lib/eacp-preview-project';

test('approved EACP launches map deterministically to tenant-safe synthetic project state', () => {
  const launch = {
    id: 'launch-1796234000000-a1b2c3',
    client: 'Alpha Certification Studio',
    goal: 'Help fictional members find trusted community programs.',
    deliverable: 'Website and client portal',
    industry: 'Community services',
    notes: 'Fictional test data only.',
  };
  const projectId = previewProjectIdForLaunch(launch.id);
  const state = previewProjectStateForLaunch(launch);

  assert.match(projectId, /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/);
  assert.equal(projectId, previewProjectIdForLaunch(launch.id));
  assert.equal(state.eacpLaunchId, launch.id);
  assert.equal(state.synthetic, undefined);
  assert.deepEqual(state.seed, {
    client: launch.client,
    goal: launch.goal,
    deliverable: launch.deliverable,
    industry: launch.industry,
    notes: launch.notes,
    attachments: [],
    source: 'admin',
  });
  assert.deepEqual(state.context, {
    schemaVersion: 1,
    seed: state.seed,
    outputs: [],
    artifacts: [],
  });
});

test('rejects launch identifiers that cannot produce valid Preview project IDs', () => {
  assert.throws(() => previewProjectIdForLaunch('invalid'), /cannot be mapped/);
});
