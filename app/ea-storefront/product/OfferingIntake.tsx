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
      <p>Preview intake. No order or payment will be submitted.</p>
    </section>
  );
}
