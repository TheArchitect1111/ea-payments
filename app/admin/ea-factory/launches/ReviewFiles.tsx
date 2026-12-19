'use client';
import { useState } from 'react';
import Files, { type Output } from '@/app/ea-storefront/product/Files';
export default function ReviewFiles({ id }: { id: string }) {
  const [pack, setPack] = useState<{ files: Output[]; sha256: string; status: string; welcome: string }>();
  const [checked, setChecked] = useState('');
  const [message, setMessage] = useState('');
  async function review(approve = false) {
    try {
      const response = await fetch(
        '/api/admin/factory/synthetic-projects/' + encodeURIComponent(id) + '/delivery',
        approve
          ? {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-ea-reviewed-files': checked,
                ...(pack?.files.some((f) => f.name === 'portrait.jpg')
                  ? { 'x-ea-identity-verified': checked }
                  : {}),
              },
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
          <Files files={pack.files} released />
          <p>{pack.welcome}</p>
          {pack.status !== 'published' && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={checked === pack.sha256}
                  onChange={(e) => setChecked(e.target.checked ? pack.sha256 : '')}
                />{' '}
                I verified portrait identity and crop where applicable. I independently checked every file
                against the approved content, artwork, mobile, desktop and applicable print requirements.
              </label>
              <button disabled={checked !== pack.sha256} onClick={() => review(true)}>
                Approve these files and deliver in Preview
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
