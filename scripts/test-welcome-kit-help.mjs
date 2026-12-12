import assert from 'node:assert/strict';
import {searchApprovedGuide,approvedGuideHelp} from '../lib/client-delivery/approved-guide-help.mjs';
const tasks=[
 {title:'Recover your password',route:'/portal/alpha/settings',steps:['Open account recovery.','Follow the recovery instructions.'],expected:'Account recovery screen opens.'},
 {title:'Download your user guide',route:'/portal/alpha/learning/welcome-kit/download',steps:['Select Download user guide.'],expected:'The guide downloads.'},
 {title:'Save a draft',route:'/portal/alpha/updates',steps:['Select Save.'],expected:'Saved confirmation appears.'}
];
const tests=[
 ()=>assert.equal(approvedGuideHelp(tasks,'How do I reset my password?').status,'guided'),
 ()=>assert.equal(approvedGuideHelp(tasks,'How do I reset my password?').task,tasks[0]),
 ()=>assert.equal(approvedGuideHelp(tasks,'download guide').task,tasks[1]),
 ()=>assert.equal(approvedGuideHelp(tasks,'save draft').task,tasks[2]),
 ()=>assert.equal(searchApprovedGuide(tasks,'offline')[0].task,tasks[1]),
 ()=>assert.equal(searchApprovedGuide(tasks,'unknown topic').length,0),
 ()=>assert.equal(approvedGuideHelp(tasks,'unknown topic').status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp(tasks,'refund').status,'escalate'),
 ()=>assert.equal(approvedGuideHelp(tasks,'my account is compromised').status,'escalate'),
 ()=>assert.equal(approvedGuideHelp(tasks,'download guide and wire money').status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp([...tasks,{...tasks[1],route:'/portal/alpha/resources'}],'download guide').status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp([], 'download guide').status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp(tasks,'').status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp(tasks,'x'.repeat(501)).status,'unanswered'),
 ()=>assert.equal(approvedGuideHelp(tasks,'download guide').task.route.startsWith('/portal/alpha/'),true)
];
for(const t of tests)t();
console.log('APPROVED GUIDE SEARCH AND ONE-STEP HELP PASS: '+tests.length+'/'+tests.length);
