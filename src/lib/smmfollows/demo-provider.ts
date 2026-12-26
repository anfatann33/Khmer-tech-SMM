import type { SmmProvider } from "@prisma/client";
import type {
  SmmAddOrderRequest,
  SmmAddOrderResponse,
  SmmBalanceResponse,
  SmmCancelResultItem,
  SmmMultiStatusResponse,
  SmmOrderStatusItem,
  SmmProviderClient,
  SmmRefillResponse,
  SmmRefillStatusResponse,
  SmmServiceItem,
} from "./types";
import { SmmProviderError } from "./types";

export const DEMO_SERVICES: SmmServiceItem[] = [
  {
    service: 1001,
    name: "Instagram Followers [High Quality · 30D Refill]",
    type: "Default",
    category: "Instagram Followers",
    rate: "1.40",
    min: "50",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 1002,
    name: "Instagram Likes [Instant · Real Profiles]",
    type: "Default",
    category: "Instagram Likes",
    rate: "0.45",
    min: "20",
    max: "25000",
    refill: false,
    cancel: true,
  },
  {
    service: 1003,
    name: "Instagram Custom Comments [Manual Text]",
    type: "Custom Comments",
    category: "Instagram Comments",
    rate: "8.50",
    min: "5",
    max: "500",
    refill: false,
    cancel: false,
  },
  {
    service: 2001,
    name: "TikTok Followers [Fast Delivery · 30D Refill]",
    type: "Default",
    category: "TikTok Followers",
    rate: "2.10",
    min: "50",
    max: "30000",
    refill: true,
    cancel: true,
  },
  {
    service: 2002,
    name: "TikTok Video Views [Ultra Fast]",
    type: "Default",
    category: "TikTok Views",
    rate: "0.18",
    min: "100",
    max: "1000000",
    refill: false,
    cancel: false,
  },
  {
    service: 2003,
    name: "TikTok Starter Boost Package [1K Views + 100 Likes]",
    type: "Package",
    category: "TikTok Packages",
    rate: "1.25",
    min: "1",
    max: "1",
    refill: false,
    cancel: false,
  },
  {
    service: 3001,
    name: "Facebook Page Followers [Cambodia & Global · Refill]",
    type: "Default",
    category: "Facebook Page Followers",
    rate: "2.60",
    min: "100",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 3002,
    name: "Facebook Post Reactions [Mix Like & Love]",
    type: "Default",
    category: "Facebook Reactions",
    rate: "0.95",
    min: "50",
    max: "20000",
    refill: false,
    cancel: true,
  },
  {
    service: 4001,
    name: "YouTube Video Views [High Retention · 30D Refill]",
    type: "Default",
    category: "YouTube Views",
    rate: "1.90",
    min: "100",
    max: "100000",
    refill: true,
    cancel: true,
  },
  {
    service: 4002,
    name: "YouTube Custom Comments [Natural English / Khmer]",
    type: "Custom Comments",
    category: "YouTube Comments",
    rate: "12.00",
    min: "5",
    max: "200",
    refill: false,
    cancel: false,
  },
  {
    service: 5001,
    name: "Telegram Channel Members [Non-Drop · Refill]",
    type: "Default",
    category: "Telegram Members",
    rate: "1.75",
    min: "100",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 9001,
    name: "Instagram Auto-Likes Subscription [Unsupported Type Demo]",
    type: "Subscriptions",
    category: "Instagram Subscriptions",
    rate: "4.50",
    min: "50",
    max: "5000",
    refill: false,
    cancel: false,
  },
];

// SMMGen Demo Catalog intentionally shares numeric IDs like 1001 & 2001 with SMMFollows
// to verify composite (provider, providerServiceId) isolation!
export const DEMO_SMMGEN_SERVICES: SmmServiceItem[] = [
  {
    service: 1001,
    name: "SMMGen TikTok Followers [Ultra Stable · 30D Refill]",
    type: "Default",
    category: "TikTok Followers",
    rate: "1.65",
    min: "50",
    max: "100000",
    refill: true,
    cancel: true,
  },
  {
    service: 1002,
    name: "SMMGen Instagram Followers [Global · Instant]",
    type: "Default",
    category: "Instagram Followers",
    rate: "1.15",
    min: "50",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 2001,
    name: "SMMGen Facebook Page Likes & Followers [Refill]",
    type: "Default",
    category: "Facebook Page Followers",
    rate: "2.20",
    min: "100",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 2002,
    name: "SMMGen YouTube High-Retention Views [30D Refill]",
    type: "Default",
    category: "YouTube Views",
    rate: "1.70",
    min: "100",
    max: "200000",
    refill: true,
    cancel: false,
  },
  {
    service: 3001,
    name: "SMMGen Telegram Channel Members [Non-Drop]",
    type: "Default",
    category: "Telegram Members",
    rate: "1.45",
    min: "100",
    max: "100000",
    refill: true,
    cancel: true,
  },
  {
    service: 3002,
    name: "SMMGen Instagram Custom Comments",
    type: "Custom Comments",
    category: "Instagram Comments",
    rate: "7.20",
    min: "5",
    max: "500",
    refill: false,
    cancel: false,
  },
  {
    service: 3003,
    name: "SMMGen TikTok Starter Package [2K Views + 200 Likes]",
    type: "Package",
    category: "TikTok Packages",
    rate: "1.50",
    min: "1",
    max: "1",
    refill: false,
    cancel: false,
  },
  {
    service: 9002,
    name: "SMMGen Web Traffic [Unsupported Type Demo]",
    type: "Web Traffic",
    category: "Website Traffic",
    rate: "0.80",
    min: "100",
    max: "50000",
    refill: false,
    cancel: false,
  },
];

interface DemoOrderState {
  id: string;
  provider: SmmProvider;
  service: number;
  quantity: number;
  charge: string;
  startCount: number;
  refreshCount: number;
  cancelRequested: boolean;
  refillId?: string;
}

const demoOrders = new Map<string, DemoOrderState>();
let demoOrderCounter = 840001;
let demoRefillCounter = 51001;

function nextDemoStatus(state: DemoOrderState): SmmOrderStatusItem {
  state.refreshCount += 1;

  if (state.cancelRequested) {
    return {
      charge: "0.00000",
      start_count: String(state.startCount),
      status: "Canceled",
      remains: String(state.quantity),
      currency: "USD",
    };
  }

  if (state.refreshCount === 1) {
    const remains = Math.max(0, Math.round(state.quantity * 0.45));
    return {
      charge: state.charge,
      start_count: String(state.startCount),
      status: "In progress",
      remains: String(remains),
      currency: "USD",
    };
  }

  return {
    charge: state.charge,
    start_count: String(state.startCount),
    status: "Completed",
    remains: "0",
    currency: "USD",
  };
}

export const DEMO_SMMLARGE_SERVICES: SmmServiceItem[] = [
  {
    service: 1001,
    name: "SMMLarge TikTok Followers [Fast · 30D Refill]",
    type: "Default",
    category: "TikTok Followers",
    rate: "1.45",
    min: "50",
    max: "100000",
    refill: true,
    cancel: true,
  },
  {
    service: 1002,
    name: "SMMLarge Instagram Followers [Global · Instant]",
    type: "Default",
    category: "Instagram Followers",
    rate: "0.95",
    min: "50",
    max: "100000",
    refill: true,
    cancel: true,
  },
  {
    service: 2001,
    name: "SMMLarge Facebook Page Likes & Followers [Refill]",
    type: "Default",
    category: "Facebook Page Followers",
    rate: "1.85",
    min: "100",
    max: "50000",
    refill: true,
    cancel: true,
  },
  {
    service: 2002,
    name: "SMMLarge YouTube High-Retention Views [30D Refill]",
    type: "Default",
    category: "YouTube Views",
    rate: "1.50",
    min: "100",
    max: "200000",
    refill: true,
    cancel: false,
  },
  {
    service: 3001,
    name: "SMMLarge Telegram Channel Members [Non-Drop]",
    type: "Default",
    category: "Telegram Members",
    rate: "1.25",
    min: "100",
    max: "100000",
    refill: true,
    cancel: true,
  },
];

export class DemoSmmProviderClient implements SmmProviderClient {
  public readonly mode = "DEMO" as const;
  public readonly provider: SmmProvider;

  constructor(provider: SmmProvider = "SMMGEN") {
    this.provider = provider;
  }

  private catalog(): SmmServiceItem[] {
    if (this.provider === "SMMLARGE") return DEMO_SMMLARGE_SERVICES;
    if (this.provider === "SMMGEN") return DEMO_SMMGEN_SERVICES;
    return DEMO_SERVICES;
  }

  private key(orderId: string): string {
    return `${this.provider}:${orderId}`;
  }

  async getServices(): Promise<SmmServiceItem[]> {
    return this.catalog();
  }

  async getBalance(): Promise<SmmBalanceResponse> {
    const balance =
      this.provider === "SMMLARGE"
        ? "312.50000"
        : this.provider === "SMMGEN"
          ? "185.40000"
          : "248.75000";
    return {
      balance,
      currency: "USD",
    };
  }

  async addOrder(params: SmmAddOrderRequest): Promise<SmmAddOrderResponse> {
    if (!Number.isInteger(params.service) || params.service <= 0) {
      throw new SmmProviderError(
        `Invalid service ID #${params.service}.`,
        "SERVICE_UNAVAILABLE"
      );
    }

    const svc = this.catalog().find((s) => s.service === params.service);
    const qty = params.quantity ?? 1;
    const rate = svc ? Number(svc.rate) : 1.0;
    const charge =
      svc?.type === "Package" ? rate.toFixed(5) : ((rate * qty) / 1000).toFixed(5);

    const id = String(demoOrderCounter++);
    demoOrders.set(this.key(id), {
      id,
      provider: this.provider,
      service: params.service,
      quantity: qty,
      charge,
      startCount: 1200 + (demoOrderCounter % 900),
      refreshCount: 0,
      cancelRequested: false,
    });

    return { order: id };
  }

  async getOrderStatus(providerOrderId: string): Promise<SmmOrderStatusItem> {
    const existing = demoOrders.get(this.key(providerOrderId));
    if (!existing) {
      const seedState: DemoOrderState = {
        id: providerOrderId,
        provider: this.provider,
        service: 1001,
        quantity: 1000,
        charge: "1.40000",
        startCount: 1420,
        refreshCount: 0,
        cancelRequested: false,
      };
      demoOrders.set(this.key(providerOrderId), seedState);
      return nextDemoStatus(seedState);
    }
    return nextDemoStatus(existing);
  }

  async getMultiOrderStatus(providerOrderIds: string[]): Promise<SmmMultiStatusResponse> {
    const out: SmmMultiStatusResponse = {};
    for (const id of providerOrderIds.slice(0, 100)) {
      out[id] = await this.getOrderStatus(id);
    }
    return out;
  }

  async createRefill(providerOrderId: string): Promise<SmmRefillResponse> {
    const refillId = String(demoRefillCounter++);
    const existing = demoOrders.get(this.key(providerOrderId));
    if (existing) {
      existing.refillId = refillId;
    }
    return { refill: refillId };
  }

  async getRefillStatus(refillId: string): Promise<SmmRefillStatusResponse> {
    return { status: refillId ? "Completed" : "Pending" };
  }

  async cancelOrders(providerOrderIds: string[]): Promise<SmmCancelResultItem[]> {
    return providerOrderIds.slice(0, 100).map((id) => {
      const existing = demoOrders.get(this.key(id));
      if (existing) {
        existing.cancelRequested = true;
      } else {
        demoOrders.set(this.key(id), {
          id,
          provider: this.provider,
          service: 1001,
          quantity: 1000,
          charge: "0.00000",
          startCount: 1200,
          refreshCount: 0,
          cancelRequested: true,
        });
      }
      return { order: id, accepted: true };
    });
  }
}
