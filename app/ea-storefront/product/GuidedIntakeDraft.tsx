'use client';
import { useState } from 'react';
import ClientWordsFields from '@/app/portal/components/ClientWordsFields';
import { collectClientWords, type ClientWords } from '@/lib/discovery/client-words';
import { requirements, intakeRequirements, missingIntake, type IntakeAsset } from '@/lib/ea-storefront/intake-requirements';
type Draft={slug:string;answers:string[];assets:IntakeAsset[];permission:boolean;reviewed:boolean;proposalDiscovery?:ClientWords};
const endpoint='/api/ea-storefront/intake-draft';
const MAX=10;
const proofNames:Record<string,string>={'memory-book':'memory-book-proof.pdf','headshots':'headshots-proof.zip','websites':'website-proof.zip','digital-card':'digital-card-proof.zip'};
export default function GuidedIntakeDraft({slug,title}:{slug:string;title:string}){
 const spec=intakeRequirements(slug);
 const [answers,setAnswers]=useState<string[]>(()=>spec?.questions.map(()=> '')||[]);
 const [assets,setAssets]=useState<IntakeAsset[]>([]);
 const [permission,setPermission]=useState(false);
 const [category,setCategory]=useState<string>(spec?.assets[0]||'');
 const [step,setStep]=useState(0);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [clientWords,setClientWords]=useState<ClientWords>({});
 const [reviewed,setReviewed]=useState(false);
 const [checked,setChecked]=useState(false);
 const [aiConsent,setAiConsent]=useState(false);
 const [followups,setFollowups]=useState<string[]>([]);
 const [deleteConfirm,setDeleteConfirm]=useState(false);
 const [reuseSource,setReuseSource]=useState('');
 const [reuseDraft,setReuseDraft]=useState<Draft|null>(null);
 const [reuseIndex,setReuseIndex]=useState(0);
 if(!spec||slug==='qr')return null;
 const q=spec.questions.length,review=q+1;
 const missing=missingIntake(slug,answers,assets,permission);
 async function request(method:string,body?:BodyInit){
  const r=await fetch(endpoint+'?slug='+encodeURIComponent(slug),{method,body,headers:typeof body==='string'?{'Content-Type':'application/json'}:undefined,cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Request unavailable.');
  return data;
 }
 async function loadPrior(){
  if(!reuseSource||busy)return;
  setBusy(true);setMessage('');setReuseDraft(null);
  try{const r=await fetch(endpoint+'?slug='+encodeURIComponent(reuseSource),{cache:'no-store'});const data=await r.json();if(!r.ok)throw new Error(data.error||'Prior draft unavailable.');if(!data.draft){setMessage('No saved draft for that offering.');return}if(data.draft.slug!==reuseSource)throw new Error('Source scope mismatch.');setReuseDraft(data.draft as Draft);setReuseIndex(0);setMessage('Choose an answer you want to reuse. No files or answers are transferred automatically.')}catch(e){setMessage(e instanceof Error?e.message:'Prior draft unavailable.')}finally{setBusy(false)}
 }
 async function resume(){
  setBusy(true);setMessage('');
  try{
   const result=await request('GET');
   if(!result.draft){setMessage('There is no saved draft for this offering.');return}
   const d=result.draft as Draft;
   if(d.slug!==slug||d.answers.length!==q)throw new Error('Saved draft does not match this offering.');
   setAnswers(d.answers);setAssets(d.assets);setPermission(d.permission);setReviewed(d.reviewed);setClientWords(d.proposalDiscovery ?? {});
   setStep(0);setChecked(false);setMessage('Your private draft was restored.');
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to resume.')}finally{setBusy(false)}
 }
 async function save(confirm:boolean){
  setBusy(true);setMessage('');
  try{
   const proposalDiscovery=collectClientWords(key=>clientWords[key]);
   const d:Draft={slug,answers,assets,permission,reviewed:confirm,...(Object.keys(proposalDiscovery).length?{proposalDiscovery}:{})};
   const result=await request('PUT',JSON.stringify(d));
   setReviewed(Boolean(result.reviewed));
   setMessage(confirm&&result.reviewed?'Requirements reviewed and saved privately. Final manufacturing and publication remain disabled.':'Private draft saved. You can return to this offering later.');
  }catch(e){setMessage(e instanceof Error?e.message:'Draft not saved.')}finally{setBusy(false)}
 }
 async function upload(files:FileList|null){
  if(!files?.length||!permission||!category||busy)return;
  const selected=Array.from(files);
  if(assets.length+selected.length>MAX){setMessage('Choose no more than ten files total.');return}
  if(selected.some(f=>f.size<1||f.size>2*1024*1024)){setMessage('Each file must be 2 MB or smaller.');return}
  setBusy(true);setMessage('');setReviewed(false);setChecked(false);
  const next=[...assets];
  try{
   for(const file of selected){
    const slot=Array.from({length:MAX},(_,i)=>i).find(i=>!next.some(a=>a.slot===i));
    if(slot===undefined)throw new Error('No file slots remain.');
    const form=new FormData();form.set('slug',slug);form.set('slot',String(slot));form.set('category',category);form.set('authorized','true');form.set('file',file);
    const r=await request('POST',form);
    next.push(r.asset as IntakeAsset);setAssets([...next]);
   }
   setMessage('Files staged privately. Save your draft to preserve the manifest.');
  }catch(e){setMessage(e instanceof Error?e.message:'Upload not verified.')}finally{setBusy(false)}
 }
 async function downloadProof(){
  if(!reviewed||busy||!proofNames[slug])return;
  setBusy(true);setMessage('');
  try{
   const response=await fetch(endpoint+'?slug='+encodeURIComponent(slug)+'&proof=1',{cache:'no-store'});
   if(!response.ok){const d=await response.json();throw Error(d.error||'Proof unavailable.')}
   const type=slug==='memory-book'?'application/pdf':'application/zip';
   if(response.headers.get('content-type')!==type)throw Error('Unexpected proof format.');
   const href=URL.createObjectURL(await response.blob()),link=document.createElement('a');
   link.href=href;link.download=proofNames[slug];link.click();
   setTimeout(()=>URL.revokeObjectURL(href),1000);
   setMessage('Private proof downloaded. Review its quality before any approval. Nothing has been published.');
  }catch(e){setMessage(e instanceof Error?e.message:'Proof not available.')}finally{setBusy(false)}
 }
 async function reviewAI(){
  if(!aiConsent||busy)return;
  setBusy(true);setMessage('');setFollowups([]);
  try{const r=await request('PATCH',JSON.stringify({slug,answers,consent:true}));setFollowups(r.questions);setMessage(r.questions.length?'Review these suggested follow-up questions. Add answers to the relevant requirements.':'AI returned no suggested questions. Factory readiness still requires separate certification.')}catch(e){setMessage(e instanceof Error?e.message:'AI review unavailable.')}finally{setBusy(false)}
 }
 async function removeDraft(){
  if(!deleteConfirm||busy)return;
  setBusy(true);setMessage('');
  try{await request('DELETE');setAnswers(spec!.questions.map(()=>''));setAssets([]);setPermission(false);setClientWords({});setReviewed(false);setChecked(false);setFollowups([]);setAiConsent(false);setDeleteConfirm(false);setStep(0);setMessage('Private draft and its files were deleted.')}catch(e){setMessage(e instanceof Error?e.message:'Deletion not verified.')}finally{setBusy(false)}
 }
 function change(index:number,value:string){setAnswers(prev=>prev.map((x,i)=>i===index?value:x));setReviewed(false);setChecked(false);setFollowups([])}
 return <section aria-label="Detailed project intake" className="ea-detailed-intake" style={{background:'#f5f8fc',border:'1px solid #cfdeed',borderRadius:20,padding:'clamp(16px,4vw,28px)',marginTop:20}}>
 <style>{`
 .ea-detailed-intake button{min-height:44px;padding:10px 16px;border:1px solid #b6c8df;border-radius:10px;background:white;color:#142c4a;font-weight:650;cursor:pointer}
 .ea-detailed-intake button:disabled{opacity:.5;cursor:not-allowed}
 .ea-detailed-intake .primary{background:#1556af;color:white;border-color:#1556af}
 .ea-detailed-intake textarea,.ea-detailed-intake select{display:block;width:100%;padding:12px;border:1px solid #b6c8df;border-radius:10px;font:inherit;box-sizing:border-box}
 .ea-detailed-intake .actions{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}
 .ea-detailed-intake progress{width:100%;height:12px;accent-color:#1556af}
 .ea-detailed-intake dd{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 14px}
 `}</style>
 <p style={{fontSize:13,fontWeight:700,color:'#2c5180'}}>ONE GUIDED JOURNEY. BUILT AROUND YOU.</p>
 <h2>Tell us about your {title.toLowerCase()}.</h2>
 <p>Preview only. Use authorized test information. Your detailed draft is not a production order.</p>
 <div className="actions"><button disabled={busy} onClick={resume}>Resume saved draft</button><button disabled={busy||(!permission&&assets.length>0)} onClick={()=>save(false)}>Save my progress</button></div>
 <p>Step {step+1} of {review+1} · {step===q?'Add your materials':step===review?'Review your details':'Tell us what matters'}</p>
 <progress value={step+1} max={review+1} aria-label="Detailed intake progress"/>
 {step<q&&<label style={{display:'block',marginTop:20}}><strong>{spec.questions[step]}</strong>
 <p>Use clear details, exact wording, and any preferences. If something does not apply, explain why. Do not enter passwords or secret keys.</p>
 {slug==='memory-book'&&<p>{['Enter the title on the first line and a short introduction below.','Enter one filename | caption per line, using the exact filenames you plan to upload.','Enter every photo filename once, one per line, in page order. The private PDF has a cover and one page per photo.','Enter the exact dedication and closing message for your cover. The preview uses a classic warm-neutral layout.'][step]}</p>}
 {slug==='headshots'&&<p>{['Specify intended use and exact dimensions, for example: Profile portrait, 600 x 800.','For the identity-preserving preview, enter: Keep original wardrobe and background','For this preview, enter: Crop and light correction only'][step]}</p>}
 {slug==='websites'&&<p>{['Enter the business name, approved headline and short approved introduction on separate lines.','Enter each section heading followed by its approved copy. Separate sections with a blank line.','List each section heading once, in navigation order. On the final line, enter button label | https://destination.','Describe the requested domain and publishing preferences. This private proof does not publish anything.','For this static preview enter Static proof only on the first line. For each uploaded photo add a line: filename | descriptive alternative text. Forms and integrations require further verification.'][step]}</p>}
 {slug==='digital-card'&&<p>{['Enter display name, role and company on separate lines.','Enter Phone | number | public or private and Email | address | public or private on separate lines. Leave the value empty if not used.','Enter Website, LinkedIn, Instagram, Facebook or Other | HTTPS link | public or private on separate lines. Leave the value empty if not used.','For this preview enter Private proof only on the first line and your six-digit brand color (e.g. #163b59) on the second. A public card URL requires separate approval.'][step]}</p>}
 <textarea rows={5} maxLength={4000} value={answers[step]} onChange={e=>change(step,e.target.value)} disabled={busy}/></label>}
 {step<q&&<details style={{marginTop:16}}><summary>Reuse information from my own saved draft</summary><p>Only information you explicitly select will be copied to this question. Attached files are not transferred.</p><label>Previous offering<select value={reuseSource} disabled={busy} onChange={e=>{setReuseSource(e.target.value);setReuseDraft(null)}}><option value="">Select an offering</option>{Object.keys(requirements).filter(x=>x!==slug&&x!=='qr').map(x=><option key={x} value={x}>{x.replaceAll('-',' ')}</option>)}</select></label><div className="actions"><button disabled={busy||!reuseSource} onClick={loadPrior}>Load my saved draft</button></div>{reuseDraft&&<><label>Answer to reuse<select value={reuseIndex} onChange={e=>setReuseIndex(Number(e.target.value))}>{intakeRequirements(reuseDraft.slug)?.questions.map((x,i)=><option key={x} value={i}>{x}</option>)}</select></label><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{reuseDraft.answers[reuseIndex]}</p><button disabled={busy||!reuseDraft.answers[reuseIndex]?.trim()} onClick={()=>{change(step,reuseDraft.answers[reuseIndex]);setReuseDraft(null);setMessage('Selected answer copied. Review and edit it for this product.')}}>Use this answer in the current question</button></>}</details>}
 {step===q&&<div style={{marginTop:20}}><h3>Your materials</h3><p>{spec.minImages>0?`Please include at least ${spec.minImages} photograph(s).`:'Attach materials if they help explain your project.'} Up to ten PNG, JPEG, PDF, DOCX or text files, 2 MB each. These files are quarantined until the manufacturing integration is certified.</p>
 {spec.assets.length>0&&<><label><input type="checkbox" checked={permission} disabled={busy||assets.length>0} onChange={e=>{setPermission(e.target.checked);setReviewed(false);setChecked(false)}}/> I have permission to use these files.</label>
 <label style={{display:'block',marginTop:16}}>Material type<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>{spec.assets.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
 <label style={{display:'block',marginTop:16}}>Choose your files<input type="file" multiple accept="image/png,image/jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" disabled={!permission||busy||assets.length>=MAX} onChange={e=>{void upload(e.target.files);e.target.value=''}} style={{display:'block',maxWidth:'100%',marginTop:10}}/></label>
 <ul>{assets.map(a=><li key={a.slot}>{a.name} · {a.category} · {Math.ceil(a.size/1024)} KB</li>)}</ul>
 <p>Uploaded files remain private. To remove the saved draft and its staged files, use the deletion control below.</p>{proofNames[slug]&&<p>The manufacturing proof supports only the applicable photo and logo categories. Documents are not silently discarded; unsupported materials prevent proof generation.</p>}</>}
 </div>}
 {step===review&&<div style={{marginTop:20}}><h3>Review your requirements</h3><dl>{spec.questions.map((question,i)=><div key={question}><dt><strong>{question}</strong></dt><dd>{answers[i]||'Not provided'}</dd></div>)}</dl>
 <ClientWordsFields values={clientWords} disabled={busy} onChange={(key,value)=>{setClientWords(prev=>({...prev,[key]:value}));setReviewed(false);setChecked(false)}}/>
 <p>{assets.length} staged file(s).</p>
 {missing.length>0?<><h4>We still need a few details</h4><ul>{missing.map(x=><li key={x}>{x}</li>)}</ul></>:<p>Basic completeness checks passed. Factory readiness has not been verified.</p>}
 <label><input type="checkbox" checked={checked} disabled={busy||missing.length>0} onChange={e=>setChecked(e.target.checked)}/> I have reviewed and confirmed these details.</label>
 <div className="actions"><button className="primary" disabled={busy||!checked||missing.length>0} onClick={()=>save(true)}>Confirm and save requirements</button></div>
 {reviewed&&<><p>Your requirements were confirmed and saved. Production remains disabled.</p>{proofNames[slug]&&<div className="actions"><button disabled={busy} onClick={downloadProof}>Download private manufacturing proof</button></div>}</>}</div>}
 {step===review&&<div style={{borderTop:'1px solid #cfdeed',paddingTop:16}}><h4>Optional intelligent follow-up</h4><p>For test information only: this sends the written answers (not your attached files) to EA’s configured AI provider for a completeness review.</p><label><input type="checkbox" checked={aiConsent} disabled={busy} onChange={e=>setAiConsent(e.target.checked)}/> I authorize this AI review of my answers.</label><div className="actions"><button disabled={busy||!aiConsent} onClick={reviewAI}>Suggest follow-up questions</button></div>{followups.length>0&&<ul>{followups.map((x,i)=><li key={i}>{x}</li>)}</ul>}</div>}
 <p role="status" aria-live="polite">{message}</p>
 <div className="actions">{step>0&&<button disabled={busy} onClick={()=>setStep(step-1)}>Back</button>}
 {step<review&&<button className="primary" disabled={busy||(step<q&&answers[step].trim().length<3)} onClick={()=>setStep(step+1)}>{step===q?'Review details':'Continue'}</button>}</div>
 <details style={{marginTop:16}}><summary>Delete private draft and files</summary><p>Deletes this offering's saved draft and staged files for your account. This cannot be undone.</p><label><input type="checkbox" checked={deleteConfirm} disabled={busy} onChange={e=>setDeleteConfirm(e.target.checked)}/> Confirm deletion</label><div className="actions"><button disabled={busy||!deleteConfirm} onClick={removeDraft}>Delete this draft</button></div></details>
 </section>
}
