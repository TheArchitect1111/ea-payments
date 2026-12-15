'use client';
import { useState, useEffect } from 'react';
import type { Output } from './Files';

export default function Workspace({
  files,
  slug,
  deliveryKey,
}: {
  files: Output[];
  slug: string;
  deliveryKey: string;
}) {
  const file = (name: string) => files.find((f) => f.name === name)?.data;
  const tasks = (file('member-tasks.txt') || file('process-steps.txt') || '')
    .split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const [checked, setChecked] = useState<number[]>([]);
  const [notice, setNotice] = useState('');
  const [input, setInput] = useState('');
  const [cases, setCases] = useState<{ name: string; stage: number }[]>([]);
  const key = 'ea-progress-' + deliveryKey;
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(saved))
        setChecked([
          ...new Set<number>(saved.filter((i) => Number.isInteger(i) && i >= 0 && i < tasks.length)),
        ]);
    } catch {
      setNotice('Device storage unavailable. Progress is temporary.');
    }
  }, [key, tasks.length]);
  function toggle(i: number) {
    const next = checked.includes(i) ? checked.filter((k) => k !== i) : [...checked, i];
    setChecked(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setNotice('Device storage unavailable. Progress is temporary.');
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
    setCases([...cases, ...add.map((name) => ({ name, stage: 0 }))]);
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
    async function saveContact() {
      const endpoint = '/api/portal/connect/cards/' + encodeURIComponent(slug);
      try {
        const read = await fetch(endpoint, { cache: 'no-store' });
        if (!read.ok) throw Error();
        if ((await read.json()).card) {
          setNotice('A card already exists. Open the editor to review it.');
          return;
        }
        const fields = JSON.parse(file('private-contact.txt') || 'null');
        const result = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', revision: 0, fields }),
        });
        if (!result.ok) throw Error();
        const card = (await result.json()).card;
        if (!card?.id || card.published || card.revision !== 1) throw Error();
        setNotice('Private draft saved. Public sharing remains off.');
      } catch {
        setNotice('Connect access is required. Your existing card has not been replaced.');
      }
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = 'review-queue.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function saveContact() {
    const endpoint = '/api/portal/connect/cards/' + encodeURIComponent(slug);
    try {
      const read = await fetch(endpoint, { cache: 'no-store' });
      if (!read.ok) throw Error();
      if ((await read.json()).card) {
        setNotice('A card already exists. Open the editor to review it.');
        return;
      }
      const fields = JSON.parse(file('private-contact.txt') || 'null');
      const result = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', revision: 0, fields }),
      });
      if (!result.ok) throw Error();
      const card = (await result.json()).card;
      if (!card?.id || card.published || card.revision !== 1) throw Error();
      setNotice('Private draft saved. Public sharing remains off.');
    } catch {
      setNotice('Connect access is required. Your existing card has not been replaced.');
    }
  }
  const link = '/portal/' + encodeURIComponent(slug);
  return (
    <section className="my-6 space-y-4 rounded-xl border p-5">
      {file('site-copy.txt') && <a href={'/sites/' + encodeURIComponent(slug)}>Open approved website</a>}
      {file('private-contact.txt') && <button onClick={saveContact}>Save a private Connect draft</button>}
      {file('contact.vcf') && <a href={link + '/connect/cards'}>Manage your private card</a>}
      {file('campaign-plan.txt') && <a href={link + '/amplifi'}>Open Amplifi for approved channels</a>}
      {file('member-tasks.txt') && (
        <>
          <h2>
            My tasks · {checked.length} of {tasks.length} complete
          </h2>
          <progress max={tasks.length} value={checked.length} />
          {tasks.map((task, i) => (
            <label key={i} className="block">
              <input type="checkbox" checked={checked.includes(i)} onChange={() => toggle(i)} /> {task}
            </label>
          ))}
          <details>
            <summary>Privacy</summary>
            {file('privacy.txt')}
          </details>
          <a href={link + '/deliveries'}>My private deliveries</a>
        </>
      )}
      {file('process-steps.txt') && (
        <>
          <h2>Case routing</h2>
          <p>{file('systems.txt')}</p>
          <p>Use reference numbers only. This batch stays in memory. Export before leaving.</p>
          <label>
            One reference per line
            <textarea
              className="block w-full border p-2"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={50500}
            />
          </label>
          <button onClick={importCases}>Route cases</button>
          {cases.map((row, i) => (
            <div key={row.name}>
              <b>{row.name}</b> · {tasks[row.stage] || 'Ready for independent review'}{' '}
              {row.stage < tasks.length && (
                <button
                  onClick={() =>
                    setCases((prev) =>
                      prev.map((x, k) =>
                        k === i ? { ...x, stage: Math.min(tasks.length, x.stage + 1) } : x,
                      ),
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
        </>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
