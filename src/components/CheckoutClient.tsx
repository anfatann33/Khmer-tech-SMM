"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { ArrowLeft, ShieldCheck, CheckCircle2, AlertCircle } from "lucide-react";
import type { PublicServiceDTO } from "@/lib/serializers";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatMoney, parseCustomComments } from "@/lib/pricing";
import { ServiceDescriptionBox } from "./ServiceDescriptionBox";

interface CheckoutClientProps {
  service: PublicServiceDTO;
  paymentInstructions: string;
  isAuthenticated: boolean;
  locale: Locale;
  t: Dictionary;
}

function generateCheckoutToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function CheckoutClient({
  service,
  paymentInstructions,
  isAuthenticated,
  locale,
  t,
}: CheckoutClientProps) {
  const router = useRouter();
  const checkoutTokenRef = useRef<string>(generateCheckoutToken());

  const [targetLink, setTargetLink] = useState("");
  const [quantity, setQuantity] = useState<string>(
    service.type === "Package" ? "1" : String(Math.max(service.minQuantity, 100))
  );
  const [commentsText, setCommentsText] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("ABA Pay / KHQR");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const commentLines = useMemo(() => parseCustomComments(commentsText), [commentsText]);

  const effectiveQuantity = useMemo(() => {
    if (service.type === "Package") return 1;
    if (service.type === "Custom Comments") return commentLines.length;
    const n = Number.parseInt(quantity, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [service.type, commentLines.length, quantity]);

  const finalTotal = useMemo(() => {
    const unit = new Decimal(service.retailUnitPrice);
    if (service.pricingUnit === "PER_PACKAGE") {
      return unit.toDecimalPlaces(4);
    }
    return unit.mul(effectiveQuantity).div(1000).toDecimalPlaces(4);
  }, [service.retailUnitPrice, service.pricingUnit, effectiveQuantity]);

  const unitLabel =
    service.pricingUnit === "PER_PACKAGE" ? t.home.perPackage : t.home.per1000;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutToken: checkoutTokenRef.current,
          serviceId: service.id,
          targetLink: targetLink.trim(),
          quantity: service.type === "Default" ? Number.parseInt(quantity, 10) : effectiveQuantity,
          commentsText: service.type === "Custom Comments" ? commentsText : undefined,
          paymentMethod,
          paymentReference: paymentReference.trim(),
          paymentNotes: paymentNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit order.");
        return;
      }

      router.push(`/orders/${data.order.id}`);
      router.refresh();
    } catch {
      setError("Network error while submitting order.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-900"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.checkout.backToCatalog}
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Form */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-slate-900 text-white">
                #{service.serviceNumber}
              </span>
              <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-100">
                {service.platform} · {service.type}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
              {t.checkout.title}: {service.name}
            </h1>
            <div className="mt-4">
              <ServiceDescriptionBox
                specs={service.specs}
                customNote={locale === "km" ? service.customNoteKm : service.customNoteEn}
                locale={locale}
              />
            </div>
          </div>

          {!isAuthenticated ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">{t.checkout.loginRequired}</p>
              <Link
                href={`/login?callbackUrl=/checkout/${service.serviceNumber}`}
                className="inline-flex items-center px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800"
              >
                {t.checkout.signInToOrder}
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  {t.checkout.targetLink} *
                </label>
                <input
                  type="url"
                  required
                  value={targetLink}
                  onChange={(e) => setTargetLink(e.target.value)}
                  placeholder={t.checkout.targetLinkPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              {service.type === "Default" && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    {t.checkout.quantity} * ({service.minQuantity.toLocaleString()} –{" "}
                    {service.maxQuantity.toLocaleString()})
                  </label>
                  <input
                    type="number"
                    required
                    min={service.minQuantity}
                    max={service.maxQuantity}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              )}

              {service.type === "Package" && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700">
                  {t.checkout.packageFixedQty}
                </div>
              )}

              {service.type === "Custom Comments" && (
                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    {t.checkout.commentsLabel} * ({service.minQuantity} – {service.maxQuantity})
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={commentsText}
                    onChange={(e) => setCommentsText(e.target.value)}
                    placeholder={t.checkout.commentsPlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    {t.checkout.commentsCount}: <strong>{commentLines.length}</strong>
                  </p>
                </div>
              )}

              {/* Manual Payment Review Section */}
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                  <ShieldCheck className="w-5 h-5 text-teal-700" />
                  <span>{t.checkout.paymentSection}</span>
                </div>

                <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-4 text-sm text-teal-950 leading-relaxed">
                  {paymentInstructions}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      {t.checkout.paymentMethod}
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-teal-600 focus:outline-none"
                    >
                      <option value="ABA Pay / KHQR">ABA Pay / KHQR</option>
                      <option value="Wing Bank">Wing Bank</option>
                      <option value="ACLEDA Mobile">ACLEDA Mobile</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                      {t.checkout.paymentReference} *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder={t.checkout.paymentReferencePlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                    {t.checkout.paymentNotes}
                  </label>
                  <input
                    type="text"
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || effectiveQuantity < 1}
                className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? t.checkout.submitting : t.checkout.confirmOrder}
              </button>
            </form>
          )}
        </div>

        {/* Right: Order Summary */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs h-fit space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900">{t.checkout.orderSummary}</h2>

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Service #</span>
              <span className="font-mono font-bold text-slate-900">
                #{service.serviceNumber}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">{t.checkout.serviceDetails}</span>
              <span className="font-semibold text-slate-900 text-right">{service.name}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">{t.checkout.unitPrice}</span>
              <span className="font-semibold text-slate-900">
                {formatMoney(service.retailUnitPrice, service.currency)} ({unitLabel})
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">{t.checkout.quantity}</span>
              <span className="font-semibold text-slate-900">
                {effectiveQuantity.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-baseline justify-between">
            <span className="text-sm font-bold text-slate-700">{t.checkout.totalAmount}</span>
            <span className="text-2xl font-extrabold text-teal-700">
              {formatMoney(finalTotal, service.currency)}
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Price and currency ({service.currency}) are locked at checkout. Your order is saved
            immediately and released to fulfillment once payment is verified by our team.
          </p>
        </aside>
      </div>
    </div>
  );
}
