"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import { ShoppingCart, Wallet, ShieldCheck, AlertCircle, Search, X } from "lucide-react";
import type { PublicServiceDTO } from "@/lib/serializers";
import type { Locale } from "@/lib/i18n/dictionaries";
import { formatMoney, parseCustomComments } from "@/lib/pricing";
import { ServiceDescriptionBox } from "./ServiceDescriptionBox";
import {
  PlatformFilterGrid,
  matchesSelectedPlatform,
  type FilterPlatformKey,
} from "./PlatformFilterGrid";

interface NewOrderClientProps {
  services: PublicServiceDTO[];
  walletBalance: string;
  currency: string;
  paymentInstructions: string;
  locale: Locale;
}

function makeToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `new_${crypto.randomUUID()}`;
  }
  return `new_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function NewOrderClient({
  services,
  walletBalance,
  currency,
  paymentInstructions,
  locale,
}: NewOrderClientProps) {
  const router = useRouter();
  const tokenRef = useRef<string>(makeToken());

  const [platformFilter, setPlatformFilter] = useState<FilterPlatformKey>("ALL");

  const platformServices = useMemo(
    () => services.filter((s) => matchesSelectedPlatform(s, platformFilter)),
    [services, platformFilter]
  );

  const categories = useMemo(
    () => Array.from(new Set(platformServices.map((s) => s.category))).sort(),
    [platformServices]
  );

  const [category, setCategory] = useState(categories[0] ?? "");
  const [serviceSearch, setServiceSearch] = useState("");
  const activeCategory = categories.includes(category) ? category : (categories[0] ?? "");

  const categoryServices = useMemo(
    () => platformServices.filter((s) => !activeCategory || s.category === activeCategory),
    [platformServices, activeCategory]
  );

  const [serviceId, setServiceId] = useState(categoryServices[0]?.id ?? "");
  const selected =
    categoryServices.find((s) => s.id === serviceId) ?? categoryServices[0] ?? null;

  function handlePlatformSelect(nextPlatform: FilterPlatformKey) {
    setPlatformFilter(nextPlatform);
    const matching = services.filter((s) => matchesSelectedPlatform(s, nextPlatform));
    const nextCats = Array.from(new Set(matching.map((s) => s.category))).sort();
    const firstCat = nextCats[0] ?? "";
    setCategory(firstCat);
    const firstSvc = matching.find((s) => s.category === firstCat) ?? matching[0];
    if (firstSvc) {
      setServiceId(firstSvc.id);
      setQuantity(String(Math.max(firstSvc.minQuantity, 100)));
    }
  }

  const searchMatches = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return [];
    const qId = q.replace(/^#+/, "");
    const matches = services.filter((s) => {
      const idStr = String(s.serviceNumber);
      return (
        (qId.length > 0 && idStr.includes(qId)) ||
        `#${idStr}`.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q)
      );
    });
    if (qId && /^\d+$/.test(qId)) {
      matches.sort((a, b) => {
        const aExact = String(a.serviceNumber) === qId ? 0 : 1;
        const bExact = String(b.serviceNumber) === qId ? 0 : 1;
        return aExact - bExact;
      });
    }
    return matches.slice(0, 12);
  }, [services, serviceSearch]);

  function selectServiceFromSearch(svc: PublicServiceDTO) {
    setPlatformFilter("ALL");
    setCategory(svc.category);
    setServiceId(svc.id);
    setQuantity(String(Math.max(svc.minQuantity, 100)));
    setServiceSearch("");
  }

  function handleServiceSearchChange(val: string) {
    setServiceSearch(val);
    const qId = val.trim().replace(/^#+/, "");
    if (qId && /^\d+$/.test(qId)) {
      const exact = services.find((s) => String(s.serviceNumber) === qId);
      if (exact) {
        setPlatformFilter("ALL");
        setCategory(exact.category);
        setServiceId(exact.id);
        setQuantity(String(Math.max(exact.minQuantity, 100)));
      }
    }
  }

  const [targetLink, setTargetLink] = useState("");
  const [quantity, setQuantity] = useState("100");
  const [commentsText, setCommentsText] = useState("");
  const [paymentSource, setPaymentSource] = useState<"WALLET" | "MANUAL">(
    new Decimal(walletBalance).gt(0) ? "WALLET" : "MANUAL"
  );
  const [paymentMethod, setPaymentMethod] = useState("ABA Pay / KHQR");
  const [paymentReference, setPaymentReference] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const commentLines = useMemo(() => parseCustomComments(commentsText), [commentsText]);

  const effQty = useMemo(() => {
    if (!selected) return 0;
    if (selected.type === "Package") return 1;
    if (selected.type === "Custom Comments") return commentLines.length;
    const n = Number.parseInt(quantity, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [selected, commentLines.length, quantity]);

  const total = useMemo(() => {
    if (!selected) return new Decimal(0);
    const unit = new Decimal(selected.retailUnitPrice);
    if (selected.pricingUnit === "PER_PACKAGE") return unit.toDecimalPlaces(4);
    return unit.mul(effQty).div(1000).toDecimalPlaces(4);
  }, [selected, effQty]);

  const hasEnoughWallet = new Decimal(walletBalance).gte(total);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkoutToken: tokenRef.current,
          serviceId: selected.id,
          targetLink: targetLink.trim(),
          quantity: selected.type === "Default" ? Number.parseInt(quantity, 10) : effQty,
          commentsText: selected.type === "Custom Comments" ? commentsText : undefined,
          paymentSource,
          paymentMethod,
          paymentReference: paymentSource === "MANUAL" ? paymentReference.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not place order.");
        tokenRef.current = makeToken();
        return;
      }
      router.push(`/orders/${data.order.id}`);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          {locale === "km" ? "បញ្ជាទិញថ្មី" : "New Order"}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {locale === "km"
            ? "ជ្រើសរើសប្រភេទ និងសេវាកម្ម រួចបញ្ជូនការបញ្ជាទិញភ្លាមៗ។"
            : "Select a category and service, enter your link and quantity, and submit instantly."}
        </p>
      </div>

      {services.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No active services available right now.
        </div>
      ) : (
        <div className="space-y-4">
          <PlatformFilterGrid
            selected={platformFilter}
            onSelect={handlePlatformSelect}
            allLabel={locale === "km" ? "ទាំងអស់ (All)" : "Everythings"}
          />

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

          {/* Quick Search by Service ID or Name */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              {locale === "km"
                ? "ស្វែងរកតាមលេខ Service ID ឬឈ្មោះសេវាកម្ម"
                : "Search by Service ID or Name"}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={serviceSearch}
                onChange={(e) => handleServiceSearchChange(e.target.value)}
                placeholder={
                  locale === "km"
                    ? "វាយលេខ Service ID (ឧ. 7300 ឬ #7300) ឬឈ្មោះ..."
                    : "Type Service ID (e.g. 7300 or #7300) or service name..."
                }
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-teal-600 focus:outline-none"
              />
              {serviceSearch && (
                <button
                  type="button"
                  onClick={() => setServiceSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {serviceSearch.trim() !== "" && (
              <div className="rounded-xl border border-slate-200 bg-white shadow-sm max-h-60 overflow-y-auto divide-y divide-slate-100">
                {searchMatches.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-slate-500">
                    {locale === "km"
                      ? "រកមិនឃើញសេវាកម្មត្រូវនឹងលេខ ID ឬឈ្មោះនេះទេ។"
                      : "No service found matching that Service ID or name."}
                  </div>
                ) : (
                  searchMatches.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectServiceFromSearch(s)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-teal-50 transition flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-mono mr-1.5">
                            #{s.serviceNumber}
                          </span>
                          {s.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {s.category}
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-teal-700 shrink-0">
                        {formatMoney(s.retailUnitPrice, s.currency)}{" "}
                        {s.pricingUnit === "PER_PACKAGE" ? "/ pkg" : "/ 1k"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">Category</label>
            <select
              value={activeCategory}
              onChange={(e) => {
                const nextCat = e.target.value;
                setCategory(nextCat);
                const first = platformServices.find((s) => s.category === nextCat);
                if (first) {
                  setServiceId(first.id);
                  setQuantity(String(Math.max(first.minQuantity, 100)));
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:border-teal-600 focus:outline-none"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">Service</label>
            <select
              value={selected?.id ?? ""}
              onChange={(e) => {
                setServiceId(e.target.value);
                const found = categoryServices.find((s) => s.id === e.target.value);
                if (found) setQuantity(String(Math.max(found.minQuantity, 100)));
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:border-teal-600 focus:outline-none"
            >
              {categoryServices.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.serviceNumber} — {s.name} — {formatMoney(s.retailUnitPrice, s.currency)}{" "}
                  {s.pricingUnit === "PER_PACKAGE" ? "/ pkg" : "/ 1k"}
                </option>
              ))}
            </select>
          </div>

          {selected && (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">
                  #{selected.serviceNumber} · {selected.name}
                </div>
                <div className="text-slate-500">
                  Min: <strong>{selected.minQuantity.toLocaleString()}</strong> · Max:{" "}
                  <strong>{selected.maxQuantity.toLocaleString()}</strong> · Type:{" "}
                  <strong>{selected.type}</strong>
                </div>
              </div>
              <ServiceDescriptionBox
                specs={selected.specs}
                customNote={locale === "km" ? selected.customNoteKm : selected.customNoteEn}
                locale={locale}
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">Link *</label>
            <input
              type="url"
              required
              value={targetLink}
              onChange={(e) => setTargetLink(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          {selected?.type === "Default" && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Quantity * ({selected.minQuantity.toLocaleString()} –{" "}
                {selected.maxQuantity.toLocaleString()})
              </label>
              <input
                type="number"
                required
                min={selected.minQuantity}
                max={selected.maxQuantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          )}

          {selected?.type === "Custom Comments" && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Custom Comments (one per line) — Count: {commentLines.length}
              </label>
              <textarea
                required
                rows={4}
                value={commentsText}
                onChange={(e) => setCommentsText(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          )}

          {/* Payment Source Choice */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="text-sm font-bold text-slate-900">Payment Method</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentSource("WALLET")}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  paymentSource === "WALLET"
                    ? "border-teal-600 bg-teal-50/70"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                  <Wallet className="w-4 h-4 text-teal-700" />
                  Wallet Balance ({formatMoney(walletBalance, currency)})
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Instant approval & submission.{" "}
                  {!hasEnoughWallet && (
                    <Link href="/add-funds" className="text-teal-700 font-semibold underline">
                      Add funds
                    </Link>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentSource("MANUAL")}
                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                  paymentSource === "MANUAL"
                    ? "border-teal-600 bg-teal-50/70"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-teal-700" />
                  Manual KHQR / Bank Review
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Enter payment reference; admin approves & releases order.
                </div>
              </button>
            </div>

            {paymentSource === "MANUAL" && (
              <div className="space-y-3 pt-2">
                <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3 text-xs text-teal-950">
                  {paymentInstructions}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="ABA Pay / KHQR">ABA Pay / KHQR</option>
                    <option value="Wing Bank">Wing Bank</option>
                    <option value="ACLEDA Mobile">ACLEDA Mobile</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Transaction Reference (e.g. ABA-12345)"
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-300">Charge</span>
            <span className="text-2xl font-extrabold">{formatMoney(total, currency)}</span>
          </div>

          <button
            type="submit"
            disabled={submitting || !selected || (paymentSource === "WALLET" && !hasEnoughWallet)}
            className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4" />
            {submitting ? "Submitting..." : "Submit Order"}
          </button>
          </form>
        </div>
      )}
    </div>
  );
}
