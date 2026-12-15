'use client';

import { useEffect, useState } from 'react';

type Agreement = {
  id: string;
  document_type: string;
  document_version: string;
  document_text: string;
  document_hash: string;
  signed_at: string | null;
};

export default function AgreementReview({id}:{id:string}) {
  const [agreement,setAgreement] = useState<Agreement|null>(null);
  const [name,setName] = useState('');
  const [consent,setConsent] = useState(false);
  const [message,setMessage] = useState('Loading agreement...');
  const [busy,setBusy] = useState(false);

  const endpoint = '/api/trust/native-agreements/' +
    encodeURIComponent(id);

  useEffect(() => {
    fetch(endpoint,{cache:'no-store'})
      .then(async response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(data => {
        setAgreement(data.agreement);
        setMessage('');
      })
      .catch(() => setMessage('Agreement unavailable.'));
  },[endpoint]);

  async function sign() {
    if (!agreement || !consent || busy ||
        name.trim().length < 2) return;

    setBusy(true);
    try {
      const response = await fetch(endpoint,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          signerName:name,
          documentHash:agreement.document_hash,
          consent:true
        })
      });

      const data = await response.json();

      if (!response.ok || !data.ok || !data.receipt?.signed_at)
        throw new Error();

      setAgreement({
        ...agreement,
        signed_at:data.receipt.signed_at
      });

      setMessage('Signature receipt recorded.');
    } catch {
      setMessage('Signature not confirmed. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{maxWidth:900,margin:'auto',padding:24}}>
      <h1>Review your agreement</h1>
      <p role="status">{message}</p>

      {agreement && <>
        <h2>
          {agreement.document_type.toUpperCase()}
          {' v'+agreement.document_version}
        </h2>

        <pre style={{
          whiteSpace:'pre-wrap',
          fontFamily:'inherit',
          lineHeight:1.7,
          padding:24,
          border:'1px solid #dce3ed'
        }}>
          {agreement.document_text}
        </pre>

        {agreement.signed_at ?
          <p>Signed: {agreement.signed_at}</p> :
          <>
            <label>
              Full legal name
              <input value={name}
                maxLength={200}
                onChange={e=>setName(e.target.value)}
                style={{display:'block',padding:12}}
              />
            </label>

            <label style={{display:'block',margin:'20px 0'}}>
              <input type="checkbox" checked={consent}
                onChange={e=>setConsent(e.target.checked)}
              />
              I have reviewed this agreement, consent to electronic
              signing, and confirm that I am authorized to execute it.
            </label>

            <button disabled={busy || !consent ||
                name.trim().length < 2}
              onClick={sign}>
              {busy?'Recording signature...':'Sign agreement'}
            </button>
          </>
        }
      </>}
    </main>
  );
}
