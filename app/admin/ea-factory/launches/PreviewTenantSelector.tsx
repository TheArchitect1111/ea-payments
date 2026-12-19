'use client';

import { useState } from 'react';

export type PreviewTenantOption = {
  organizationId: string;
  name: string;
  portalSlug?: string;
};

export default function PreviewTenantSelector({
  tenants,
  selectedOrganizationId,
}: {
  tenants: PreviewTenantOption[];
  selectedOrganizationId?: string;
}) {
  const [selected, setSelected] = useState(
    selectedOrganizationId ?? tenants[0]?.organizationId ?? '',
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function selectTenant() {
    if (!selected) return;
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/factory-preview/tenant', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId: selected }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? 'Could not select the Preview tenant.');
        return;
      }
      window.location.reload();
    } catch {
      setError('Could not select the Preview tenant.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-wrap items-end gap-3 border border-neutral-200 bg-white p-4">
      <label className="min-w-64 flex-1 text-xs font-bold uppercase tracking-wider text-neutral-500">
        Preview tenant
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="mt-2 block w-full border border-neutral-200 bg-[#FAF8F3] px-3 py-2 text-sm font-medium normal-case tracking-normal text-neutral-800"
        >
          {tenants.map((tenant) => (
            <option key={tenant.organizationId} value={tenant.organizationId}>
              {tenant.name}{tenant.portalSlug ? ` — ${tenant.portalSlug}` : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={selectTenant}
        disabled={pending || !selected || selected === selectedOrganizationId}
        className="bg-[#1B2B4D] px-4 py-2 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
      >
        {pending ? 'Selecting...' : selectedOrganizationId ? 'Switch tenant' : 'Continue'}
      </button>
      {error ? <p role="alert" className="w-full text-sm font-semibold text-red-700">{error}</p> : null}
    </section>
  );
}
