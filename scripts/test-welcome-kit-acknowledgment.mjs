import assert from 'node:assert/strict';
import {acknowledgmentIdentity,createAcknowledgment,validateAcknowledgment} from '../lib/client-delivery/welcome-kit-acknowledgment.mjs';
const a={organizationId:'recFictionalA',portalSlug:'fictional-a'},b={organizationId:'recFictionalB',portalSlug:'fictional-b'};
const guide={release:'release-a',approvedAt:'2026-12-12T00:00:00Z',solution:'Fictional A',guide:[{title:'Start'}]};
const email='viewer@example.invalid',at='2026-12-12T01:00:00Z';
const identity=acknowledgmentIdentity(a,'viewer',email,guide);
const receipt=createAcknowledgment(identity,identity.guideVersion,at);
const cases=[
()=>assert(validateAcknowledgment(receipt,identity)),
()=>assert.equal(identity.id,acknowledgmentIdentity(a,'viewer',email.toUpperCase(),guide).id),
()=>assert.notEqual(identity.id,acknowledgmentIdentity(b,'viewer',email,guide).id),
()=>assert.notEqual(identity.id,acknowledgmentIdentity(a,'owner',email,guide).id),
()=>assert.notEqual(identity.id,acknowledgmentIdentity(a,'viewer','other@example.invalid',guide).id),
()=>assert.notEqual(identity.id,acknowledgmentIdentity(a,'viewer',email,{...guide,solution:'New guide'}).id),
()=>assert.notEqual(identity.id,acknowledgmentIdentity(a,'viewer',email,{...guide,release:'release-b'}).id),
()=>assert(!validateAcknowledgment(receipt,acknowledgmentIdentity(b,'viewer',email,guide))),
()=>assert(!validateAcknowledgment({...receipt,state:'pending'},identity)),
()=>assert(!validateAcknowledgment({...receipt,acknowledgedAt:'invalid'},identity)),
()=>assert.throws(()=>createAcknowledgment(identity,'stale',at)),
()=>assert.throws(()=>acknowledgmentIdentity(a,'viewer','',guide)),
()=>assert.throws(()=>acknowledgmentIdentity(a,'viewer',email,null)),
()=>assert(!JSON.stringify(receipt).includes(email))
];
for(const c of cases)c();
console.log('WELCOME KIT ACKNOWLEDGMENT PASS: '+cases.length+'/'+cases.length);
