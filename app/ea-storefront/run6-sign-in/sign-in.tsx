'use client';
import { useState, type FormEvent } from 'react';
export default function SignIn() {
  const [step,setStep] = useState<'password'|'mfa'|'done'>('password');
  const [busy,setBusy] = useState(false), [message,setMessage] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || step === 'done') return;
    const form = new FormData(e.currentTarget);
    const body = step === 'password'
      ? { action: 'start', role: form.get('role'), email: form.get('email'), password: form.get('password') }
      : { action: 'verify', code: form.get('code') };
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/ea-storefront/run6-identity', { method:'POST', cache:'no-store',
        redirect:'error', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) { setMessage('Verification not confirmed (HTTP '+r.status+').'); return; }
      if (step === 'password' && d.requiresMfa === true) setStep('mfa');
      else if (step === 'mfa' && d.ok === true) setStep('done');
      else setMessage('Unexpected response.');
    } catch { setMessage('Verification unavailable.'); } finally { setBusy(false); }
  }
  return step === 'done' ? <section><p role="status">Synthetic identity verified. Independent signed test authorization is still required.</p>
    <a href="/api/ea-storefront/run6-identity">View safe identity fingerprint</a><p><a href="/ea-storefront/product/brand-identity/sandbox">Open sandbox checkout</a></p></section> :
    <form key={step} onSubmit={submit} style={{display:'grid',gap:12}}>
      {step==='password' ? <><label>Email <input name="email" type="email" autoComplete="username" required /></label>
      <label>Session purpose<select name="role" required defaultValue="reader"><option value="reader">Read-only verification</option><option value="writer">Payment operator</option></select></label>
      <label>Password <input name="password" type="password" autoComplete="current-password" required /></label></> :
      <label>Verification code <input name="code" autoComplete="one-time-code" required /></label>}
      <button disabled={busy} type="submit">{step==='password'?'Sign in':'Verify code'}</button><p role="status">{message}</p>
    </form>;
}
