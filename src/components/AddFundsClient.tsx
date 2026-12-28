"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Wallet,
  QrCode,
  Download,
  Sparkles,
  Clock,
  RefreshCw,
  Gift,
} from "lucide-react";
import type { Locale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";
import { computeDepositBonus, type DepositBonusTier } from "@/lib/deposit-bonus";

export interface TopUpRow {
  id: string;
  amount: string;
  bonusPercent?: string;
  bonusAmount?: string;
  creditedTotal?: string;
  currency: string;
  paymentMethod: string;
  paymentReference: string;
  notes: string | null;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  createdAt: string;
  reviewedAt: string | null;
}

interface GeneratedKhqr {
  isConfigured: boolean;
  autoVerifyEnabled?: boolean;
  topUpId?: string | null;
  qrDataUrl: string;
  billNumber: string;
  md5: string;
  amount: string;
  bonusPercent?: string;
  bonusAmount?: string;
  creditedTotal?: string;
  currency: string;
  merchantName: string;
  bakongAccountId: string;
  expiresAt?: string;
}

interface AddFundsClientProps {
  walletBalance: string;
  currency: string;
  depositBonusTiers: DepositBonusTier[];
  paymentInstructions: string;
  initialTopUps: TopUpRow[];
  locale: Locale;
}

const QUICK_AMOUNTS = ["5", "10", "25", "50", "100"];

export function AddFundsClient({
  walletBalance,
  currency,
  depositBonusTiers,
  paymentInstructions,
  initialTopUps,
  locale,
}: AddFundsClientProps) {
  const router = useRouter();
  const [currentBalance, setCurrentBalance] = useState(walletBalance);
  const [topUps, setTopUps] = useState<TopUpRow[]>(initialTopUps);
  const [amount, setAmount] = useState("10");
  const [paymentMethod, setPaymentMethod] = useState("KHQR (ABA / ACLEDA / Wing / Bakong)");
  const [paymentReference, setPaymentReference] = useState("");
  const [notes, setNotes] = useState("");
  const [khqr, setKhqr] = useState<GeneratedKhqr | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [autoCredited, setAutoCredited] = useState(false);
  const [pollErrorStop, setPollErrorStop] = useState(false);
  const [checkMessage, setCheckMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [generatingQr, setGeneratingQr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    setCurrentBalance(walletBalance);
  }, [walletBalance]);

  const bonusPreview = useMemo(() => {
    const parsed = Number.parseFloat(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return computeDepositBonus(parsed, depositBonusTiers);
  }, [amount, depositBonusTiers]);

  async function checkBakongPayment(
    topUpId: string,
    options?: { manual?: boolean }
  ): Promise<{ credited: boolean; status?: string; message?: string }> {
    setCheckingPayment(true);
    try {
      const res = await fetch("/api/wallet/khqr/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topUpId }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error || "Could not verify payment with Bakong.";
        setCheckMessage({ type: "error", text: msg });
        if (options?.manual) {
          setBanner({ type: "error", text: msg });
        }
        return { credited: false, status: "ERROR", message: msg };
      }

      if (data.status === "APPROVED" && data.paid) {
        setAutoCredited(true);
        setPollErrorStop(false);
        setCheckMessage(null);
        if (data.walletBalance) {
          setCurrentBalance(String(data.walletBalance));
        }
        setBanner({
          type: "ok",
          text: `Payment confirmed via Bakong! ${formatMoney(
            data.creditedAmount || amount,
            data.currency || currency
          )} has been added to your wallet automatically.`,
        });
        const listRes = await fetch("/api/wallet/topups");
        if (listRes.ok) {
          const listData = await listRes.json();
          setTopUps(listData.topUps);
          if (listData.walletBalance) {
            setCurrentBalance(String(listData.walletBalance));
          }
        }
        router.refresh();
        return { credited: true, status: "APPROVED" };
      }

      if (data.status === "ERROR" || data.status === "REJECTED") {
        const msg = data.message || "Bakong verification failed.";
        setPollErrorStop(true);
        setCheckMessage({ type: "error", text: msg });
        setBanner({ type: "error", text: msg });
        return { credited: false, status: data.status, message: msg };
      }

      const pendingMsg = data.message || "Waiting for payment...";
      setCheckMessage({ type: "info", text: pendingMsg });
      return { credited: false, status: "PENDING", message: pendingMsg };
    } catch {
      const msg = "Network error while checking Bakong payment status.";
      setCheckMessage({ type: "error", text: msg });
      return { credited: false, status: "ERROR", message: msg };
    } finally {
      setCheckingPayment(false);
    }
  }

  useEffect(() => {
    if (!khqr?.expiresAt) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(khqr.expiresAt!).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [khqr]);

  // Automatic 5-second Bakong payment polling while QR is active
  useEffect(() => {
    if (
      !khqr?.autoVerifyEnabled ||
      !khqr.topUpId ||
      autoCredited ||
      pollErrorStop ||
      secondsLeft <= 0
    ) {
      return;
    }
    const id = khqr.topUpId;
    const poll = setInterval(() => {
      void checkBakongPayment(id);
    }, 5000);
    return () => clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khqr?.topUpId, khqr?.autoVerifyEnabled, autoCredited, pollErrorStop, secondsLeft > 0]);

  const formattedCountdown = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(
    secondsLeft % 60
  ).padStart(2, "0")}`;

  async function handleGenerateKhqr() {
    setBanner(null);
    setCheckMessage(null);
    setPollErrorStop(false);
    setGeneratingQr(true);
    try {
      const res = await fetch("/api/wallet/khqr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not generate KHQR." });
        return;
      }
      setKhqr(data);
      setAutoCredited(false);
      setPaymentMethod("KHQR (ABA / ACLEDA / Wing / Bakong)");
      if (!paymentReference) {
        setPaymentReference(data.billNumber);
      }
    } finally {
      setGeneratingQr(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setBanner(null);
    setSubmitting(true);
    try {
      // If a Bakong-tracked KHQR is already active, verify it directly instead of creating a duplicate manual row
      if (khqr?.autoVerifyEnabled && khqr.topUpId) {
        if (autoCredited) {
          setBanner({
            type: "ok",
            text: "This KHQR payment was already verified and credited to your wallet.",
          });
          return;
        }
        const check = await checkBakongPayment(khqr.topUpId, { manual: true });
        if (!check.credited && check.status === "PENDING") {
          setBanner({
            type: "error",
            text: `Bakong has not confirmed transfer ${khqr.billNumber} yet. Please wait a few seconds after paying or click "Check Now".`,
          });
        }
        return;
      }

      const res = await fetch("/api/wallet/topups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          paymentMethod,
          paymentReference: paymentReference.trim(),
          khqrMd5: khqr?.md5 || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not submit deposit." });
        return;
      }
      setTopUps((prev) => [data.topUp, ...prev]);
      if (data.walletBalance) {
        setCurrentBalance(String(data.walletBalance));
      }
      setPaymentReference("");
      setNotes("");
      setKhqr(null);
      setBanner({
        type: "ok",
        text:
          data.topUp?.status === "APPROVED"
            ? "Payment confirmed automatically! Your wallet has been credited."
            : "Deposit submitted! Your wallet will be credited as soon as Admin confirms your KHQR transfer.",
      });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {locale === "km" ? "បញ្ចូលទឹកប្រាក់តាម KHQR (Add Funds)" : "Add Funds via KHQR"}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {locale === "km"
              ? "បញ្ចូលចំនួនទឹកប្រាក់ បង្កើត KHQR ដោយស្វ័យប្រវត្តិ ស្កេនបង់តាម ABA / ACLEDA / Wing / Bakong រួចបញ្ជាក់។"
              : "Enter your amount to auto-generate a dynamic KHQR code with the exact USD amount locked, scan with any Cambodian banking app, and confirm."}
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900 text-white px-5 py-3.5 flex items-center gap-3 shrink-0">
          <Wallet className="w-6 h-6 text-amber-400" />
          <div>
            <div className="text-[11px] text-slate-400 uppercase font-semibold">
              Current Balance
            </div>
            <div className="text-xl font-extrabold">
              {formatMoney(currentBalance, currency)}
            </div>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl p-3.5 text-sm flex items-start gap-2 border ${
            banner.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Step 1 Amount + Step 2 Confirm Form */}
        <form
          onSubmit={onSubmit}
          className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="space-y-3">
            <div className="text-sm font-extrabold text-slate-900">
              Step 1 — Choose Amount & Generate KHQR
            </div>

            {depositBonusTiers.length > 0 && (
              <div className="rounded-xl bg-gradient-to-r from-amber-50 via-yellow-50 to-emerald-50 border border-amber-200 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                  <Gift className="w-4 h-4 text-amber-600" />
                  <span>
                    {locale === "km"
                      ? "ប្រូម៉ូសិនបន្ថែមប្រាក់រង្វាន់ (Deposit Bonus):"
                      : "Deposit Bonus Tiers:"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {depositBonusTiers.map((tier) => (
                    <button
                      key={`${tier.minAmount}-${tier.bonusPercent}`}
                      type="button"
                      onClick={() => {
                        setAmount(tier.minAmount);
                        setKhqr(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-bold text-slate-900 hover:bg-amber-100/70 transition cursor-pointer"
                    >
                      <span>{formatMoney(tier.minAmount, currency)}+</span>
                      <span className="text-emerald-700 font-extrabold">
                        → +{tier.bonusPercent}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmount(preset);
                    setKhqr(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    amount === preset
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  ${preset}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deposit Amount ({currency}) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max="10000"
                  step="0.01"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setKhqr(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={generatingQr}
                  onClick={handleGenerateKhqr}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#e1232e] hover:bg-[#c81d27] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  {generatingQr ? "Generating..." : "Generate KHQR"}
                </button>
              </div>
            </div>

            {bonusPreview && bonusPreview.bonusAmount.gt(0) && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 text-emerald-950">
                <span>
                  {locale === "km" ? "ប្រាក់រង្វាន់" : "Deposit Bonus"} (+
                  {bonusPreview.bonusPercent.toFixed(2)}%):{" "}
                  <strong className="text-emerald-700">
                    +{formatMoney(bonusPreview.bonusAmount, currency)}
                  </strong>
                </span>
                <span>
                  {locale === "km" ? "ទឹកប្រាក់សរុបចូលគណនី៖" : "Total Wallet Credit:"}{" "}
                  <strong className="text-sm font-extrabold text-emerald-800">
                    {formatMoney(bonusPreview.creditedTotal, currency)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3.5 text-xs text-teal-950 leading-relaxed">
            {paymentInstructions}
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-4">
            <div className="text-sm font-extrabold text-slate-900">
              Step 2 — Confirm Your Transfer
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
                >
                  <option value="KHQR (ABA / ACLEDA / Wing / Bakong)">
                    KHQR (ABA / ACLEDA / Wing / Bakong)
                  </option>
                  <option value="ABA Pay / KHQR">ABA Pay</option>
                  <option value="Wing Bank">Wing Bank</option>
                  <option value="ACLEDA Mobile">ACLEDA Mobile</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bank Ref / Bill Number *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. KT-8421AB or ABA Trx ID"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Sender Name / Note (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Your bank account name for faster verification..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              {submitting ? "Submitting..." : "I Have Paid — Submit Deposit"}
            </button>
          </div>
        </form>

        {/* Right: Dynamic KHQR Card */}
        <div className="lg:col-span-2">
          {khqr ? (
            <div className="rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-md">
              {/* Official KHQR Red Header */}
              <div className="bg-[#e1232e] text-white px-6 py-4 flex items-center justify-between">
                <span className="font-black text-xl tracking-wider">KHQR</span>
                <span className="text-[11px] font-semibold bg-white/20 px-2.5 py-0.5 rounded-full">
                  Bakong Dynamic QR
                </span>
              </div>

              <div className="p-6 text-center space-y-4">
                <div className="text-left border-b border-dashed border-slate-200 pb-3">
                  <div className="text-xs font-semibold text-slate-500 uppercase">
                    {khqr.merchantName}
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
                    {formatMoney(khqr.amount, khqr.currency)}{" "}
                    <span className="text-xs font-semibold text-slate-500">
                      {khqr.currency}
                    </span>
                  </div>
                  {Number(khqr.bonusAmount) > 0 && (
                    <div className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                      +{khqr.bonusPercent}% Bonus (+{formatMoney(khqr.bonusAmount || "0", khqr.currency)}) →{" "}
                      Credits {formatMoney(khqr.creditedTotal || khqr.amount, khqr.currency)}
                    </div>
                  )}
                </div>

                {!khqr.isConfigured && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 text-left">
                    <strong>Demo KHQR Preview:</strong> Set your real Bakong Account ID (e.g.{" "}
                    <code>name@abaa</code> or <code>name@wing</code>) in{" "}
                    <strong>Admin → Settings</strong> so scans pay directly to your bank account.
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-slate-50 border-slate-200 text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-[#e1232e]" />
                    {autoCredited ? (
                      <span className="text-emerald-700">Paid & Credited!</span>
                    ) : secondsLeft > 0 ? (
                      <span>Expires in {formattedCountdown}</span>
                    ) : (
                      <span className="text-rose-700">QR Expired — Generate a new one</span>
                    )}
                  </div>
                  {khqr.autoVerifyEnabled && khqr.topUpId && !autoCredited && secondsLeft > 0 && (
                    <button
                      type="button"
                      disabled={checkingPayment}
                      onClick={() => {
                        setPollErrorStop(false);
                        void checkBakongPayment(khqr.topUpId!, { manual: true });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${checkingPayment ? "animate-spin" : ""}`}
                      />
                      {checkingPayment ? "Checking..." : "Check Now"}
                    </button>
                  )}
                </div>

                {khqr.autoVerifyEnabled && !autoCredited && secondsLeft > 0 && (
                  <div className="text-[11px] font-semibold text-teal-700">
                    Auto-verifying with Bakong every 5 seconds — wallet credits automatically once
                    paid.
                  </div>
                )}

                {checkMessage && !autoCredited && (
                  <div
                    className={`rounded-xl p-2.5 text-[11px] text-left border ${
                      checkMessage.type === "error"
                        ? "bg-rose-50 border-rose-200 text-rose-800 font-semibold"
                        : "bg-slate-50 border-slate-200 text-slate-600"
                    }`}
                  >
                    {checkMessage.text}
                  </div>
                )}

                <div className="inline-block p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
                  <img
                    src={khqr.qrDataUrl}
                    alt="Dynamic KHQR Code"
                    className="w-56 h-56 mx-auto"
                  />
                </div>

                <div className="text-xs text-slate-500 space-y-1">
                  <div>
                    Bill Ref: <strong className="font-mono text-slate-800">{khqr.billNumber}</strong>
                  </div>
                  <div className="text-[11px] truncate">{khqr.bakongAccountId}</div>
                  <div className="text-[11px] text-slate-400">
                    Scan with ABA Mobile, ACLEDA, Wing, Bakong, or any KHQR app
                  </div>
                </div>

                <a
                  href={khqr.qrDataUrl}
                  download={`KHQR-${khqr.billNumber}-${khqr.amount}${khqr.currency}.png`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save QR Image
                </a>
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[320px] rounded-3xl border-2 border-dashed border-slate-200 bg-white/60 p-6 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 text-[#e1232e] flex items-center justify-center">
                <QrCode className="w-7 h-7" />
              </div>
              <div className="font-bold text-slate-900 text-sm">
                Auto-Generated Dynamic KHQR
              </div>
              <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                Pick an amount on the left and click <strong>Generate KHQR</strong>. A scannable
                Bakong KHQR code with the exact USD amount and Bill Reference will appear here
                instantly.
              </p>
              <button
                type="button"
                disabled={generatingQr}
                onClick={handleGenerateKhqr}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#e1232e] text-white text-xs font-bold hover:bg-[#c81d27] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate ${amount} KHQR Now
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Deposit History */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
          Deposit History
        </div>
        {topUps.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No deposit requests yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Date (Phnom Penh)</th>
                  <th className="px-4 py-3">Method & Reference</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topUps.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 text-slate-600">
                      {formatPhnomPenhDateTime(row.createdAt, locale)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.paymentMethod}</div>
                      <div className="font-mono text-slate-500">{row.paymentReference}</div>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      <div>{formatMoney(row.amount, row.currency)}</div>
                      {Number(row.bonusAmount) > 0 && (
                        <div className="text-[11px] font-semibold text-emerald-700">
                          +{formatMoney(row.bonusAmount || "0", row.currency)} ({Number(row.bonusPercent).toFixed(0)}%) →{" "}
                          {formatMoney(row.creditedTotal || row.amount, row.currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          row.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : row.status === "REJECTED"
                              ? "bg-rose-50 text-rose-800 border-rose-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {row.status === "PENDING_REVIEW"
                          ? "Pending Review"
                          : row.status === "APPROVED"
                            ? "Approved"
                            : "Rejected"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
