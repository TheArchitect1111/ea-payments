'use client';
import { useEffect, useState, useRef } from 'react';

type Case = { name: string; stage: number };
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function base64(data: Uint8Array) {
  let binary = '';
  for (const b of data) binary += String.fromCharCode(b);
  return btoa(binary);
}
async function cipher(secret: string) {
  return crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function restore(key: string, secret: string, count: number): Promise<Case[]> {
  const saved = localStorage.getItem(key);
  if (saved === null) return [];
  if (saved.length > 500000) throw Error();
  const raw = bytes(saved);
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: raw.slice(0, 12) },
    await cipher(secret),
    raw.slice(12),
  );
  const rows = JSON.parse(new TextDecoder().decode(data));
  if (
    !Array.isArray(rows) ||
    rows.length > 500 ||
    rows.some(
      (r) =>
        !r ||
        typeof r.name !== 'string' ||
        !r.name.trim() ||
        r.name.length > 100 ||
        !Number.isInteger(r.stage) ||
        r.stage < 0 ||
        r.stage > count,
    )
  )
    throw Error();
  return rows;
}
export default function Queue({
  tasks,
  secret,
  delivery,
  file,
}: {
  tasks: string[];
  secret?: string;
  delivery: string;
  file: (name: string) => string | undefined;
}) {
  const key = 'ea-case-v1-' + delivery;
  const [cases, setCases] = useState<Case[]>([]);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'blocked' | 'saving' | 'temporary'>('loading');
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    if (!secret) {
      setState('temporary');
      return;
    }
    restore(key, secret, tasks.length)
      .then((rows) => {
        if (active) {
          setCases(rows);
          setState('ready');
        }
      })
      .catch(() => {
        if (active) setState('blocked');
      });
    return () => {
      active = false;
    };
  }, [key, secret, tasks.length]);
  async function update(rows: Case[]) {
    setCases(rows);
    if (!secret || state === 'temporary') return;
    const version = ++revision.current;
    setState('saving');
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        await cipher(secret),
        new TextEncoder().encode(JSON.stringify(rows)),
      );
      if (version !== revision.current) return;
      const packed = new Uint8Array(12 + encrypted.byteLength);
      packed.set(iv);
      packed.set(new Uint8Array(encrypted), 12);
      localStorage.setItem(key, base64(packed));
      setState('ready');
    } catch {
      if (version === revision.current) setState('temporary');
    }
  }
  function clear() {
    if (!confirm('Clear this batch and its saved copy from this device?')) return;
    try {
      localStorage.removeItem(key);
      revision.current++;
      setCases([]);
      setInput('');
      setNotice('Batch cleared.');
      setState(secret ? 'ready' : 'temporary');
    } catch {
      setNotice('Storage unavailable. The saved copy could not be cleared.');
    }
  }
  function importCases() {
    const rows = input
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!rows.length || rows.length > 500 || rows.some((r) => r.length > 100)) {
      setNotice('Enter up to 500 references, each under 101 characters.');
      return;
    }
    const known = new Set(cases.map((row) => row.name));
    const add = [...new Set(rows)].filter((name) => !known.has(name));
    if (cases.length + add.length > 500) {
      setNotice('Export the current batch before starting a new one.');
      return;
    }
    void update([...cases, ...add.map((name) => ({ name, stage: 0 }))]);
    setInput('');
    setNotice(add.length + ' added. ' + (rows.length - add.length) + ' duplicates skipped.');
  }
  function exportCases() {
    const field = (value: string) =>
      '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
    const csv = [
      'Reference,Next step',
      ...cases.map(
        (row) => field(row.name) + ',' + field(tasks[row.stage] || 'Ready for independent review'),
      ),
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'review-queue.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (state === 'loading') return <p>Opening queue…</p>;
  if (state === 'blocked')
    return (
      <div role="alert">
        Unable to verify this queue. The saved copy is unchanged.
        <button onClick={clear}>Clear saved batch</button>
        {notice}
      </div>
    );
  return (
    <section className="space-y-3">
      <h2>Case routing</h2>
      <p>{file('systems.txt')}</p>
      <p>
        Use reference numbers only.{' '}
        {state === 'saving'
          ? 'Saving…'
          : state === 'ready'
            ? 'Saved encrypted on this device. Clear when finished.'
            : 'Changes are temporary. Export before leaving.'}
      </p>
      <label>
        One reference per line
        <textarea
          className="block w-full border p-2"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={50500}
        />
      </label>
      <button disabled={state === 'saving'} onClick={importCases}>
        Route cases
      </button>
      {cases.map((row, i) => (
        <div key={row.name}>
          <b>{row.name}</b> · {tasks[row.stage] || 'Ready for independent review'}{' '}
          {row.stage < tasks.length && (
            <button
              disabled={state === 'saving'}
              onClick={() =>
                void update(
                  cases.map((x, k) => (k === i ? { ...x, stage: Math.min(tasks.length, x.stage + 1) } : x)),
                )
              }
            >
              Complete step
            </button>
          )}
        </div>
      ))}
      <p>Approval rules · {file('approval-rules.txt')}</p>
      <button disabled={!cases.length} onClick={exportCases}>
        Export review queue
      </button>

      <button disabled={!cases.length || state === 'saving'} onClick={clear}>
        Clear batch
      </button>
      <p role="status">{notice}</p>
    </section>
  );
}
