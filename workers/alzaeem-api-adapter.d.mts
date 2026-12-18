export function requestAlzaeemApi(provider: any, path: string, query?: Record<string, unknown>): Promise<{ response: Response; data: any; durationMs: number; queryKeys: string[] }>;
export function executeAlzaeemOrder(args: any): Promise<any>;
export function checkAlzaeemOrder(args: any): Promise<any>;
