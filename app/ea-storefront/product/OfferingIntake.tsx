'use client';

import Files, { type Output } from './Files';
import { normalizeQrLogo, createBrandedQrArtwork } from '@/lib/bricks/ea-branded-qr';
import { useState, useEffect } from 'react';

type Workflow = {
  slug: string;
  title: string;
  engine: string;
  requiredInputs: string[];
  mode: string;
};

export default function OfferingIntake({ workflow }: { workflow: Workflow }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [story, setStory] = useState(['', '', '', '', '']);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [requestId, setRequestId] = useState('');
  const [busy, setBusy] = useState(false);

  const [artwork, setArtwork] = useState<string>();
  const [authorized, setAuthorized] = useState(false);
  const [files, setFiles] = useState<Output[]>([]);
  const [path, setPath] = useState('');
  const [reference, setReference] = useState('');
  useEffect(() => {
    if (workflow.mode === 'instant') return;
    const controller = new AbortController();
    fetch('/api/ea-storefront/orders', { cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        const row = data?.orders?.find((x: { offering: string }) => x.offering === workflow.slug);
        if (!row || controller.signal.aborted) return;
        setReference(row.id);
        setMessage('Last request · ' + row.status + ' · ' + row.id);
        if (row.status !== 'dispatched' && row.dispatch_attempts < 5) {
          await fetch('/api/ea-storefront/orders/dispatch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: row.id }),
            signal: controller.signal,
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [workflow.slug, workflow.mode]);
  async function preview(id: string) {
    const response = await fetch('/api/ea-storefront/orders/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: id, preview: true }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage('Preview unavailable. Check your copy and required images. Reference ' + id);
      return;
    }
    setFiles(data.files);
    setPath(data.status === 'dispatched' ? data.deliveryPath : '');
    setMessage('Private preview · ' + data.status + ' · ' + id);
  }
  async function pick(file?: File) {
    setArtwork(undefined);
    setAuthorized(false);
    setRequestId('');
    setFiles([]);
    setPath('');
    setReference('');
    if (!file) return;
    try {
      if (workflow.mode === 'instant') {
        setArtwork(await normalizeQrLogo(file));
        return;
      }
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5000000) throw Error();
      const img = await createImageBitmap(file);
      try {
        for (const size of workflow.slug === 'headshots' ? [720, 680, 640, 600] : [720, 540, 360, 240]) {
          const canvas = document.createElement('canvas'),
            scale = Math.min(1, size / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const data = canvas.toDataURL('image/jpeg', workflow.slug === 'headshots' ? 0.56 : 0.8);
          if (data.length < 25000) {
            setArtwork(data);
            return;
          }
        }
      } finally {
        img.close();
      }
      throw Error();
    } catch {
      setMessage('Choose a smaller PNG or JPEG.');
    }
  }
  const upload = (
    <div>
      <label>
        {workflow.mode === 'instant' ||
        ['presentations', 'invitations', 'celebration-kit'].includes(workflow.slug)
          ? 'Add your logo'
          : 'Add an image for review'}{' '}
        <input type="file" accept="image/png,image/jpeg" onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      {artwork && (
        <label>
          <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} /> I
          have permission to use this image.
        </label>
      )}
    </div>
  );
  async function qr(format: 'png' | 'svg') {
    try {
      const art = await createBrandedQrArtwork(url, authorized ? artwork : undefined);
      const image = new Image();
      image.src = art.png;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height);
      const decode = (await import('jsqr')).default;
      if (decode(pixels.data, image.width, image.height)?.data !== art.destination)
        throw Error('Unreadable code');
      const link = document.createElement('a');
      link.download = 'ea-connect.' + format;
      link.href =
        format === 'png' ? art.png : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
      link.click();
      setMessage('Destination verified. Scan once on your phone before sharing.');
    } catch {
      setMessage('Check the website address and logo.');
    }
  }
  async function submit() {
    if (busy) return;
    setBusy(true);

    const id = requestId || crypto.randomUUID();
    setRequestId(id);

    try {
      const response = await fetch('/api/ea-storefront/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: workflow.slug,
          requestId: id,
          artwork,
          eventUrl: ['invitations', 'celebration-kit'].includes(workflow.slug) ? url : undefined,
          authorized,
          answers: workflow.requiredInputs.map((_, index) => answers[String(index)] || ''),
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setMessage(data.error || 'Submission unavailable.');
        return;
      }

      setMessage('Request received. Reference: ' + data.order.id);

      setReference(data.order.id);
      await preview(data.order.id);
    } catch {
      setMessage('Submission not confirmed. You may safely retry.');
    } finally {
      setBusy(false);
    }
  }

  async function openWorkspace() {
    try {
      const response = await fetch('/api/ea-storefront/workspace', { cache: 'no-store' });
      const data = await response.json();

      const destination =
        workflow.slug === 'digital-card'
          ? data.digitalCard
          : workflow.slug === 'customer-acquisition'
            ? data.amplifi
            : data.resources;

      if (!response.ok || !destination) {
        setMessage(data.error || 'Workspace is not enabled.');
        return;
      }

      window.location.assign(destination);
    } catch {
      setMessage('Workspace unavailable.');
    }
  }

  function downloadBrief() {
    const brief = {
      offering: workflow.slug,
      title: workflow.title,
      engine: workflow.engine,
      inputs: workflow.requiredInputs.map((label, index) => ({
        label,
        value: answers[String(index)] || '',
      })),
      status: 'customer-draft',
      paymentAuthorized: false,
      productionAuthorized: false,
    };

    const objectUrl = URL.createObjectURL(
      new Blob([JSON.stringify(brief, null, 2)], {
        type: 'application/json',
      }),
    );

    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'ea-' + workflow.slug + '-brief.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    setMessage('Your project brief has been downloaded. It has not been submitted or ordered.');
  }

  if (workflow.mode === 'instant') {
    return (
      <section style={{ padding: 24, background: '#f4f8ff', borderRadius: 20 }}>
        <h2>Create your free QR code</h2>
        <label>
          Website address
          <input
            type="url"
            value={url}
            placeholder="https://yourwebsite.com"
            onChange={(e) => setUrl(e.target.value)}
            style={{ display: 'block', width: '100%', padding: 14, margin: '12px 0' }}
          />
        </label>
        {upload}
        {(['png', 'svg'] as const).map((format) => (
          <button
            key={format}
            disabled={!url.trim() || (!!artwork && !authorized)}
            onClick={() => qr(format)}
          >
            Download {format.toUpperCase()}
          </button>
        ))}
        <p role="status">{message}</p>
        <p>No payment required.</p>
      </section>
    );
  }

  return (
    <section
      style={{
        padding: 24,
        background: '#f4f8ff',
        borderRadius: 20,
        marginTop: 24,
      }}
    >
      <h2>Prepare your project</h2>
      {['digital-card', 'customer-acquisition', 'resources'].includes(workflow.slug) && (
        <button onClick={openWorkspace}>Open existing EA workspace</button>
      )}
      <p>Provide the information needed for your selected offering.</p>

      {upload}
      {['invitations', 'celebration-kit'].includes(workflow.slug) && (
        <label>
          Event details link for your QR code
          <input
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setRequestId('');
            }}
            placeholder="https://"
          />
        </label>
      )}
      {workflow.slug === 'headshots' && (
        <p>
          Choose a vertical portrait at least 480 by 600 pixels. Cropping and light correction preserve the
          source face. An independent reviewer must confirm identity.
        </p>
      )}
      {workflow.slug === 'websites' && (
        <p>
          Use public copy only. Enter the business name and headline on separate lines, then the approved
          story and a short button label for client access.
        </p>
      )}
      {workflow.slug === 'portals' && (
        <p>
          Enter one member task per line in Required features. Roles and access remain controlled by your EA
          account.
        </p>
      )}
      {workflow.slug === 'automation' && (
        <p>
          Enter the steps in order, one per line. This private workspace routes cases for review without
          connecting external systems.
        </p>
      )}
      {workflow.slug === 'customer-acquisition' && (
        <p>
          Enter the offer first, then one approved detail per line and your HTTPS link. Name the approved
          channels in the final field.
        </p>
      )}
      {workflow.slug === 'digital-card' && (
        <p>Enter your name first, then email and phone on separate lines.</p>
      )}
      {workflow.slug === 'resources' && <p>Available in Preview — Weekly planner</p>}
      {workflow.requiredInputs.map((label, index) =>
        workflow.slug === 'websites' && index === 1 ? (
          <fieldset key={index}>
            <legend>Approved homepage copy</legend>
            {[
              'Who are you?',
              'Why do you do this work?',
              'Who do you serve?',
              'Why does it matter?',
              'What changes for your customer?',
            ].map((question, i) => (
              <label key={question} style={{ display: 'block', marginBottom: 16 }}>
                {question}
                <input
                  value={story[i]}
                  maxLength={350}
                  style={{ display: 'block', width: '100%', padding: 12 }}
                  onChange={(e) => {
                    const next = story.map((s, k) => (i === k ? e.target.value : s));
                    setStory(next);
                    setRequestId('');
                    setFiles([]);
                    setReference('');
                    setPath('');
                    setAnswers((previous) => ({
                      ...previous,
                      '1': next.every((s) => s.trim()) ? next.join('\n') : '',
                    }));
                  }}
                />
              </label>
            ))}
          </fieldset>
        ) : (
          <label key={index} style={{ display: 'block', marginBottom: 16 }}>
            {workflow.slug === 'websites'
              ? index === 0
                ? 'Business name and headline, one per line'
                : 'Client access button label'
              : label}
            <textarea
              value={answers[String(index)] || ''}
              maxLength={4000}
              onChange={(e) => {
                setRequestId('');
                setFiles([]);
                setReference('');
                setPath('');
                setAnswers((previous) => ({
                  ...previous,
                  [String(index)]: e.target.value,
                }));
              }}
              style={{ display: 'block', width: '100%', padding: 12 }}
            />
          </label>
        ),
      )}

      <button
        onClick={downloadBrief}
        disabled={workflow.requiredInputs.some((_, index) => !(answers[String(index)] || '').trim())}
      >
        Download project brief
      </button>

      <p role="status">{message}</p>
      <button
        onClick={submit}
        disabled={
          busy ||
          (!!artwork && !authorized) ||
          workflow.requiredInputs.some((_, index) => !(answers[String(index)] || '').trim())
        }
      >
        {busy ? 'Submitting...' : 'Submit project request'}
      </button>
      {reference && <button onClick={() => preview(reference)}>Refresh preview</button>}
      {path && (
        <p>
          <a href={path}>Open delivery after approval</a>
        </p>
      )}
      {files.length > 0 && (
        <>
          <h3>For review only</h3>
          <Files files={files} />
        </>
      )}
      <p>Preview request submission. No payment will be collected.</p>
    </section>
  );
}
