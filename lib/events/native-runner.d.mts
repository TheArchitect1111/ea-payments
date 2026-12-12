import type {NativeScope} from './native-preview.mjs';
export function runnerAuthorized(header:string|null,env?:Record<string,string|undefined>):boolean;
export function previewAction(args:{scope:NativeScope;store:unknown;stripe?:unknown;send?:(message:{idempotencyKey:string;subject:string;text:string;to:string})=>Promise<{id:string}>;clock:()=>number;origin:string;input:unknown}):Promise<unknown>;
export function previewWebhook(args:{stripe:unknown;store:unknown;scope:NativeScope;rawBody:string;signature:string;signingSecret:string;clock:()=>number}):Promise<unknown>;
