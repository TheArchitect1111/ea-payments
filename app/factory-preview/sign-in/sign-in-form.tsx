'use client';

import { useState, type FormEvent } from 'react';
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const body = step === 'password'
        ? { action: 'start', realm, email: form.get('email'), password: form.get('password') }
        : { action: 'verify', code: form.get('code') };
      const response = await fetch('/api/factory-preview/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      if (step === 'password') {
        setStep('mfa');
      } else {
        setStep('signed-in');
        if (next) window.location.assign(next);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Preview sign-in failed.');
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
          <button type="submit" className="rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50" disabled={busy}>
            {step === 'password' ? 'Sign in' : 'Verify code'}
          </button>
        </form>
      )}
    </main>
  );
}
