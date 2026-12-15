'use client';
import { useState } from 'react';
import Files, { type Output } from '@/app/ea-storefront/product/Files';
export default function ReviewFiles({ id }: { id: string }) {
  const [pack, setPack] = useState<{ files: Output[]; sha256: string; status: string; welcome: string }>();
  const [message, setMessage] = useState('');
  async function review(approve = false) {
    try {
      const response = await fetch(
        '/api/admin/factory/synthetic-projects/' + encodeURIComponent(id) + '/delivery',
        approve
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'approve', sha256: pack?.sha256 }),
            }
          : { cache: 'no-store' },
      );
      const { delivery, error } = await response.json();
      if (!response.ok) {
        setMessage(error || 'Approval unavailable');
        return;
      }
      const { documents } = JSON.parse(delivery.artifact);
      const files = JSON.parse(
        documents
          .filter((d: { key: string }) => d.key.startsWith('file-'))
          .map((d: { body: string }) => d.body)
          .join(''),
      );
      setPack({
        files,
        sha256: delivery.sha256,
        status: delivery.status,
        welcome: documents.find((d: { key: string }) => d.key === 'welcome').body,
      });
      setMessage(delivery.status);
    } catch {
      setMessage('Review unavailable. Reopen the project to retry.');
    }
  }
  return (
    <div>
      <button onClick={() => review()}>Review prepared files</button>
      <p role="status">{message}</p>
      {pack && (
        <>
          <Files files={pack.files} />
          <p>{pack.welcome}</p>
          {pack.status !== 'published' && (
            <button onClick={() => review(true)}>Approve these files and deliver in Preview</button>
          )}
        </>
      )}
    </div>
  );
}
