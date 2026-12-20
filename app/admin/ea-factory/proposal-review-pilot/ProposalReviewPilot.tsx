'use client';

import { useEffect, useState } from 'react';

type Item = {
  offering:string; division:string; authoring:string; exception?:string; warnings:string[];
  allocation:{client:number;solution:number;investment:number};
  id: string; revision: string; state: string; receiptId?: string; mayReview: boolean; mayStage: boolean;
  sources:{need:string;ref:string;excerpt:string;permission:boolean}[];
  artifactSha256: string; proposalSha256: string; checks: string[]; clientWords: string; sourceRef: string;
  envelope: { to: string; subject: string; body: string; commercial: Record<string, string> };
};
const labels: Record<string,string> = {
  buyerOpening: 'The client leads unless a documented required order applies.',
  formalExceptionAccepted: 'I verified the required order against the RFP and all required sections are present.',
  sourceFidelity: 'The quotation matches the source.',
  needSolutionTraceability: 'The deliverable addresses the client’s stated need.',
  credibleOutcomes: 'The outcomes are supportable.',
  commercialClarity: 'Price, scope, exclusions, timing, and next step are clear.',
  mobileOrRequiredFormat: 'The proposal is readable in the required format.',
};
const endpoint = '/api/admin/proposal-review-pilot';

export default function ProposalReviewPilot() {
  const [scenario,setScenario]=useState('handoff');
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
      const command = kind === 'create' ? {action:kind,scenario} : {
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
    <label>Rehearsal scenario{' '}
      <select style={{maxWidth:'100%'}} value={scenario} onChange={event=>setScenario(event.target.value)} disabled={busy}>
        <option value="handoff">Website handoff</option><option value="qr">Digital card and QR</option>
        <option value="portal">Member self-service</option><option value="automation">Custom integration</option>
        <option value="academy">Academy</option><option value="amplifi">Amplifi</option>
        <option value="rfp">Formal RFP</option>
      </select>
    </label>{' '}
    <button disabled={!available||busy} onClick={()=>void action('create')}>Prepare example proposal</button>{' '}
    <button disabled={busy} onClick={()=>void refresh()}>Refresh</button>
    <p role="status">{message}</p>
    {rows.map(item=><article key={item.id} style={{ border:'1px solid #8898a8',borderRadius:12,overflowWrap:'anywhere',padding:16,marginBlock:16 }}>
      <h2>{item.envelope.subject}</h2>
      <p>{item.division} · {item.offering} · {item.authoring==='human'?'Human-authored':'Factory'}</p>
      {item.exception ? <p>Required order — {item.exception}</p> : <p>Client {item.allocation.client}% · Response {item.allocation.solution}% · Investment {item.allocation.investment}%. {item.warnings.length>0 && 'Review the emphasis against the 70/20/10 guide.'}</p>}<p>{item.state.replaceAll('_',' ')}</p>
      <details><summary>Review this exact proposal and its source</summary>
        <p>Test recipient: {item.envelope.to}</p>
        <p style={{ whiteSpace:'pre-wrap',overflowWrap:'anywhere' }}>{item.envelope.body}</p>
        {item.sources.map(source=><section key={source.need}>
          <h3>Evidence for {source.need}</h3>
          <p>{source.ref} · {source.permission?'Quotation permitted':'Paraphrase only'}</p>
          <p style={{whiteSpace:'pre-wrap'}}>{source.excerpt}</p>
        </section>)}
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
