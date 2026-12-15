'use client';

import {useState} from 'react';

type Workflow = {
  slug:string;
  title:string;
  engine:string;
  requiredInputs:string[];
  mode:string;
};

export default function OfferingIntake({
  workflow
}:{workflow:Workflow}) {
  const [answers,setAnswers] =
    useState<Record<string,string>>({});
  const [url,setUrl] = useState('');
  const [message,setMessage] = useState('');
  const [requestId,setRequestId] = useState('');
  const [busy,setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);

    const id = requestId || crypto.randomUUID();
    setRequestId(id);

    try {
      const response = await fetch('/api/ea-storefront/orders',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          slug:workflow.slug,
          requestId:id,
          answers:workflow.requiredInputs.map(
            (_,index)=>answers[String(index)]||''
          )
        })
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        setMessage(data.error || 'Submission unavailable.');
        return;
      }

      setMessage('Request received. Reference: '+data.order.id);

      if (['factory','design-studio'].includes(workflow.engine)) {
        const dispatched = await fetch(
          '/api/ea-storefront/orders/dispatch',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({orderId:data.order.id})
          }
        );

        const result = await dispatched.json();

        if (dispatched.ok && result.ok) {
          setMessage(
            'Request received. Production project created: '+result.projectId
          );
        } else {
          setMessage(
            'Request saved. Production dispatch pending. Reference: '+data.order.id
          );
        }
      }

    } catch {
      setMessage('Submission not confirmed. You may safely retry.');
    } finally {
      setBusy(false);
    }
  }

  async function openWorkspace() {
    try {
      const response = await fetch(
        '/api/ea-storefront/workspace',{cache:'no-store'}
      );
      const data = await response.json();

      const destination = workflow.slug === 'digital-card'
        ? data.digitalCard :
        workflow.slug === 'customer-acquisition'
          ? data.amplifi : data.resources;

      if (!response.ok || !destination) {
        setMessage(data.error || 'Workspace is not enabled.');
        return;
      }

      window.location.assign(destination);
    } catch {
      setMessage('Workspace unavailable.');
    }
  }

  function downloadBrief() {
    const brief = {
      offering:workflow.slug,
      title:workflow.title,
      engine:workflow.engine,
      inputs:workflow.requiredInputs.map((label,index)=>({
        label,
        value:answers[String(index)] || ''
      })),
      status:'customer-draft',
      paymentAuthorized:false,
      productionAuthorized:false
    };

    const objectUrl = URL.createObjectURL(
      new Blob([JSON.stringify(brief,null,2)],{
        type:'application/json'
      })
    );

    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'ea-'+workflow.slug+'-brief.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);

    setMessage('Your project brief has been downloaded. It has not been submitted or ordered.');
  }

  if (workflow.mode === 'instant') {
    return (
      <section style={{padding:24,background:'#f4f8ff',borderRadius:20}}>
        <h2>Create your free QR code</h2>
        <label>
          Website address
          <input type="url" value={url}
            placeholder="https://yourwebsite.com"
            onChange={e=>setUrl(e.target.value)}
            style={{display:'block',width:'100%',padding:14,margin:'12px 0'}}/>
        </label>
        <button disabled={!url.trim()} onClick={()=>{
          window.location.assign(
            '/api/ea-storefront/qr?format=png&url='+
            encodeURIComponent(url)
          );
        }}>Download PNG</button>
        {' '}
        <button disabled={!url.trim()} onClick={()=>{
          window.location.assign(
            '/api/ea-storefront/qr?format=svg&url='+
            encodeURIComponent(url)
          );
        }}>Download SVG</button>
        <p>No payment required.</p>
      </section>
    );
  }

  return (
    <section style={{
      padding:24,background:'#f4f8ff',
      borderRadius:20,marginTop:24
    }}>
      <h2>Prepare your project</h2>
      {['digital-card','customer-acquisition','resources'].includes(workflow.slug) &&
        <button onClick={openWorkspace}>
          Open existing EA workspace
        </button>
      }
      <p>Provide the information needed for your selected offering.</p>

      {workflow.requiredInputs.map((label,index)=>(
        <label key={index} style={{display:'block',marginBottom:16}}>
          {label}
          <textarea
            value={answers[String(index)]||''}
            maxLength={4000}
            onChange={e=>setAnswers(previous=>({
              ...previous,[String(index)]:e.target.value
            }))}
            style={{display:'block',width:'100%',padding:12}}
          />
        </label>
      ))}

      <button onClick={downloadBrief}
        disabled={workflow.requiredInputs.some((_,index)=>
          !(answers[String(index)]||'').trim()
        )}>
        Download project brief
      </button>

      <p role="status">{message}</p>
      <button onClick={submit}
        disabled={busy || workflow.requiredInputs.some(
          (_,index)=>!(answers[String(index)]||'').trim()
        )}>
        {busy?'Submitting...':'Submit project request'}
      </button>
      <p>Preview request submission. No payment will be collected.</p>
    </section>
  );
}
