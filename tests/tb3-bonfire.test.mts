import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFileSync,unlinkSync} from 'node:fs';
import {createHmac} from 'node:crypto';
const state={rows:new Map<string,any>(),writes:new Map<string,number>(),entitlements:new Map<string,any>(),persist:true};
(globalThis as any).__bonfireTest=state;
const mocks:Record<string,string>={
 '@/lib/modules/tenant-install':"export async function loadTenantInstall(org){return {organizationId:org,portalSlug:'tarris',state:'installed',admitted:['billing','member','dashboard','reports']};}",
 '@/lib/entitlements':"export async function setModuleEnabled(org,kind){const s=globalThis.__bonfireTest,row={organizationId:org,moduleId:kind,status:'active'};s.entitlements.set(org+':'+kind,row);return row;}export async function listEntitlementsForOrg(org){return [...globalThis.__bonfireTest.entitlements.values()].filter(x=>x.organizationId===org);}",
 '@/lib/bricks/durable':`import {createHash} from 'node:crypto';
 export const brickHash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
 export async function readBrickRecord(t,id){const r=globalThis.__bonfireTest.rows.get(id);if(r&&(r.organizationId!==t.organizationId||r.portalSlug!==t.portalSlug))throw Error('tenant mismatch');return r?structuredClone(r):null;}
 export async function writeBrickRecord(t,id,row){const s=globalThis.__bonfireTest;if(!s.persist)throw Error('durable unavailable');if(row.organizationId!==t.organizationId||row.portalSlug!==t.portalSlug)throw Error('tenant mismatch');s.rows.set(id,structuredClone(row));s.writes.set(id,(s.writes.get(id)||0)+1);return row;}`
};
const built=await build({stdin:{contents:"export * from './lib/tb3/bonfire-ledger';export * from './lib/tb3/bonfire-csv';export {installCommerce} from './lib/bricks/commerce-family';",resolveDir:process.cwd()},
 bundle:true,platform:'node',format:'esm',packages:'external',write:false,plugins:[{name:'mock-durable',setup(p){
 p.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:undefined);
 p.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));
 }}]});
const file='tests/.tb3-bonfire-bundle.mjs';writeFileSync(file,built.outputFiles[0].text);const api=await import('../'+file);unlinkSync(file);
const tenant={organizationId:'recxUohHc16hPk1T3',portalSlug:'tarris'};
const order=(order_id:string)=>({order_id,product_id:'tb3-tee',product_name:'TB3 T-Shirt',
 amount_cents:100,currency:'usd',customer:{name:'Test Buyer',email:'buyer@example.com'},status:'paid'});
test('valid HMAC only, rejects malformed, wrong secret and unsigned input',()=>{
 const raw=JSON.stringify(order('order-1'));
 const secret='some-long-preview-secret';
 const sign=createHmac('sha256',secret).update(raw).digest('hex');
 assert.equal(api.bonfireSignatureValid(raw,sign,secret),true);
 assert.equal(api.bonfireSignatureValid(raw,sign+'00',secret),false);
 assert.equal(api.bonfireSignatureValid(raw,sign,'wrong'),false);
 assert.equal(api.bonfireSignatureValid(raw,null,secret),false);
});

test('TB3 rejects Bonfire ingestion without writes or entitlement changes',async()=>{
 state.rows.clear();
 state.writes.clear();
 state.entitlements.clear();
 await assert.rejects(
   api.ingestVerifiedBonfireOrder(order('order-1')),
   /Printful/
 );
 assert.equal(state.rows.size,0);
 assert.equal(state.writes.size,0);
 assert.equal(state.entitlements.size,0);
});

test('TB3 rejects Bonfire CSV imports without side effects',async()=>{
 const csv='Order ID,Product ID,Product,Amount,Customer,Email,Date\n'+
 'csv-order-1,tb3-tee,TB3 T-Shirt,1.00,Buyer,buyer@example.com,2026-10-11';
 await assert.rejects(api.importBonfireCsv(csv),/Printful/);
 assert.equal(state.rows.size,0);
 assert.equal(state.writes.size,0);
 assert.equal(state.entitlements.size,0);
});

test('seller CSV parser rejects malformed dates, unregistered amounts and quote escapes',()=>{
 assert.throws(()=>api.parseBonfireCsv('Order ID,Product\n1,test'),/Missing required/);
 const header='Order ID,Product ID,Product,Amount,Customer,Email,Date\n';
 assert.throws(()=>api.parseBonfireCsv(header+'bad,tb3-tee,Tee,-1.00,Buyer,b@example.com,2026-10-11'),/Amount/);
 assert.throws(()=>api.parseBonfireCsv(header+'bad,tb3-tee,Tee,1.00,Buyer,b@example.com,2026-99-11'),/Date/);
 const quote=api.parseBonfireCsv(header+'quoted,tb3-tee,"TB3, Red Tee",1.00,Buyer,b@example.com,2026-10-11');
 assert.equal(quote[0].order.product_name,'TB3, Red Tee');
});
