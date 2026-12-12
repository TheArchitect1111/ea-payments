import type {NativeScope} from './native-preview.mjs';
export const twinCityGolf:Readonly<{title:string;date:string;time:string;startsAt:string;venue:string;address:string;unitAmount:number;currency:string;teamSize:number}>;
export type GolfReport={version:number;teams:unknown[];roster:unknown[];unpaired:unknown[];unassignedTeams:number;paidParticipants:number;ready:boolean};
export function buildGolfRoster(state:unknown,scope:NativeScope,slots:{hole:number;label:string}[]):GolfReport;
export function golfRosterCsv(report:GolfReport):string;
export function golfPacketHtml(report:GolfReport,options?:{synthetic?:boolean}):string;
