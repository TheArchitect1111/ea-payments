'use client';

import Link from 'next/link';
import {useEffect,useState} from 'react';

type Agreement = {
  id:string;
  project_id:string;
  document_type:string;
  document_version:string;
  signed_at:string|null;
};

export default function AgreementList() {
  const [items,setItems] = useState<Agreement[]>([]);
  const [message,setMessage] = useState('Loading agreements...');

  useEffect(() => {
    fetch('/api/trust/native-agreements',{cache:'no-store'})
      .then(async response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(data => {
        setItems(data.agreements);
        setMessage(data.agreements.length ? '' :
          'No agreements have been issued.');
      })
      .catch(() => setMessage('Agreement access unavailable.'));
  },[]);

  return (
    <main style={{maxWidth:900,margin:'auto',padding:24}}>
      <h1>Your agreements</h1>
      <p role="status">{message}</p>
      {items.map(item => (
        <article key={item.id} style={{
          padding:20,border:'1px solid #dce3ed',marginBottom:16
        }}>
          <h2>{item.document_type.toUpperCase()}</h2>
          <p>Version {item.document_version}</p>
          <p>{item.signed_at ? 'Signed' : 'Awaiting signature'}</p>
          <Link href={'/ea-storefront/agreement/'+item.id}>
            Review agreement
          </Link>
        </article>
      ))}
    </main>
  );
}
