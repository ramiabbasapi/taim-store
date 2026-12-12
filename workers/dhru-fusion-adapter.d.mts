export function dhruRequest(provider: any, action: string, parameters?: Record<string, unknown>): Promise<{ok:boolean;status:number|null;data:any;error:string|null;durationMs:number}>;
export function normalizeDhruServices(data: any): Array<Record<string, any>>;
export function executeDhruOrder(args: any): Promise<any>;
export function checkDhruOrder(args: any): Promise<any>;
