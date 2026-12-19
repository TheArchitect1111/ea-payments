import {certificationScope} from './certification-scope.mjs';
// Signed-context adapter. A caller must provide the existing EA Factory transaction runner.
import {saveCard,publicCard} from './core.mjs';
const org='org_preview_ea-factory-synthetic';
function actorCheck(a){if(!(certificationScope()?.acceptsTenant(a?.tenantId)??(a?.tenantId===org))||typeof a.ownerId!=='string'||a.ownerId!==a.ownerId.toLowerCase()||!a.active||!a.admitted||!['staff','manager','admin','owner'].includes(a.role))throw Error('Preview actor denied');}
function fromRow(r){return r?{id:r.id,tenantId:r.organization_id,ownerId:r.owner_email,revision:r.revision,draft:r.draft,published:r.published}:null;}
function equal(a,b){if(a===b)return true;if(a==null||b==null||typeof a!=='object'||typeof b!=='object')return false;const ka=Object.keys(a).sort(),kb=Object.keys(b).sort();return ka.length===kb.length&&ka.every((k,i)=>k===kb[i]&&equal(a[k],b[k]));}
export function makeCardRepository(withSignedTransaction){
 if(typeof withSignedTransaction!=='function')throw Error('Factory signed transaction runner required');
 const columns='id,organization_id,owner_email,revision,draft,published';
 const run=(actor,work)=>{actorCheck(actor);return withSignedTransaction(actor,work);};
 async function current(actor){return run(actor,async db=>{const result=await db.query('select '+columns+' from ea_factory_preview.connect_cards where organization_id=$1 and owner_email=$2',[actor.tenantId,actor.ownerId]);return fromRow(result.rows[0]);});}
 async function mutate(actor,id,revision,action,input){
  if(certificationScope()&&action==='publish')throw Error('Private rehearsal only');
  return run(actor,async db=>{
   const readOwned=async(t,o,k)=>{if(t!==actor.tenantId||o!==actor.ownerId)throw Error('Actor mismatch');const res=await db.query('select '+columns+' from ea_factory_preview.connect_cards where organization_id=$1 and owner_email=$2 and id=$3',[t,o,k]);return fromRow(res.rows[0]);};
   const compareAndSwap=async(t,o,k,expected,next)=>{
    if(t!==actor.tenantId||o!==actor.ownerId||next.tenantId!==t||next.ownerId!==o||next.id!==k)throw Error('Actor mismatch');
    const params=[k,t,o,next.revision,JSON.stringify(next.draft),next.published===null?null:JSON.stringify(next.published)];
    const sql=expected===0?'insert into ea_factory_preview.connect_cards (id,organization_id,owner_email,revision,draft,published) values ($1,$2,$3,$4,$5::jsonb,$6::jsonb) on conflict do nothing':'update ea_factory_preview.connect_cards set revision=$4,draft=$5::jsonb,published=$6::jsonb where id=$1 and organization_id=$2 and owner_email=$3 and revision=$7';
    const res=await db.query(sql,expected===0?params:[...params,expected]);return res.rowCount===1;
   };
   // JSONB normalizes key order. Reorder read-back for the existing core's equality check, only after structural equality.
   let expectedRow;
   const store={transactional:true,readOwned:async(t,o,k)=>{const actual=await readOwned(t,o,k);return expectedRow&&equal(actual,expectedRow)?expectedRow:actual;},compareAndSwap:async(t,o,k,v,next)=>{const ok=await compareAndSwap(t,o,k,v,next);if(ok)expectedRow=next;return ok;}};
   const result=await saveCard(store,actor,id,revision,action,input);
   return result;
  });
 }
 return {current,mutate,publicProjection:publicCard};
}
