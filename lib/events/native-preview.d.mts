export type NativeScope={tenantId:string;eventId:string};
export type NativeSummary={eventId:string;capacity:number;paid:number;held:number;waitlisted:number;refunds:number;notificationReview:number;providerAccepted:number;version:number};
export function previewScope(env?:Record<string,string|undefined>):NativeScope|null;
export function staffPreviewScope(actor:{organizationId?:string;role?:string;admitted:boolean},env?:Record<string,string|undefined>):NativeScope|null;
export function previewStore(scope:NativeScope,env?:Record<string,string|undefined>,fetcher?:typeof fetch):{read(scope:NativeScope):Promise<unknown>;compareAndSwap(scope:NativeScope,version:number,next:unknown):Promise<boolean>};
export function eventSummary(state:unknown,scope:NativeScope):NativeSummary;
export function previewMailSender(env?:Record<string,string|undefined>,fetcher?:typeof fetch):(message:{idempotencyKey:string;subject:string;text:string;to:string})=>Promise<{id:string}>;
