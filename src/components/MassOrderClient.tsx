"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { PackagePlus, AlertCircle, CheckCircle2 } from "lucide-react";
import type { PublicServiceDTO } from "@/lib/serializers";
import type { Locale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/pricing";

interface MassOrderClientProps {
  services: PublicServiceDTO[];
  walletBalance: string;
  currency: string;
  locale: Locale;
}

export function MassOrderClient({
  services,
  walletBalance,
  currency,
  locale,
}: MassOrderClientProps) {
  const router = useRouter();
  const tokenRef = useRef(`mass_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
  const [lines, setLines] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const byNum = useMemo(
    () => new Map(services.map((s) => [s.serviceNumber, s])),
    [services]
  );

  const preview = useMemo(() => {
    const raw = lines
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    let total = new Decimal(0);
    let validCount = 0;
    const issues: string[] = [];

    raw.forEach((line, idx) => {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length < 3) {
        issues.push(`Line ${idx + 1}: use format "service_id | link | quantity"`);
        return;
      }
      const svc = byNum.get(Number.parseInt(parts[0], 10));
      if (!svc) {
        issues.push(`Line ${idx + 1}: Service #${parts[0]} not found or inactive`);
        return;
      }
      const qty = svc.type === "Package" ? 1 : Number.parseInt(parts[2], 10);
      if (!Number.isInteger(qty) || qty < svc.minQuantity || qty > svc.maxQuantity) {
        issues.push(
          `Line ${idx + 1}: Qty must be ${svc.minQuantity}–${svc.maxQuantity}`
        );
        return;
      }
      const lineTotal =
        svc.pricingUnit === "PER_PACKAGE"
          ? new Decimal(svc.retailUnitPrice)
          : new Decimal(svc.retailUnitPrice).mul(qty).div(1000);
      total = total.plus(lineTotal.toDecimalPlaces(4));
      validCount += 1;
    });

    return { count: raw.length, validCount, total, issues };
  }, [lines, byNum]);

  const enoughWallet = new Decimal(walletBalance).gte(preview.total);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setResultMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders/mass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutToken: tokenRef.current,
          lines,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Mass order failed.");
        return;
      }
      setResultMsg(
        `Submitted ${data.count} orders! Total charged: ${formatMoney(data.totalCharged, data.currency)}.`
      );
      setLines("");
      tokenRef.current = `mass_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          {locale === "km" ? "បញ្ជាទិញច្រើន (Mass Order)" : "Mass Order"}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit up to 50 orders at once using your Wallet Balance ({formatMoney(walletBalance, currency)}).
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs space-y-5"
      >
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {resultMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm text-emerald-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {resultMsg}
            </span>
            <Link href="/orders" className="font-bold underline">
              View Orders
            </Link>
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1.5">
            One order per line in format: <code>service_id | link | quantity</code>
          </label>
          <textarea
            rows={8}
            required
            value={lines}
            onChange={(e) => setLines(e.target.value)}
            placeholder={
              services[0]
                ? `${services[0].serviceNumber} | https://instagram.com/username | ${Math.max(services[0].minQuantity, 100)}`
                : "1001 | https://instagram.com/username | 500"
            }
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-xs focus:border-teal-600 focus:outline-none"
          />
        </div>

        {preview.issues.length > 0 && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
            {preview.issues.slice(0, 5).map((issue, idx) => (
              <div key={idx}>• {issue}</div>
            ))}
          </div>
        )}

        <div className="rounded-xl bg-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            Valid lines: <strong>{preview.validCount}</strong> / {preview.count} · Wallet:{" "}
            <strong>{formatMoney(walletBalance, currency)}</strong>
          </div>
          <div className="text-xl font-extrabold">{formatMoney(preview.total, currency)}</div>
        </div>

        {!enoughWallet && preview.total.gt(0) && (
          <div className="text-xs text-rose-700 font-semibold">
            Insufficient wallet balance.{" "}
            <Link href="/add-funds" className="underline">
              Add funds here
            </Link>
            .
          </div>
        )}

        <button
          type="submit"
          disabled={
            submitting ||
            preview.count === 0 ||
            preview.issues.length > 0 ||
            !enoughWallet
          }
          className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <PackagePlus className="w-4 h-4" />
          {submitting ? "Submitting Mass Order..." : "Submit Mass Order"}
        </button>
      </form>
    </div>
  );
}
