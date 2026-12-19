export interface AlzaeemApiProvider {
  base_url: string;
  secret_ref?: string | null;
  request_config?: Record<string, unknown> | null;
  adapter_code?: string | null;
}

export interface AlzaeemApiRequestResult {
  response: Response;
  data: any;
  durationMs: number;
  queryKeys: string[];
}

export function requestAlzaeemApi(
  provider: AlzaeemApiProvider,
  path: string,
  query?: Record<string, string | number | boolean | null | undefined>
): Promise<AlzaeemApiRequestResult>;

export function executeAlzaeemOrder(args: {
  provider: AlzaeemApiProvider;
  order: Record<string, any>;
  product: Record<string, any>;
  providerProduct: Record<string, any>;
  requestUuid: string;
}): Promise<Record<string, any>>;

export function checkAlzaeemOrder(args: {
  provider: AlzaeemApiProvider;
  externalRef?: string | number | null;
  requestUuid?: string | null;
}): Promise<Record<string, any>>;
