import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { PHNOM_PENH_TIMEZONE } from "@/lib/datetime";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export interface AdminSalesPeriodSummary {
  ordersCount: number;
  unitsSold: number;
  retailTotal: string;
  wholesaleTotal: string;
  profitTotal: string;
  profitMarginPercent: string;
}

export interface AdminServiceSalesRow {
  serviceId: string;
  providerServiceId: number;
  serviceName: string;
  ordersCount: number;
  unitsSold: number;
  retailTotal: string;
  wholesaleTotal: string;
  profitTotal: string;
}

export interface AdminSalesDataset {
  allTime: AdminSalesPeriodSummary;
  today: AdminSalesPeriodSummary;
  thisMonth: AdminSalesPeriodSummary;
  byService: AdminServiceSalesRow[];
}

export interface AdminCustomerFundRow {
  id: string;
  name: string;
  email: string;
  walletBalance: string;
}

export interface AdminCustomerFundsSummary {
  totalBalance: string;
  fundedCustomersCount: number;
  totalCustomersCount: number;
  totalApprovedDeposits: string;
  customersWithBalance: AdminCustomerFundRow[];
}

export interface AdminSalesReport {
  currency: string;
  hasDemoOrders: boolean;
  liveOnly: AdminSalesDataset;
  allModes: AdminSalesDataset;
  customerFunds: AdminCustomerFundsSummary;
}

function getPhnomPenhDateParts(date: Date): { yearMonth: string; ymd: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PHNOM_PENH_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return {
    yearMonth: `${y}-${m}`,
    ymd: `${y}-${m}-${d}`,
  };
}

interface LightweightSaleOrder {
  serviceId: string;
  serviceNameSnapshot: string;
  quantity: number;
  retailTotal: Decimal.Value;
  estimatedWholesaleTotal: Decimal.Value;
  providerCharge: Decimal.Value | null;
  providerMode: "DEMO" | "LIVE";
  createdAt: Date;
  service: { providerServiceId: number };
}

function buildDataset(
  rows: LightweightSaleOrder[],
  todayYmd: string,
  thisMonthYm: string
): AdminSalesDataset {
  const emptyPeriod = () => ({
    ordersCount: 0,
    unitsSold: 0,
    retail: new Decimal(0),
    wholesale: new Decimal(0),
  });

  const allAcc = emptyPeriod();
  const todayAcc = emptyPeriod();
  const monthAcc = emptyPeriod();

  const serviceMap = new Map<
    string,
    {
      serviceId: string;
      providerServiceId: number;
      serviceName: string;
      ordersCount: number;
      unitsSold: number;
      retail: Decimal;
      wholesale: Decimal;
    }
  >();

  for (const row of rows) {
    const retail = new Decimal(row.retailTotal.toString());
    const wholesale = new Decimal(
      (row.providerCharge ?? row.estimatedWholesaleTotal).toString()
    );
    const { ymd, yearMonth } = getPhnomPenhDateParts(row.createdAt);

    allAcc.ordersCount += 1;
    allAcc.unitsSold += row.quantity;
    allAcc.retail = allAcc.retail.plus(retail);
    allAcc.wholesale = allAcc.wholesale.plus(wholesale);

    if (ymd === todayYmd) {
      todayAcc.ordersCount += 1;
      todayAcc.unitsSold += row.quantity;
      todayAcc.retail = todayAcc.retail.plus(retail);
      todayAcc.wholesale = todayAcc.wholesale.plus(wholesale);
    }

    if (yearMonth === thisMonthYm) {
      monthAcc.ordersCount += 1;
      monthAcc.unitsSold += row.quantity;
      monthAcc.retail = monthAcc.retail.plus(retail);
      monthAcc.wholesale = monthAcc.wholesale.plus(wholesale);
    }

    const existing = serviceMap.get(row.serviceId);
    if (existing) {
      existing.ordersCount += 1;
      existing.unitsSold += row.quantity;
      existing.retail = existing.retail.plus(retail);
      existing.wholesale = existing.wholesale.plus(wholesale);
    } else {
      serviceMap.set(row.serviceId, {
        serviceId: row.serviceId,
        providerServiceId: row.service.providerServiceId,
        serviceName: row.serviceNameSnapshot,
        ordersCount: 1,
        unitsSold: row.quantity,
        retail,
        wholesale,
      });
    }
  }

  const finalizePeriod = (acc: ReturnType<typeof emptyPeriod>): AdminSalesPeriodSummary => {
    const profit = acc.retail.minus(acc.wholesale);
    const margin = acc.retail.gt(0)
      ? profit.div(acc.retail).mul(100).toDecimalPlaces(1)
      : new Decimal(0);
    return {
      ordersCount: acc.ordersCount,
      unitsSold: acc.unitsSold,
      retailTotal: acc.retail.toFixed(4),
      wholesaleTotal: acc.wholesale.toFixed(4),
      profitTotal: profit.toFixed(4),
      profitMarginPercent: margin.toFixed(1),
    };
  };

  const byService: AdminServiceSalesRow[] = Array.from(serviceMap.values())
    .sort((a, b) => b.retail.cmp(a.retail) || b.ordersCount - a.ordersCount)
    .map((s) => ({
      serviceId: s.serviceId,
      providerServiceId: s.providerServiceId,
      serviceName: s.serviceName,
      ordersCount: s.ordersCount,
      unitsSold: s.unitsSold,
      retailTotal: s.retail.toFixed(4),
      wholesaleTotal: s.wholesale.toFixed(4),
      profitTotal: s.retail.minus(s.wholesale).toFixed(4),
    }));

  return {
    allTime: finalizePeriod(allAcc),
    today: finalizePeriod(todayAcc),
    thisMonth: finalizePeriod(monthAcc),
    byService,
  };
}

/**
 * Computes exact decimal totals across all confirmed, non-canceled orders
 * for the Admin Console (Total Service Sell, Total Retail, Total Wholesale, Profit).
 */
export async function getAdminSalesReport(currency = "USD"): Promise<AdminSalesReport> {
  const [orders, customers, approvedDeposits] = await Promise.all([
    prisma.order.findMany({
      where: {
        paymentStatus: "CONFIRMED",
        fulfillmentStatus: { not: "CANCELED" },
      },
      select: {
        serviceId: true,
        serviceNameSnapshot: true,
        quantity: true,
        retailTotal: true,
        estimatedWholesaleTotal: true,
        providerCharge: true,
        providerMode: true,
        createdAt: true,
        service: { select: { providerServiceId: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: "CUSTOMER" },
      select: {
        id: true,
        name: true,
        email: true,
        walletBalance: true,
      },
      orderBy: { walletBalance: "desc" },
    }),
    prisma.walletTopUp.aggregate({
      where: { status: "APPROVED" },
      _sum: { amount: true },
    }),
  ]);

  const { ymd: todayYmd, yearMonth: thisMonthYm } = getPhnomPenhDateParts(new Date());
  const liveRows = orders.filter((o) => o.providerMode === "LIVE");
  const hasDemoOrders = orders.some((o) => o.providerMode === "DEMO");

  let totalCustomerFunds = new Decimal(0);
  const customersWithBalance: AdminCustomerFundRow[] = [];
  for (const c of customers) {
    const bal = new Decimal(c.walletBalance.toString());
    totalCustomerFunds = totalCustomerFunds.plus(bal);
    if (bal.gt(0)) {
      customersWithBalance.push({
        id: c.id,
        name: c.name,
        email: c.email,
        walletBalance: bal.toFixed(4),
      });
    }
  }

  return {
    currency,
    hasDemoOrders,
    liveOnly: buildDataset(liveRows, todayYmd, thisMonthYm),
    allModes: buildDataset(orders, todayYmd, thisMonthYm),
    customerFunds: {
      totalBalance: totalCustomerFunds.toFixed(4),
      fundedCustomersCount: customersWithBalance.length,
      totalCustomersCount: customers.length,
      totalApprovedDeposits: new Decimal(
        approvedDeposits._sum.amount?.toString() ?? "0"
      ).toFixed(4),
      customersWithBalance,
    },
  };
}
