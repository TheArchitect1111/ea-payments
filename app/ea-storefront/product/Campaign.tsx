'use client';
import { useState } from 'react';

export default function Campaign({ copy, link, delivery }: { copy: string; link: string; delivery: string }) {
  const posts = copy.split('\n\n---\n\n');
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  function reminders() {
    const start = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(start.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
    const id = delivery.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EA//Campaign Review//EN'];
    for (let i = 0; i < posts.length; i++) {
      const day = start.toISOString().slice(0, 10).replaceAll('-', '');
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + id + '-' + day + '-' + i + '@ea.invalid',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + day,
        'SUMMARY:Review campaign post ' + (i + 1),
        'CLASS:PRIVATE',
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
      start.setUTCDate(start.getUTCDate() + 1);
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([[...lines, 'END:VCALENDAR', ''].join('\r\n')], { type: 'text/calendar' }),
    );
    a.download = 'campaign-reviews.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <section className="space-y-4">
      <h2>Campaign review</h2>
      <p>Review one post each day. Your calendar file contains reminders only. Nothing will be published.</p>
      {posts.length === 5 && (
        <>
          <label>
            First review date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button disabled={!date} onClick={reminders}>
            Download five reminders
          </button>
          {posts.map((post, i) => (
            <details key={i}>
              <summary>Review post {i + 1}</summary>
              <p className="whitespace-pre-wrap break-words">{post}</p>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(post);
                    setMessage('Copied post ' + (i + 1));
                  } catch {
                    setMessage('Select the post text and copy it on your device.');
                  }
                }}
              >
                Copy post {i + 1}
              </button>
            </details>
          ))}
        </>
      )}
      <p role="status">{message}</p>
      <a href={link + '/amplifi'}>Open Amplifi for channel approval</a>
    </section>
  );
}
