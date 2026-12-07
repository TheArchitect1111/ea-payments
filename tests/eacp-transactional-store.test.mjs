import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from 'pg';
import { createEACPTransactionalStore, TransactionalEACPConflict } from '../lib/eacp-transactional-store.mjs';
const url = process.env.EACP_TEST_DATABASE_URL;
test('atomic CAS, large payload, history, and stale write rejection on real PostgreSQL', async () => {
  assert.ok(url, 'Dedicated disposable test database URL required');
  const pool = new Pool({connectionString:url, max:3});
  const store = createEACPTransactionalStore({pool});
  try {
    const original = await store.read();
    assert.equal(original.version, 1);
    const next = { ...original, version:2, launches:[...original.launches,{id:'synthetic',notes:'x'.repeat(240000)}] };
    const other = {...next, launches:[...original.launches,{id:'competing-writer'}]};
    const results = await Promise.allSettled([store.write(next,1),store.write(other,1)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
    const failure = results.find(x=>x.status==='rejected');
    assert.ok(failure.reason instanceof TransactionalEACPConflict);
    const saved=await store.read();
    assert.deepEqual(saved,results[0].status==='fulfilled'?next:other);
    const large={...saved,version:3,launches:[...saved.launches,{id:'large',notes:'z'.repeat(240000)}]};
    await store.write(large,2);
    assert.deepEqual(await store.read(),large);
    await assert.rejects(()=>store.write(next,1),TransactionalEACPConflict);
    assert.deepEqual(await store.read(),large);
    const h=await pool.query('select version from ea_eacp.history order by version');
    assert.deepEqual(h.rows.map(x=>x.version),[1,2,3]);
    await assert.rejects(()=>pool.query('delete from ea_eacp.history'),{code:'42501'});
    await assert.rejects(()=>pool.query('delete from ea_eacp.store'),{code:'42501'});
  } finally {await pool.end();}
});
