export const WELCOME_SUPPORT_REQUEST_TYPE='EA Welcome Kit Support';
export const WELCOME_SUPPORT_STATUSES=Object.freeze(['Pending Review','In Progress','Needs Additional Information','Completed']);
export function isWelcomeSupportRequest(record){
 return record?.requestType===WELCOME_SUPPORT_REQUEST_TYPE||typeof record?.title==='string'&&record.title.startsWith('Welcome Kit support: ');
}
export function allowsWelcomeSupportUpdate(record,body){
 if(!isWelcomeSupportRequest(record))return true;
 return !body.markPublished&&!body.markScheduled&&body.publishedBody===undefined&&WELCOME_SUPPORT_STATUSES.includes(body.status);
}
