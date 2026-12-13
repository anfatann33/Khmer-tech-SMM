"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Search,
  Sparkles,
  RefreshCw,
  XCircle,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import type { PublicServiceDTO } from "@/lib/serializers";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/pricing";
import { PlatformIcon } from "./PlatformIcon";

interface CatalogClientProps {
  services: PublicServiceDTO[];
  locale: Locale;
  t: Dictionary;
}

export function CatalogClient({ services, locale, t }: CatalogClientProps) {
  const [search, setSearch] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState("ALL");
  const [selectedCategory, setSelectedCategory] = useState("ALL");

  const platforms = useMemo(() => {
    const set = new Set(services.map((s) => s.platform));
    return ["ALL", ...Array.from(set).sort()];
  }, [services]);

  const categories = useMemo(() => {
    const filteredByPlatform =
      selectedPlatform === "ALL"
        ? services
        : services.filter((s) => s.platform === selectedPlatform);
    const set = new Set(filteredByPlatform.map((s) => s.category));
    return ["ALL", ...Array.from(set).sort()];
  }, [services, selectedPlatform]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qId = q.replace(/^#+/, "");
    const list = services.filter((s) => {
      if (selectedPlatform !== "ALL" && s.platform !== selectedPlatform) return false;
      if (selectedCategory !== "ALL" && s.category !== selectedCategory) return false;
      if (!q) return true;
      const desc = locale === "km" ? s.descriptionKm : s.descriptionEn;
      const idStr = String(s.serviceNumber);
      return (
        (qId.length > 0 && idStr.includes(qId)) ||
        `#${idStr}`.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q)
      );
    });

    if (qId && /^\d+$/.test(qId)) {
      list.sort((a, b) => {
        const aExact = String(a.serviceNumber) === qId ? 0 : 1;
        const bExact = String(b.serviceNumber) === qId ? 0 : 1;
        return aExact - bExact;
      });
    }

    return list;
  }, [services, selectedPlatform, selectedCategory, search, locale]);

  return (
    <section id="catalog" className="space-y-6">
      {/* Search & Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.home.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="relative sm:w-64">
            <SlidersHorizontal className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:border-teal-600 focus:outline-none"
            >
              <option value="ALL">{t.home.allCategories}</option>
              {categories
                .filter((c) => c !== "ALL")
                .map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* Platform filter pills */}
        <div className="flex flex-wrap gap-2">
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setSelectedPlatform(p);
                setSelectedCategory("ALL");
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                selectedPlatform === p
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
              }`}
            >
              {p === "ALL" ? t.home.allPlatforms : p}
            </button>
          ))}
        </div>
      </div>

      {/* Service Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
          {t.home.noServices}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filtered.map((svc) => {
            const desc = locale === "km" ? svc.descriptionKm : svc.descriptionEn;
            const unitLabel =
              svc.pricingUnit === "PER_PACKAGE" ? t.home.perPackage : t.home.per1000;

            return (
              <div
                key={svc.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between shadow-xs hover:border-teal-300 hover:shadow-md transition"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PlatformIcon platform={svc.platform} size="sm" />
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-slate-900 text-white">
                        #{svc.serviceNumber}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                        <Sparkles className="w-3 h-3" />
                        {svc.platform}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-500">
                      {svc.type}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900 leading-snug">
                      {svc.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{svc.category}</p>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {svc.supportsRefill && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <RefreshCw className="w-3 h-3" />
                        {t.home.refillBadge}
                      </span>
                    )}
                    {svc.supportsCancel && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200">
                        <XCircle className="w-3 h-3" />
                        {t.home.cancelBadge}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-end justify-between gap-3">
                  <div>
                    <div className="text-xl font-extrabold text-slate-900">
                      {formatMoney(svc.retailUnitPrice, svc.currency)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {unitLabel} · {t.home.minMax}: {svc.minQuantity.toLocaleString()}–
                      {svc.maxQuantity.toLocaleString()}
                    </div>
                  </div>
                  <Link
                    href={`/checkout/${svc.serviceNumber}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-bold shadow-xs transition shrink-0"
                  >
                    {t.home.orderNow}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
