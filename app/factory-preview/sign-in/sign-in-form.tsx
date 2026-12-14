'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { FactoryPreviewRealm } from '@/lib/factory-preview-identity';

export default function PreviewSignIn({
  realm,
  next,
}: {
  realm: FactoryPreviewRealm;
  next?: string;
}) {
  const [step, setStep] = useState<'password' | 'mfa' | 'signed-in'>('password');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [checking, setChecking] = useState(Boolean(next));
  useEffect(() => {
    if (!next) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let active = true;
    fetch('/api/factory-preview/session', {
      cache: 'no-store', redirect: 'error', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const session = await response.json();
      if (active && session.realm === 'client' && typeof session.portalSlug === 'string' &&
          next.startsWith('/factory-preview/delivery/' + session.portalSlug + '/')) {
        window.location.replace(next);
      }
    }).catch(() => {}).finally(() => {
      clearTimeout(timer);
      if (active) setChecking(false);
    });
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [next]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const body = step === 'password'
        ? { action: 'start', realm, email: String(form.get('email') ?? '').trim(), password: form.get('password') }
        : { action: 'verify', code: String(form.get('code') ?? '').trim() };
      if (step === 'password' && next && /^\/factory-preview\/delivery\/ea-factory-preview-(alpha|beta)\/proj-syn-(alpha|beta)-bricks-20261212-e886edb4$/.test(next)) {
        const password = form.get('password');
        if (typeof password === 'string' && (password === form.get('email') || password.startsWith('https://ea-payments-') || password.includes('Paste into Password within 45 seconds'))) {
          setError('The password field contains an email, link or instruction. Clear it before continuing.');
          return;
        }
      }
      const response = await fetch('/api/factory-preview/session', {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        setError('Preview returned an unexpected page (HTTP ' + response.status + '). Check Preview access in this tab.');
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        const detail = response.status === 401
          ? (step === 'password' ? 'Email or password was rejected. No code was requested.' : 'The code was rejected or expired.')
          : response.status === 503 && result.error === 'Could not send the verification code.'
            ? 'Preview could not send the email. Check email delivery before trying again.'
            : 'Preview could not complete this step.';
        setError(detail + ' (HTTP ' + response.status + ')');
        return;
      }
      if (step === 'password' ? result.requiresMfa !== true : result.ok !== true) {
        setError('Preview did not confirm this step.'); return;
      }
      if (step === 'password') {
        setStep('mfa');
      } else {
        setStep('signed-in');
        if (next) window.location.assign(next);
      }
    } catch {
      setError('No usable response from Preview. Check this tab’s connection and access. Your credentials have not been confirmed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="mb-4 text-2xl font-semibold">EA Factory Preview {realm === 'admin' ? 'admin' : 'client'} sign-in</h1>
      {step === 'signed-in' ? <p role="status">Signed in.</p> : (
        <form key={step} onSubmit={submit} className="grid gap-4">
          {step === 'password' ? (
            <>
              <label>Email<input className="block w-full rounded border p-2" name="email" type="email" autoComplete="username" required /></label>
              <label>Password<input className="block w-full rounded border p-2" name="password" type="password" autoComplete="current-password" required /></label>
            </>
          ) : (
            <>
              <p>Enter the verification code sent to your inbox.</p>
              <label>Verification code<input className="block w-full rounded border p-2" name="code" type="text" autoComplete="one-time-code" required /></label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50" disabled={checking || busy}>
            {checking ? 'Checking session…' : busy ? 'Please wait…' : step === 'password' ? 'Sign in' : 'Verify code'}
          </button>
        </form>
      )}
    </main>
  );
}
