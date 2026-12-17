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
  const [step, setStep] = useState(0);
  const questionCount = workflow.requiredInputs.length;
  const assetStep = questionCount;
  const reviewStep = questionCount + 1;
  const needsArtwork = ['invitations', 'celebration-kit', 'presentations', 'headshots', 'media-kit', 'memory-book'].includes(workflow.slug);
  const needsEventLink = ['invitations', 'celebration-kit'].includes(workflow.slug);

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
    if (busy || step !== reviewStep) return;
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
      className="ea-guided-intake"
    >
      <style>{`
        .ea-guided-intake button { min-height:44px; border-radius:12px; padding:10px 16px; cursor:pointer; border:1px solid #b6c8df; background:white; color:#142c4a; font-weight:650; }
        .ea-guided-intake button:disabled { opacity:.45; cursor:not-allowed; }
        .ea-guided-intake .primary { background:#1556af; color:white; border-color:#1556af; }
        .ea-guided-intake input:not([type=checkbox]), .ea-guided-intake textarea { max-width:100%; border:1px solid #b6c8df; border-radius:10px; padding:12px; font:inherit; }
        .ea-guided-intake textarea { min-height:110px; }
        .ea-guided-intake [hidden] { display:none !important; }
        .ea-guided-intake progress { width:100%; height:10px; accent-color:#1556af; }
        .ea-guided-intake .actions { display:flex; gap:12px; flex-wrap:wrap; margin-top:22px; }
        .ea-guided-intake .review-answer { white-space:pre-wrap; overflow-wrap:anywhere; }
      `}</style>
      <p style={{fontSize:13,letterSpacing:'.08em',textTransform:'uppercase',color:'#2c5180'}}>One guided journey. Built around you.</p>
      <h2>Let’s prepare your {workflow.title.toLowerCase()}.</h2>
      <p>Step {step + 1} of {reviewStep + 1} · {step === reviewStep ? 'Review and confirm' : step === assetStep ? 'Your materials' : 'Tell us what matters'}</p>
      <progress value={step + 1} max={reviewStep + 1} aria-label="Intake progress" />
      {['digital-card', 'customer-acquisition', 'resources'].includes(workflow.slug) && (
        <button onClick={openWorkspace}>Open existing EA workspace</button>
      )}
      <p>We’ll guide you through the information needed for your selected offering. No payment is taken in this preview.</p>
      <div hidden={step !== assetStep}>
        <h3>Add your materials</h3>
        <p>{needsArtwork ? 'An authorized image is required for this preview.' : 'An image is optional. You can continue without one.'} This preview accepts one PNG or JPEG. Other document and multi-file uploads are not enabled here.</p>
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
      </div>
      <div hidden={step >= questionCount}>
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
          <fieldset key={index} hidden={step !== index}>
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
          <div key={index} hidden={step !== index}><label style={{ display: 'block', marginBottom: 16 }}>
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
          </label></div>
        ),
      )}
      </div>
      {step === reviewStep && (
        <div>
          <h3>Review your project details</h3>
          <p>Make sure these are correct before you submit your request.</p>
          <dl>
            {workflow.requiredInputs.map((label,index) => <div key={label} style={{marginBottom:16}}><dt><strong>{label}</strong></dt><dd className="review-answer" style={{marginLeft:0}}>{answers[String(index)]}</dd></div>)}
          </dl>
          <p>Image: {artwork && authorized ? 'Authorized image attached' : 'No image attached'}</p>
          {needsEventLink && <p>Event link: {url}</p>}
        </div>
      )}
      <p role="status" aria-live="polite">{message}</p>
      <div className="actions">
        {step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
        {step < reviewStep && <button type="button" className="primary" disabled={busy || (step < questionCount ? !(answers[String(step)] || '').trim() : (needsArtwork && !artwork) || (!!artwork && !authorized) || (needsEventLink && (!url.startsWith('https://') || url.length > 200)))} onClick={() => { setStep(step + 1); setMessage(''); }}>{step === assetStep ? 'Review my details' : 'Continue'}</button>}
      </div>
      <div hidden={step !== reviewStep}>
      <button
        onClick={downloadBrief}
        disabled={workflow.requiredInputs.some((_, index) => !(answers[String(index)] || '').trim())}
      >
        Download project brief
      </button>

      <button
        onClick={submit}
        disabled={
          busy || step !== reviewStep || (needsArtwork && !artwork) || (needsEventLink && (!url.startsWith('https://') || url.length > 200)) ||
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
      <p>Preview request submission. A permitted EA account is required. No payment will be collected.</p>
      </div>
    </section>
  );
}
