// Browser-safe, deterministic retrieval. Receives only the current approved client projection.
const stop=new Set(['how','do','i','we','a','an','the','and','or','to','my','our','is','are','can','where','what','why','from','with','on','in','of','for','it','me','get','does','this','that','please','help','need']);
const families=[['login','signin','access','authenticate'],['recover','reset','forgot','password'],['save','saved','saving','confirm','confirmation'],['download','export','offline'],['error','failed','failure','troubleshoot','troubleshooting'],['update','updates','maintenance']];
const words=s=>[...new Set(String(s??'').toLowerCase().replace(/sign[ -]in/g,'signin').replace(/log[ -]in/g,'login').match(/[a-z0-9]+/g)?.map(w=>families.find(f=>f.includes(w))?.[0]??w).filter(w=>w.length>1&&!stop.has(w))??[])];
export function searchApprovedGuide(guide,question){
 const q=words(question);
 if(!q.length||!Array.isArray(guide))return [];
 return guide.map((task,index)=>{
  const title=words(task.title),all=new Set([...title,...words(task.steps?.join(' ')),...words(task.expected)]);
  const hits=q.filter(w=>all.has(w)).length;
  return {task,index,hits,score:(hits+q.filter(w=>title.includes(w)).length*2)/q.length};
 }).filter(r=>r.hits>0).sort((a,b)=>b.score-a.score||a.index-b.index);
}
export function approvedGuideHelp(guide,question){
 if(typeof question!=='string'||!question.trim()||question.length>500)return {status:'unanswered',reason:'Enter a short task question.'};
 if(/\b(refund|chargeback|compromised|fraud|legal|complaint|data breach|delete account|failed payment|personal data)\b/i.test(question))return {status:'escalate',reason:'An account-specific or consequential issue needs authorized support.'};
 const q=words(question),matches=searchApprovedGuide(guide,question),best=matches[0];
 if(!best||best.hits<q.length||best.score<1.5||matches[1]&&matches[1].score===best.score)return {status:'unanswered',reason:'No unambiguous verified task matched. Search the guide or use the approved support channel.'};
 return {status:'guided',index:best.index,task:best.task};
}
