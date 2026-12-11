import type { FulfillmentStatus, PaymentStatus } from "@prisma/client";
import {
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  AlertTriangle,
  PieChart,
  Hourglass,
  RotateCcw,
} from "lucide-react";

const paymentStyles: Record<PaymentStatus, { label: string; cls: string }> = {
  PENDING_REVIEW: {
    label: "Pending Review",
    cls: "bg-amber-100 text-amber-900 border-amber-300",
  },
  CONFIRMED: {
    label: "Paid",
    cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  REJECTED: {
    label: "Rejected",
    cls: "bg-rose-100 text-rose-900 border-rose-300",
  },
  REFUNDED: {
    label: "Refunded",
    cls: "bg-slate-200 text-slate-800 border-slate-300",
  },
};

const fulfillmentStyles: Record<
  FulfillmentStatus,
  { label: string; cls: string; icon: "clock" | "spin" | "check" | "partial" | "x" | "warn" | "hourglass" }
> = {
  AWAITING_PAYMENT: {
    label: "Awaiting Payment",
    cls: "bg-amber-500 text-white border-amber-600",
    icon: "clock",
  },
  READY_TO_SUBMIT: {
    label: "Queued",
    cls: "bg-sky-500 text-white border-sky-600",
    icon: "clock",
  },
  SUBMITTING: {
    label: "Submitting",
    cls: "bg-sky-600 text-white border-sky-700",
    icon: "spin",
  },
  PENDING: {
    label: "Pending",
    cls: "bg-amber-500 text-white border-amber-600",
    icon: "clock",
  },
  IN_PROGRESS: {
    label: "In progress",
    cls: "bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-700",
    icon: "hourglass",
  },
  PROCESSING: {
    label: "Processing",
    cls: "bg-blue-600 text-white border-blue-700",
    icon: "spin",
  },
  COMPLETED: {
    label: "Completed",
    cls: "bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-emerald-600",
    icon: "check",
  },
  PARTIAL: {
    label: "Partial",
    cls: "bg-orange-500 text-white border-orange-600",
    icon: "partial",
  },
  CANCEL_PENDING: {
    label: "Cancel Pending",
    cls: "bg-orange-600 text-white border-orange-700",
    icon: "clock",
  },
  CANCELED: {
    label: "Canceled",
    cls: "bg-rose-600 text-white border-rose-700",
    icon: "x",
  },
  FAILED: {
    label: "Failed",
    cls: "bg-rose-700 text-white border-rose-800",
    icon: "warn",
  },
  NEEDS_REVIEW: {
    label: "Needs Review",
    cls: "bg-rose-700 text-white border-rose-800",
    icon: "warn",
  },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const s = paymentStyles[status] ?? paymentStyles.PENDING_REVIEW;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${s.cls}`}
    >
      {status === "CONFIRMED" && <CheckCircle2 className="w-3 h-3" />}
      {status === "PENDING_REVIEW" && <Clock className="w-3 h-3" />}
      {status === "REFUNDED" && <RotateCcw className="w-3 h-3" />}
      {s.label}
    </span>
  );
}

export function FulfillmentStatusBadge({ status }: { status: FulfillmentStatus }) {
  const s = fulfillmentStyles[status] ?? fulfillmentStyles.PENDING;
  const renderIcon = () => {
    switch (s.icon) {
      case "check":
        return <CheckCircle2 className="w-3 h-3" />;
      case "spin":
        return <Loader2 className="w-3 h-3 animate-spin" />;
      case "hourglass":
        return <Hourglass className="w-3 h-3" />;
      case "partial":
        return <PieChart className="w-3 h-3" />;
      case "x":
        return <XCircle className="w-3 h-3" />;
      case "warn":
        return <AlertTriangle className="w-3 h-3" />;
      default:
        return <Clock className="w-3 h-3" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-bold border shadow-xs ${s.cls}`}
    >
      {renderIcon()}
      {s.label}
    </span>
  );
}
