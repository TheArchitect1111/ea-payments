'use client';
import { useState, useEffect } from 'react';
import Campaign from './Campaign';
import Queue from './Queue';
import type { Output } from './Files';

export default function Workspace({
  files,
  slug,
  deliveryKey,
  queueSecret,
}: {
  files: Output[];
  slug: string;
  deliveryKey: string;
  queueSecret?: string;
}) {
  const file = (name: string) => files.find((f) => f.name === name)?.data;
  const tasks = (file('member-tasks.txt') || file('process-steps.txt') || '')
    .split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const [checked, setChecked] = useState<number[]>([]);
  const [notice, setNotice] = useState('');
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
      {file('campaign-plan.txt') && (
        <Campaign copy={file('campaign-copy.txt') || ''} delivery={deliveryKey} link={link} />
      )}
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
        <Queue key={deliveryKey} delivery={deliveryKey} secret={queueSecret} file={file} tasks={tasks} />
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
