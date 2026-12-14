import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints:['lib/amplifi-durable-draft.ts'],
  bundle:true,
  write:false,
  platform:'node',
  format:'esm',
  plugins:[{
    name:'isolated-storage',
    setup(b){
      b.onResolve({
        filter:/creative-studio\/(campaign-store|persistence|generate-assets)$/
      },a=>({path:a.path,namespace:'mock'}));

      b.onLoad({filter:/.*/,namespace:'mock'},a=>({
        contents:a.path.endsWith('campaign-store')
          ? `export async function saveCampaignDurably(c){
               globalThis.saved=structuredClone(c);
               return {campaign:c,durable:globalThis.durable};
             }`
          : a.path.endsWith('persistence')
          ? `export async function loadStudioRecordFromAirtable(){
               return globalThis.corrupt
                 ? {...globalThis.saved,organizationId:'wrong-tenant'}
                 : globalThis.saved;
             }`
          : 'export const GENERATION_VERSION=99;',
        loader:'js'
      }));
    }
  }]
});

const api=await import(
  'data:text/javascript;base64,'+
  Buffer.from(compiled.outputFiles[0].text).toString('base64')
);

globalThis.durable=true;
globalThis.corrupt=false;

const tenant={
  organizationId:'synthetic-org',
  portalSlug:'synthetic-portal'
};

const draft={
  title:'Synthetic campaign',
  architecture:{
    mode:'single',
    masterObjective:'Test campaign',
    audiences:[{name:'Synthetic audience',channels:['facebook']}],
    defaultCallToAction:{label:'Learn more'}
  },
  posts:Array.from({length:5},(_,i)=>({
    title:'Post '+i,
    caption:'Synthetic content',
    callToAction:'Learn more'
  }))
};

const receipt=await api.persistAmplifiDraft(draft,tenant);
assert.equal(receipt.durable,true);
assert.equal(globalThis.saved.assets.length,5);
console.log('DURABLE STORAGE CONTRACT: PASS');

assert.equal(globalThis.saved.organizationId,tenant.organizationId);
assert.equal(globalThis.saved.portalSlug,tenant.portalSlug);
console.log('TENANT ASSOCIATION: PASS');

assert.ok(globalThis.saved.assets.every(a=>
  a.status==='draft' &&
  a.approval.status==='not-requested'
));
console.log('APPROVAL PRESERVATION: PASS');

globalThis.durable=false;
await assert.rejects(()=>api.persistAmplifiDraft(draft,tenant));
console.log('FAILED SAVE REJECTION: PASS');

globalThis.durable=true;
globalThis.corrupt=true;
await assert.rejects(()=>api.persistAmplifiDraft(draft,tenant));
console.log('INCORRECT READ-BACK REJECTION: PASS');

console.log('DURABLE DRAFT UNIT VERIFICATION: PASS');
