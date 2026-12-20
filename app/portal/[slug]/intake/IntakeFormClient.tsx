'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { AMANDA_PORTAL_FORMS } from '@/lib/amanda-catherine/config';
import ClientWordsFields from '@/app/portal/components/ClientWordsFields';
import { collectClientWords, type ClientWords } from '@/lib/discovery/client-words';
import type { CtpAssetManifestEntry } from '@/lib/ctp-asset-store';

type Props = {
  slug: string;
  kind: 'intake' | 'application';
  title: string;
  submitLabel: string;
  initialFormId?: string;
  program?: string;
};

export default function PortalFormClient({ slug, kind, title, submitLabel, initialFormId = '', program = '' }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [clientWords, setClientWords] = useState<ClientWords>({});
  const [notes, setNotes] = useState('');
  const [formId, setFormId] = useState(initialFormId);
  const [website, setWebsite] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState<Record<string, CtpAssetManifestEntry>>({});
  const [uploading, setUploading] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [confirmation, setConfirmation] = useState<{ title: string; nextStep: string } | null>(null);
  const isAmanda = slug.toLowerCase().startsWith('amanda-catherine');
  const formOptions = useMemo(
    () => AMANDA_PORTAL_FORMS.filter((form) => form.kind === kind),
    [kind],
  );
  const selectedForm = formOptions.find((form) => form.id === formId);

  async function uploadDocument(assetType: string, file: File) {
    setUploading(assetType);
    setError('');
    try {
      const form = new FormData();
      form.set('draftToken', `${slug}:${email || 'portal-user'}`);
      form.set('assetType', assetType);
      form.set('file', file);
      const res = await fetch('/api/ctp/assets', { method: 'POST', body: form });
      const data = (await res.json()) as { ok?: boolean; error?: string; asset?: CtpAssetManifestEntry };
      if (!res.ok || !data.ok || !data.asset) {
        setError(data.error || 'Upload failed.');
        return;
      }
      setUploads((current) => ({ ...current, [assetType]: data.asset! }));
    } catch {
      setError('Upload network error.');
    } finally {
      setUploading('');
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const proposalDiscovery = kind === 'intake' && !isAmanda ? collectClientWords(key => clientWords[key]) : {};
    try {
      const res = await fetch('/api/portal/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          kind,
          name,
          email,
          phone,
          notes,
          payload: {
            formId: selectedForm?.id,
            audience: selectedForm?.audience,
            ...(selectedForm?.id === 'partner-vendor-application' && program === 'lifeline' ? { program } : {}),
            answers,
            ...(Object.keys(proposalDiscovery).length ? { proposalDiscovery } : {}),
            assetUploads: uploads,
            onboardingStatus: 'confirmation-pending',
            website,
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; confirmation?: { title: string; nextStep: string } };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not submit — try again.');
        return;
      }
      setConfirmation(data.confirmation || null);
      setDone(true);
    } catch {
      setError('Network error — try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="ep-module-card">
        <p className="ep-module-card-title">{confirmation?.title || `${title} received`}</p>
        <p className="ep-module-card-note">
          Thank you. {confirmation?.nextStep || `Your team will follow up at ${email || 'the email you provided'}.`}
        </p>
        <p className="ep-module-card-note">Follow-up will be sent to {email || 'the email you provided'}.</p>
      </div>
    );
  }

  return (
    <form className="ep-module-card" onSubmit={onSubmit}>
      <p className="ep-module-card-title">{title}</p>
      {isAmanda ? (
        <label className="ep-form-field">
          <span>Choose the form that fits your next step</span>
          <select
            className="ep-input"
            value={formId}
            onChange={(e) => {
              setFormId(e.target.value);
              setAnswers({});
              setUploads({});
            }}
            required
          >
            <option value="">Select a form</option>
            {formOptions.map((form) => (
              <option key={form.id} value={form.id}>{form.title}</option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="ep-form-field">
        <span>Name</span>
        <input
          className="ep-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
        />
      </label>
      {selectedForm?.fields.map((field) => (
        <label key={field} className="ep-form-field">
          <span>{field.replaceAll('-', ' ')}</span>
          <textarea
            className="ep-input"
            rows={3}
            value={answers[field] || ''}
            onChange={(e) => setAnswers((current) => ({ ...current, [field]: e.target.value }))}
            required
          />
        </label>
      ))}
      {selectedForm?.uploads.map((assetType) => (
        <label key={assetType} className="ep-form-field">
          <span>{assetType.replaceAll('-', ' ')}</span>
          <input
            className="ep-input"
            type="file"
            accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt,video/mp4,video/quicktime"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadDocument(assetType, file);
            }}
            required={!uploads[assetType]}
            disabled={Boolean(uploading)}
          />
          {uploads[assetType] ? <small>{uploads[assetType].fileName} uploaded</small> : null}
        </label>
      ))}
      <label aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <span>Website</span>
        <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </label>
      <label className="ep-form-field">
        <span>Email</span>
        <input
          className="ep-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
        />
      </label>
      <label className="ep-form-field">
        <span>Phone (optional)</span>
        <input
          className="ep-input"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="tel"
        />
      </label>
      <label className="ep-form-field">
        <span>{kind === 'application' ? 'Why you are applying' : 'Goals or notes'}</span>
        <textarea
          className="ep-input"
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {kind === 'intake' && !isAmanda && <ClientWordsFields values={clientWords} disabled={busy} onChange={(key, value) => setClientWords(prev => ({ ...prev, [key]: value }))} />}
      {error ? <p className="ep-module-card-note" style={{ color: '#b42318' }}>{error}</p> : null}
      <p style={{ marginTop: 16 }}>
        <button type="submit" className="ep-btn" disabled={busy || Boolean(uploading)}>
          {uploading ? 'Uploading…' : busy ? 'Sending…' : submitLabel}
        </button>
      </p>
    </form>
  );
}
