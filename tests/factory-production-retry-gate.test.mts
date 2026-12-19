import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productionCanRun } from '../lib/factory-capability-gates.mjs';

function context(overrides = {}) {
  return {
    pipelineStatus: 'PLANNING',
    outputs: [{ kind: 'planning', payload: {} }],
    artifacts: [
      {
        kind: 'work_order',
        data: { workOrder: { id: 'wo-1', type: 'website', status: 'pending', createdAt: '1' } },
      },
    ],
    ...overrides,
  };
}

test('production runs from PLANNING when a buildable work order is pending', () => {
  assert.equal(productionCanRun(context()), true);
});

test('production retries BUILDING when the latest production run failed a pending work order', () => {
  const ctx = context({
    pipelineStatus: 'BUILDING',
    outputs: [
      { kind: 'planning', payload: {} },
      { kind: 'production', payload: { buildersRun: [{ workOrderId: 'wo-1', ok: false }] } },
    ],
  });
  assert.equal(productionCanRun(ctx), true);
});

test('BUILDING retry is bounded to fewer than three production snapshots', () => {
  const production = { kind: 'production', payload: { buildersRun: [{ workOrderId: 'wo-1', ok: false }] } };
  const ctx = context({
    pipelineStatus: 'BUILDING',
    outputs: [{ kind: 'planning', payload: {} }, production, production, production],
  });
  assert.equal(productionCanRun(ctx), false);
});

test('BUILDING without failed builder evidence does not re-dispatch', () => {
  const ctx = context({
    pipelineStatus: 'BUILDING',
    outputs: [{ kind: 'planning', payload: {} }, { kind: 'production', payload: { phase: 7 } }],
  });
  assert.equal(productionCanRun(ctx), false);
});

test('BUILDING failed run for an already-complete work order does not re-dispatch', () => {
  const ctx = context({
    pipelineStatus: 'BUILDING',
    artifacts: [
      {
        kind: 'work_order',
        data: { workOrder: { id: 'wo-1', type: 'website', status: 'complete', createdAt: '1' } },
      },
    ],
    outputs: [
      { kind: 'planning', payload: {} },
      { kind: 'production', payload: { buildersRun: [{ workOrderId: 'wo-1', ok: false }] } },
    ],
  });
  assert.equal(productionCanRun(ctx), false);
});
