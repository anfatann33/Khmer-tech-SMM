export interface SmmServiceItem {
  service: number;
  name: string;
  type: string;
  category: string;
  rate: string;
  min: string;
  max: string;
  refill: boolean;
  cancel: boolean;
}

export interface SmmBalanceResponse {
  balance: string;
  currency: string;
}

export interface SmmAddOrderRequest {
  service: number;
  link: string;
  quantity?: number;
  comments?: string;
}

export interface SmmAddOrderResponse {
  order: string;
}

export interface SmmOrderStatusItem {
  charge?: string;
  start_count?: string | number | null;
  status?: string;
  remains?: string | number | null;
  currency?: string;
  error?: string;
}

export type SmmMultiStatusResponse = Record<string, SmmOrderStatusItem>;

export interface SmmRefillResponse {
  refill: string;
}

export interface SmmRefillStatusResponse {
  status: string;
}

export interface SmmCancelResultItem {
  order: string;
  accepted: boolean;
  error?: string;
}

export type SmmErrorCode =
  | "INVALID_CREDENTIALS"
  | "INSUFFICIENT_BALANCE"
  | "SERVICE_UNAVAILABLE"
  | "PROVIDER_ERROR"
  | "TIMEOUT"
  | "UNCERTAIN_RESPONSE"
  | "MISSING_API_KEY";

export class SmmProviderError extends Error {
  public readonly code: SmmErrorCode;
  public readonly isUncertain: boolean;
  public readonly httpStatus?: number;

  constructor(
    message: string,
    code: SmmErrorCode,
    options?: { isUncertain?: boolean; httpStatus?: number }
  ) {
    super(message);
    this.name = "SmmProviderError";
    this.code = code;
    this.isUncertain = options?.isUncertain ?? false;
    this.httpStatus = options?.httpStatus;
  }
}

import type { SmmProvider } from "@prisma/client";

export interface SmmProviderClient {
  readonly provider: SmmProvider;
  readonly mode: "DEMO" | "LIVE";
  getServices(): Promise<SmmServiceItem[]>;
  getBalance(): Promise<SmmBalanceResponse>;
  addOrder(params: SmmAddOrderRequest): Promise<SmmAddOrderResponse>;
  getOrderStatus(providerOrderId: string): Promise<SmmOrderStatusItem>;
  getMultiOrderStatus(providerOrderIds: string[]): Promise<SmmMultiStatusResponse>;
  createRefill(providerOrderId: string): Promise<SmmRefillResponse>;
  getRefillStatus(refillId: string): Promise<SmmRefillStatusResponse>;
  cancelOrders(providerOrderIds: string[]): Promise<SmmCancelResultItem[]>;
}
