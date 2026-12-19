'use client';
import { useEffect, useState } from 'react';
import { getStorefrontProduct } from '@/lib/ea-storefront/catalog';
type Row = {
  id: string;
  offering: string;
  status: string;
  dispatch_reference: string;
  dispatch_attempts: number;
};
export default function OrderLinks({ slug }: { slug: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/ea-storefront/orders', { signal: controller.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (data) => {
        if (!data || controller.signal.aborted) return;
        const orders: Row[] = data.orders;
        setRows(orders);
        for (const row of orders
          .filter((o) => o.status !== 'dispatched' && o.dispatch_attempts < 5)
          .slice(0, 5)) {
          const result = await fetch('/api/ea-storefront/orders/dispatch', {
            method: 'POST',
            body: JSON.stringify({ orderId: row.id }),
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
          });
          if (result.ok) {
            const receipt = await result.json();
            setRows((old) =>
              old.map((item) =>
                item.id === row.id
                  ? { ...item, status: 'dispatched', dispatch_reference: receipt.projectId }
                  : item,
              ),
            );
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug]);
  if (!rows.length) return null;
  return (
    <section>
      <h2>Storefront requests</h2>
      {rows.map((row) => (
        <article key={row.id} className="ep-module-card">
          <strong>{getStorefrontProduct(row.offering)?.title}</strong> · {row.id.slice(0, 8)}
          <p>
            <a href={'/ea-storefront/product/' + encodeURIComponent(row.offering)}>Review your request</a>
          </p>
          {row.status === 'dispatched' && row.dispatch_reference === 'proj-syn-' + row.id && (
            <a href={'/factory-preview/delivery/' + encodeURIComponent(slug) + '/' + row.dispatch_reference}>
              Open files after approval
            </a>
          )}
        </article>
      ))}
    </section>
  );
}
