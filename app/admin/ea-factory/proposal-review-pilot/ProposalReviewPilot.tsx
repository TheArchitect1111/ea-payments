'use client';

import { useEffect, useState } from 'react';

type Item = {
  id: string; revision: string; state: string; receiptId?: string; mayReview: boolean; mayStage: boolean;
  artifactSha256: string; proposalSha256: string; checks: string[]; clientWords: string; sourceRef: string;
  envelope: { to: string; subject: string; body: string; commercial: Record<string, string> };
};
const labels: Record<string,string> = {
  buyerOpening: 'The proposal starts with the client.',
  sourceFidelity: 'The quotation matches the source.',
  needSolutionTraceability: 'The deliverable addresses the client’s stated need.',
  credibleOutcomes: 'The outcomes are supportable.',
  commercialClarity: 'Price, scope, exclusions, timing, and next step are clear.',
  mobileOrRequiredFormat: 'The proposal is readable in the required format.',
};
const endpoint = '/api/admin/proposal-review-pilot';

export default function ProposalReviewPilot() {
  const [rows,setRows] = useState<Item[]>([]);
  const [checked,setChecked] = useState<Record<string,boolean>>({});
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [available,setAvailable] = useState(false);
  async function refresh() {
    try {
      const res=await fetch(endpoint,{cache:'no-store'});
      const data=await res.json();
      if (!res.ok) throw Error(data.error ?? 'Rehearsal not available');
      setRows(data.records);
      setAvailable(true);
      setMessage('');
    } catch (error) { setAvailable(false);setMessage(error instanceof Error ? error.message : 'Unable to load rehearsal.'); }
  }
  useEffect(()=>{void refresh();},[]);
  async function action(kind: 'create' | 'review' | 'stage', item?: Item) {
    if (busy) return;
    setBusy(true);setMessage('');
    try {
      const command = kind === 'create' ? {action:kind} : {
        action:kind,id:item?.id,artifactSha256:item?.artifactSha256,proposalSha256:item?.proposalSha256,
        ...(kind==='review'?{checks:Object.fromEntries((item?.checks??[]).map(key=>[key,checked[item?.id+':'+key]===true]))}:{}),
      };
      const res=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)});
      const data=await res.json();
      if (!res.ok) throw Error(data.error ?? 'Rehearsal command rejected');
      const record=data.record as Item;
      setRows(current=>[record,...current.filter(row=>row.id!==record.id)]);
      setMessage(kind==='stage'?'Receipt verified. Nothing was sent.':kind==='review'?'Rehearsal review recorded.':'Synthetic proposal prepared.');
    } catch(error) {setMessage(error instanceof Error ? error.message : 'Unable to complete the rehearsal action.');}
    finally {setBusy(false);}
  }

  return <section>
    <button disabled={!available||busy} onClick={()=>void action('create')}>Prepare example proposal</button>{' '}
    <button disabled={busy} onClick={()=>void refresh()}>Refresh</button>
    <p role="status">{message}</p>
    {rows.map(item=><article key={item.id} style={{ border:'1px solid #8898a8',borderRadius:12,padding:16,marginBlock:16 }}>
      <h2>{item.envelope.subject}</h2><p>{item.state.replaceAll('_',' ')}</p>
      <details><summary>Review this exact proposal and its source</summary>
        <p>Test recipient: {item.envelope.to}</p>
        <p style={{ whiteSpace:'pre-wrap',overflowWrap:'anywhere' }}>{item.envelope.body}</p>
        <dl>{Object.entries(item.envelope.commercial).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p>Fixture source: {item.sourceRef}</p>
        <p style={{whiteSpace:'pre-wrap'}}>{item.clientWords}</p>
        <p style={{overflowWrap:'anywhere'}}>Artifact: {item.artifactSha256}</p>
      </details>
      {item.mayReview && item.state==='PENDING_REVIEW' && <fieldset disabled={busy}>
        <legend>Independent review of this synthetic proposal</legend>
        {item.checks.map(key=><label key={key} style={{display:'block',marginBlock:8}}><input type="checkbox"
          checked={Boolean(checked[item.id+':'+key])} onChange={e=>setChecked(old=>({...old,[item.id+':'+key]:e.target.checked}))}/> {labels[key]??key}</label>)}
        <button disabled={!item.checks.every(key=>checked[item.id+':'+key])} onClick={()=>void action('review',item)}>Record rehearsal review</button>
      </fieldset>}
      {item.mayStage && item.state==='REVIEW_RECORDED' && <button disabled={busy} onClick={()=>void action('stage',item)}>Stage no-delivery receipt</button>}
      {item.receiptId && <p>Receipt: {item.receiptId}. Nothing was sent.</p>}
    </article>)}
  </section>;
}
