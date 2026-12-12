import assert from 'node:assert/strict';
import {isWelcomeSupportRequest,allowsWelcomeSupportUpdate,WELCOME_SUPPORT_REQUEST_TYPE} from '../lib/client-delivery/welcome-support-queue.mjs';
const support={requestType:WELCOME_SUPPORT_REQUEST_TYPE,title:'Welcome Kit support: access'};
const tests=[
()=>assert(isWelcomeSupportRequest(support)),
()=>assert(isWelcomeSupportRequest({requestType:'General Website Update',title:'Welcome Kit support: task-failed'})),
()=>assert(!isWelcomeSupportRequest({requestType:'General Website Update',title:'Website change'})),
()=>assert(!allowsWelcomeSupportUpdate(support,{markPublished:true,status:'Completed'})),
()=>assert(!allowsWelcomeSupportUpdate(support,{markScheduled:true,status:'Completed'})),
()=>assert(!allowsWelcomeSupportUpdate(support,{status:'Published'})),
()=>assert(!allowsWelcomeSupportUpdate(support,{status:'Scheduled'})),
()=>assert(!allowsWelcomeSupportUpdate(support,{status:'Completed',publishedBody:'x'})),
()=>assert(allowsWelcomeSupportUpdate(support,{status:'In Progress'})),
()=>assert(allowsWelcomeSupportUpdate(support,{status:'Completed'})),
()=>assert(allowsWelcomeSupportUpdate({requestType:'Social Post'},{markPublished:true}))
];for(const t of tests)t();
console.log('WELCOME SUPPORT NONPUBLICATION GATE PASS: '+tests.length+'/'+tests.length);
