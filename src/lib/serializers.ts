import type { Order, Service, StoreSettings } from "@prisma/client";
import { computeRetailUnitPrice } from "@/lib/pricing";
import { isOrderEligibleForCancel, isOrderEligibleForRefill } from "@/lib/fulfillment";
import { extractServiceSpecs, type ServiceSpecs } from "@/lib/service-description";

export interface PublicServiceDTO {
  id: string;
  serviceNumber: number;
  name: string;
  descriptionEn: string;
  descriptionKm: string;
  customNoteEn: string | null;
  customNoteKm: string | null;
  specs: ServiceSpecs;
  platform: string;
  category: string;
  type: string;
  pricingUnit: "PER_1000" | "PER_PACKAGE";
  retailUnitPrice: string;
  currency: string;
  minQuantity: number;
  maxQuantity: number;
  supportsRefill: boolean;
  supportsCancel: boolean;
}

/**
 * Serializes a Service for customer-facing responses.
 * Explicitly omits wholesale providerRate and internal supplier IDs.
 */
export function serializePublicService(
  service: Service,
  settings: Pick<StoreSettings, "defaultMarkupPercent" | "currency">
): PublicServiceDTO {
  const retail = computeRetailUnitPrice({
    providerRate: service.providerRate.toString(),
    defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
    customRetailPrice: service.customRetailPrice?.toString() ?? null,
  });

  const specs = extractServiceSpecs({
    providerName: service.customName || service.providerName,
    providerCategory: service.customCategory || service.providerCategory,
    type: service.type,
    supportsRefill: service.supportsRefill,
  });

  const defaultSummaryEn = `Start: ${specs.startEn} · Speed: ${specs.speedEn} · Refill: ${specs.refillEn}`;
  const defaultSummaryKm = `ចាប់ផ្តើម: ${specs.startKm} · ល្បឿន: ${specs.speedKm} · ធានា: ${specs.refillKm}`;

  return {
    id: service.id,
    serviceNumber: service.providerServiceId,
    name: service.customName || service.providerName,
    descriptionEn: service.customDescriptionEn || defaultSummaryEn,
    descriptionKm:
      service.customDescriptionKm || service.customDescriptionEn || defaultSummaryKm,
    customNoteEn: service.customDescriptionEn,
    customNoteKm: service.customDescriptionKm || service.customDescriptionEn,
    specs,
    platform: service.platform,
    category: service.customCategory || service.providerCategory,
    type: service.type,
    pricingUnit: service.pricingUnit,
    retailUnitPrice: retail.toFixed(4),
    currency: settings.currency,
    minQuantity: service.minQuantity,
    maxQuantity: service.maxQuantity,
    supportsRefill: service.supportsRefill,
    supportsCancel: service.supportsCancel,
  };
}

export interface CustomerOrderDTO {
  id: string;
  orderNumber: string;
  serviceId: string;
  serviceNumber: number | null;
  serviceName: string;
  serviceType: string;
  pricingUnit: "PER_1000" | "PER_PACKAGE";
  unitRetailPrice: string;
  retailTotal: string;
  currency: string;
  targetLink: string;
  quantity: number;
  commentsText: string | null;
  paymentStatus: Order["paymentStatus"];
  paymentMethod: string;
  paymentReference: string;
  paymentNotes: string | null;
  fulfillmentStatus: Order["fulfillmentStatus"];
  providerMode: Order["providerMode"];
  startCount: number | null;
  remains: number | null;
  deliveredCount: number | null;
  progressPercent: number | null;
  supportsRefill: boolean;
  supportsCancel: boolean;
  canRefill: boolean;
  canCancel: boolean;
  refillStatus: string | null;
  cancelStatus: Order["cancelStatus"];
  lastStatusSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Serializes an Order for customer-facing pages and APIs.
 * NEVER exposes wholesale prices, providerCharge, or supplier balance.
 * Computes progress ONLY when the provider returns usable numeric counts.
 */
export function serializeCustomerOrder(
  order: Order & { service?: { providerServiceId: number } | null }
): CustomerOrderDTO {
  let deliveredCount: number | null = null;
  let progressPercent: number | null = null;

  if (order.fulfillmentStatus === "COMPLETED") {
    deliveredCount = order.quantity;
    progressPercent = 100;
  } else if (
    order.fulfillmentStatus === "PARTIAL" &&
    order.remains !== null &&
    order.remains >= 0 &&
    order.quantity > 0 &&
    order.remains <= order.quantity
  ) {
    deliveredCount = Math.max(0, order.quantity - order.remains);
    progressPercent = Math.min(100, Math.round((deliveredCount / order.quantity) * 100));
  } else if (
    ["PENDING", "IN_PROGRESS", "PROCESSING", "CANCEL_PENDING"].includes(
      order.fulfillmentStatus
    ) &&
    order.remains !== null &&
    order.quantity > 0
  ) {
    // Suppliers like SMMGen often return remains="0" as a placeholder while still In progress
    // before delivery counts start. Match SMMGen's UI: show 0% delivered until remains > 0 or Completed.
    if (order.remains === 0) {
      deliveredCount = 0;
      progressPercent = 0;
    } else if (order.remains > 0 && order.remains <= order.quantity) {
      deliveredCount = Math.max(0, order.quantity - order.remains);
      progressPercent = Math.min(99, Math.round((deliveredCount / order.quantity) * 100));
    }
  }

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    serviceId: order.serviceId,
    serviceNumber: order.service?.providerServiceId ?? null,
    serviceName: order.serviceNameSnapshot,
    serviceType: order.serviceTypeSnapshot,
    pricingUnit: order.pricingUnitSnapshot,
    unitRetailPrice: order.unitRetailPriceSnapshot.toString(),
    retailTotal: order.retailTotal.toString(),
    currency: order.currency,
    targetLink: order.targetLink,
    quantity: order.quantity,
    commentsText: order.commentsText,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    paymentReference: order.paymentReference,
    paymentNotes: order.paymentNotes,
    fulfillmentStatus: order.fulfillmentStatus,
    providerMode: order.providerMode,
    startCount: order.startCount,
    remains: order.remains,
    deliveredCount,
    progressPercent,
    supportsRefill: order.supportsRefillSnapshot,
    supportsCancel: order.supportsCancelSnapshot,
    canRefill: isOrderEligibleForRefill(order),
    canCancel: isOrderEligibleForCancel(order),
    refillStatus: order.refillStatus,
    cancelStatus: order.cancelStatus,
    lastStatusSyncAt: order.lastStatusSyncAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}
