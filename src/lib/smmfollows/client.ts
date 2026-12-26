import type { SmmProvider } from "@prisma/client";
import {
  getConfiguredSmmMode,
  getProviderApiKey,
  getProviderApiUrl,
  getProviderDisplayName,
  getProviderEnvKeyName,
  sanitizeMessage,
} from "@/lib/env";
import { DemoSmmProviderClient } from "./demo-provider";
import {
  SmmProviderError,
  type SmmAddOrderRequest,
  type SmmAddOrderResponse,
  type SmmBalanceResponse,
  type SmmCancelResultItem,
  type SmmMultiStatusResponse,
  type SmmOrderStatusItem,
  type SmmProviderClient,
  type SmmRefillResponse,
  type SmmRefillStatusResponse,
  type SmmServiceItem,
} from "./types";

export interface LiveClientOptions {
  provider?: SmmProvider;
  apiUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function classifyProviderError(rawError: string, providerLabel: string): SmmProviderError {
  const clean = sanitizeMessage(rawError);
  const lower = clean.toLowerCase();

  if (
    lower.includes("invalid api key") ||
    lower.includes("incorrect key") ||
    lower.includes("api key") ||
    lower.includes("unauthorized")
  ) {
    return new SmmProviderError(
      `${providerLabel} rejected the API key. Please verify your server environment variable.`,
      "INVALID_CREDENTIALS"
    );
  }

  if (
    lower.includes("not enough funds") ||
    lower.includes("insufficient") ||
    lower.includes("balance")
  ) {
    return new SmmProviderError(
      `Insufficient supplier balance on ${providerLabel} to fulfill this order.`,
      "INSUFFICIENT_BALANCE"
    );
  }

  if (
    lower.includes("incorrect service") ||
    lower.includes("service not found") ||
    lower.includes("service disabled") ||
    lower.includes("service unavailable")
  ) {
    return new SmmProviderError(
      `This service is currently unavailable on ${providerLabel}.`,
      "SERVICE_UNAVAILABLE"
    );
  }

  return new SmmProviderError(clean || `${providerLabel} returned an error.`, "PROVIDER_ERROR");
}

export class LiveSmmProviderClient implements SmmProviderClient {
  public readonly mode = "LIVE" as const;
  public readonly provider: SmmProvider;
  private readonly providerLabel: string;
  private readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options?: LiveClientOptions) {
    this.provider = options?.provider ?? "SMMGEN";
    this.providerLabel = getProviderDisplayName(this.provider);
    this.apiUrl = options?.apiUrl ?? getProviderApiUrl(this.provider);
    this.apiKey = (options?.apiKey ?? getProviderApiKey(this.provider)).trim();
    this.timeoutMs = options?.timeoutMs ?? 15000;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  private async postForm<T>(params: Record<string, string | number | undefined>): Promise<T> {
    if (!this.apiKey) {
      const envName = getProviderEnvKeyName(this.provider);
      throw new SmmProviderError(
        `${envName} is not configured on the server.`,
        "MISSING_API_KEY"
      );
    }

    // Server-side application/x-www-form-urlencoded POST with key & action in body
    const body = new URLSearchParams();
    body.set("key", this.apiKey);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        body.set(k, String(v));
      }
    }

    const maxGatewayRetries = 2;
    let attempt = 0;

    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      let response: Response;
      try {
        response = await this.fetchImpl(this.apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: body.toString(),
          signal: controller.signal,
          cache: "no-store",
        });
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof Error && err.name === "AbortError") {
          throw new SmmProviderError(
            `${this.providerLabel} request timed out before a response was received.`,
            "TIMEOUT",
            { isUncertain: true }
          );
        }
        throw new SmmProviderError(
          `Network error communicating with ${this.providerLabel}: ${sanitizeMessage(err)}`,
          "UNCERTAIN_RESPONSE",
          { isUncertain: true }
        );
      } finally {
        clearTimeout(timer);
      }

      let rawText: string;
      try {
        rawText = await response.text();
      } catch (err) {
        throw new SmmProviderError(
          `Failed to read ${this.providerLabel} response: ${sanitizeMessage(err)}`,
          "UNCERTAIN_RESPONSE",
          { isUncertain: true, httpStatus: response.status }
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Auto-retry transient gateway errors (HTTP 502/503) where the edge proxy
        // failed before returning JSON from the upstream panel.
        if (
          (response.status === 502 || response.status === 503) &&
          attempt < maxGatewayRetries
        ) {
          attempt += 1;
          await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
          continue;
        }
        throw new SmmProviderError(
          `${this.providerLabel} returned non-JSON response (HTTP ${response.status}).`,
          "UNCERTAIN_RESPONSE",
          { isUncertain: true, httpStatus: response.status }
        );
      }

      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        "error" in parsed &&
        typeof (parsed as { error?: unknown }).error === "string"
      ) {
        throw classifyProviderError((parsed as { error: string }).error, this.providerLabel);
      }

      if (!response.ok) {
        throw new SmmProviderError(
          `${this.providerLabel} returned HTTP ${response.status}.`,
          "PROVIDER_ERROR",
          { isUncertain: response.status >= 500, httpStatus: response.status }
        );
      }

      return parsed as T;
    }
  }

  async getServices(): Promise<SmmServiceItem[]> {
    const data = await this.postForm<unknown>({ action: "services" });
    if (!Array.isArray(data)) {
      throw new SmmProviderError(
        `Unexpected service list format from ${this.providerLabel}.`,
        "UNCERTAIN_RESPONSE"
      );
    }

    return data.map((item: Record<string, unknown>) => ({
      service: Number(item.service),
      name: String(item.name ?? ""),
      type: String(item.type ?? "Default"),
      category: String(item.category ?? "General"),
      rate: String(item.rate ?? "0"),
      min: String(item.min ?? "1"),
      max: String(item.max ?? "1000"),
      refill: Boolean(item.refill),
      cancel: Boolean(item.cancel),
    }));
  }

  async getBalance(): Promise<SmmBalanceResponse> {
    const data = await this.postForm<{ balance?: string | number; currency?: string }>({
      action: "balance",
    });
    if (data.balance === undefined || data.balance === null) {
      throw new SmmProviderError(
        `${this.providerLabel} balance response did not include a balance value.`,
        "UNCERTAIN_RESPONSE"
      );
    }
    return {
      balance: String(data.balance),
      currency: String(data.currency ?? "USD"),
    };
  }

  async addOrder(params: SmmAddOrderRequest): Promise<SmmAddOrderResponse> {
    const payload: Record<string, string | number | undefined> = {
      action: "add",
      service: params.service,
      link: params.link,
    };
    if (params.quantity !== undefined) {
      payload.quantity = params.quantity;
    }
    if (params.comments !== undefined) {
      payload.comments = params.comments;
    }

    const data = await this.postForm<{ order?: string | number }>(payload);
    if (data.order === undefined || data.order === null || String(data.order).trim() === "") {
      throw new SmmProviderError(
        `${this.providerLabel} did not return an order ID. Reconcile before retrying.`,
        "UNCERTAIN_RESPONSE",
        { isUncertain: true }
      );
    }
    return { order: String(data.order) };
  }

  async getOrderStatus(providerOrderId: string): Promise<SmmOrderStatusItem> {
    return this.postForm<SmmOrderStatusItem>({
      action: "status",
      order: providerOrderId,
    });
  }

  async getMultiOrderStatus(providerOrderIds: string[]): Promise<SmmMultiStatusResponse> {
    const unique = Array.from(new Set(providerOrderIds.filter(Boolean))).slice(0, 100);
    if (unique.length === 0) return {};
    if (unique.length === 1) {
      const single = await this.getOrderStatus(unique[0]);
      return { [unique[0]]: single };
    }
    return this.postForm<SmmMultiStatusResponse>({
      action: "status",
      orders: unique.join(","),
    });
  }

  async createRefill(providerOrderId: string): Promise<SmmRefillResponse> {
    const data = await this.postForm<{ refill?: string | number | { error?: string } }>({
      action: "refill",
      order: providerOrderId,
    });
    if (typeof data.refill === "object" && data.refill !== null && "error" in data.refill) {
      throw classifyProviderError(String(data.refill.error ?? "Refill rejected"), this.providerLabel);
    }
    if (!data.refill) {
      throw new SmmProviderError(`${this.providerLabel} did not return a refill ID.`, "PROVIDER_ERROR");
    }
    return { refill: String(data.refill) };
  }

  async getRefillStatus(refillId: string): Promise<SmmRefillStatusResponse> {
    const data = await this.postForm<{ status?: string | { error?: string } }>({
      action: "refill_status",
      refill: refillId,
    });
    if (typeof data.status === "object" && data.status !== null && "error" in data.status) {
      throw classifyProviderError(String(data.status.error ?? "Refill status error"), this.providerLabel);
    }
    return { status: String(data.status ?? "Unknown") };
  }

  async cancelOrders(providerOrderIds: string[]): Promise<SmmCancelResultItem[]> {
    const unique = Array.from(new Set(providerOrderIds.filter(Boolean))).slice(0, 100);
    if (unique.length === 0) return [];
    const data = await this.postForm<
      Array<{ order?: string | number; cancel?: number | { error?: string } }>
    >({
      action: "cancel",
      orders: unique.join(","),
    });

    if (!Array.isArray(data)) {
      throw new SmmProviderError("Unexpected cancel response format.", "UNCERTAIN_RESPONSE");
    }

    return data.map((row) => {
      const order = String(row.order ?? "");
      if (row.cancel === 1) {
        return { order, accepted: true };
      }
      if (typeof row.cancel === "object" && row.cancel !== null && "error" in row.cancel) {
        return {
          order,
          accepted: false,
          error: sanitizeMessage(row.cancel.error),
        };
      }
      return {
        order,
        accepted: false,
        error: "Cancellation request was not accepted by supplier.",
      };
    });
  }
}

export class LiveSmmGenClient extends LiveSmmProviderClient {
  constructor(options?: Omit<LiveClientOptions, "provider">) {
    super({ ...options, provider: "SMMGEN" });
  }
}

export class LiveSmmLargeClient extends LiveSmmProviderClient {
  constructor(options?: Omit<LiveClientOptions, "provider">) {
    super({ ...options, provider: "SMMLARGE" });
  }
}

export class LiveSmmFollowsClient extends LiveSmmProviderClient {
  constructor(options?: Omit<LiveClientOptions, "provider">) {
    super({ ...options, provider: "SMMFOLLOWS" });
  }
}

const demoClients: Record<SmmProvider, DemoSmmProviderClient> = {
  SMMGEN: new DemoSmmProviderClient("SMMGEN"),
  SMMLARGE: new DemoSmmProviderClient("SMMLARGE"),
  SMMFOLLOWS: new DemoSmmProviderClient("SMMFOLLOWS"),
};

export function getSmmProviderClient(
  provider: SmmProvider = "SMMGEN",
  forceMode?: "DEMO" | "LIVE"
): SmmProviderClient {
  const mode = forceMode ?? getConfiguredSmmMode();
  if (mode === "LIVE") {
    return new LiveSmmProviderClient({ provider });
  }
  return demoClients[provider];
}
