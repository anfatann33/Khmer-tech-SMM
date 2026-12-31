import Link from "next/link";
import { ShieldCheck, Clock, Globe2, ArrowDown, Users, Layers, CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getStorefrontProviders } from "@/lib/env";
import { getServerI18n } from "@/lib/i18n/server";
import { serializePublicService } from "@/lib/serializers";
import { maybeAutoSyncCatalog } from "@/lib/auto-sync";
import { ensureRecommendedServicesApplied } from "@/lib/recommended-services";
import { CatalogClient } from "@/components/CatalogClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await ensureRecommendedServicesApplied();
  maybeAutoSyncCatalog();
  const [{ locale, t }, user, settings, registeredUsersCount, ordersPlacedCount] =
    await Promise.all([
      getServerI18n(),
      getSessionUser(),
      prisma.storeSettings.upsert({
        where: { id: "default" },
        create: { id: "default", brandName: "Khmer Tech SMM" },
        update: {},
      }),
      prisma.user.count(),
      prisma.order.count({
        where: {
          paymentStatus: "CONFIRMED",
          fulfillmentStatus: { not: "CANCELED" },
        },
      }),
    ]);

  const services = await prisma.service.findMany({
    where: {
      provider: { in: getStorefrontProviders(settings.activeProvider) },
      isActive: true,
      isProviderAvailable: true,
      isTypeSupported: true,
    },
    orderBy: [{ platform: "asc" }, { providerCategory: "asc" }, { providerServiceId: "asc" }],
  });

  const serialized = services
    .map((s) => serializePublicService(s, settings))
    .sort((a, b) => {
      const aRec = /\(recomend\)$/i.test(a.name) ? 0 : 1;
      const bRec = /\(recomend\)$/i.test(b.name) ? 0 : 1;
      return aRec - bRec;
    });

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-teal-950 to-emerald-950 text-white p-6 sm:p-10 shadow-lg">
        <div className="max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-teal-200 text-xs font-semibold border border-white/15">
              <span>{t.home.eyebrow}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 text-emerald-200 text-xs font-bold border border-emerald-300/30">
              <Users className="w-3.5 h-3.5" />
              <span>
                {registeredUsersCount.toLocaleString()} {t.home.registeredUsersLabel}
              </span>
            </div>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            {t.home.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-200/90 max-w-2xl leading-relaxed">
            {t.home.subtitle}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#catalog"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-sm transition"
            >
              {t.home.browseCta}
              <ArrowDown className="w-4 h-4" />
            </a>
            {user ? (
              <Link
                href="/orders"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 transition"
              >
                {t.home.ordersCta}
              </Link>
            ) : (
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 transition"
              >
                {t.home.signUpCta}
              </Link>
            )}
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-white">
                {registeredUsersCount.toLocaleString()}
              </div>
              <div className="text-xs text-teal-200 font-semibold">
                {t.home.registeredUsersLabel}
              </div>
            </div>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-400/20 text-indigo-200 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-white">
                {serialized.length.toLocaleString()}
              </div>
              <div className="text-xs text-slate-200 font-semibold">
                {t.home.activeServicesLabel}
              </div>
            </div>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-white">
                {ordersPlacedCount.toLocaleString()}
              </div>
              <div className="text-xs text-emerald-200 font-semibold">
                {t.home.ordersPlacedLabel}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-200">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
            <span>Verified KHQR / Bank review & clear retail totals</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-teal-400 shrink-0" />
            <span>{t.home.timezoneNote}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Globe2 className="w-4 h-4 text-teal-400 shrink-0" />
            <span>English & ភាសាខ្មែរ bilingual experience</span>
          </div>
        </div>
      </section>

      <CatalogClient services={serialized} locale={locale} t={t} />
    </div>
  );
}
