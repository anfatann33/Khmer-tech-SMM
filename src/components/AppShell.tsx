"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import {
  ShoppingCart,
  PackagePlus,
  History,
  Server,
  CreditCard,
  Headphones,
  CheckCheck,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  LogOut,
  FlaskConical,
  Send,
  Bell,
} from "lucide-react";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { formatMoney } from "@/lib/pricing";

interface AppShellProps {
  brandName: string;
  mode: "DEMO" | "LIVE";
  locale: Locale;
  currency: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: "CUSTOMER" | "ADMIN";
    walletBalance: string;
  } | null;
  t: Dictionary;
  children: React.ReactNode;
}

export function AppShell({
  brandName,
  mode,
  locale,
  currency,
  user,
  t,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const [supportPopup, setSupportPopup] = useState<{
    id: string;
    ticketNumber: string;
    subject: string;
  } | null>(null);
  const poppedIdsRef = useRef<Set<string>>(new Set());

  const checkUnreadSupport = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/support/unread", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        tickets?: Array<{
          id: string;
          ticketNumber: string;
          subject: string;
          updatedAt: string;
        }>;
      };
      const tickets = data.tickets ?? [];
      const storageKey = `kt_seen_support_${user.id}`;
      let seenMap: Record<string, string> = {};
      try {
        seenMap = JSON.parse(localStorage.getItem(storageKey) || "{}") || {};
      } catch {
        seenMap = {};
      }

      if (pathname.startsWith("/support")) {
        // User is currently viewing Support Box — mark all answered tickets as seen
        for (const tk of tickets) {
          seenMap[tk.id] = tk.updatedAt;
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(seenMap));
        } catch {
          // ignore storage quota errors
        }
        setUnreadSupportCount(0);
        setSupportPopup(null);
        return;
      }

      const unread = tickets.filter((tk) => seenMap[tk.id] !== tk.updatedAt);
      setUnreadSupportCount(unread.length);

      // Show a pop-up toast for the newest unread support reply once per update
      const newest = unread[0];
      if (newest) {
        const popKey = `${newest.id}:${newest.updatedAt}`;
        if (!poppedIdsRef.current.has(popKey)) {
          poppedIdsRef.current.add(popKey);
          setSupportPopup({
            id: newest.id,
            ticketNumber: newest.ticketNumber,
            subject: newest.subject,
          });
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [user, pathname]);

  useEffect(() => {
    if (!user) return;
    void checkUnreadSupport();
    const timer = setInterval(() => {
      void checkUnreadSupport();
    }, 15_000);
    return () => clearInterval(timer);
  }, [user, checkUnreadSupport]);

  const menuItems = [
    {
      href: "/new-order",
      label: locale === "km" ? "បញ្ជាទិញថ្មី" : "New order",
      icon: ShoppingCart,
    },
    {
      href: "/mass-order",
      label: locale === "km" ? "បញ្ជាទិញច្រើន" : "Mass order",
      icon: PackagePlus,
    },
    {
      href: "/orders",
      label: locale === "km" ? "ការបញ្ជាទិញ" : "Orders",
      icon: History,
    },
    {
      href: "/",
      label: locale === "km" ? "សេវាកម្ម" : "Services",
      icon: Server,
    },
    {
      href: "/add-funds",
      label: locale === "km" ? "បញ្ចូលទឹកប្រាក់" : "Add funds",
      icon: CreditCard,
    },
    {
      href: "/support",
      label: locale === "km" ? "ប្រអប់ជំនួយ" : "Support Box",
      icon: Headphones,
    },
    {
      href: "/recently-completed",
      label: locale === "km" ? "ទើបបញ្ចប់ថ្មីៗ" : "Recently Completed",
      icon: CheckCheck,
    },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#161529] text-slate-100 select-none">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 font-extrabold tracking-tight text-white min-w-0"
        >
          <img
            src="/logo.jpg"
            alt={brandName}
            className="w-10 h-10 rounded-full object-cover ring-2 ring-amber-400/80 shadow-sm shrink-0"
          />
          {(!collapsed || isMobile) && (
            <span className="text-base truncate">{brandName}</span>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="w-7 h-7 rounded-full bg-white text-slate-900 flex items-center justify-center shadow hover:bg-slate-200 transition cursor-pointer shrink-0"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Customer Profile & Wallet Balance Card */}
      {user && (
        <div className="p-3">
          <div
            className={`rounded-2xl bg-[#27273b] border border-white/10 flex flex-col items-center text-center transition ${
              collapsed && !isMobile ? "p-2" : "py-5 px-4"
            }`}
          >
            <div
              className={`rounded-full bg-white overflow-hidden shadow-md ring-2 ring-white/20 shrink-0 ${
                collapsed && !isMobile ? "w-11 h-11" : "w-20 h-20"
              }`}
            >
              <img
                src="/default-avatar.svg"
                alt={user.name}
                className="w-full h-full object-cover"
              />
            </div>
            <Link
              href="/add-funds"
              onClick={() => setMobileOpen(false)}
              className="mt-3 inline-flex items-center justify-center min-w-[56px] px-4 py-1 rounded-full bg-[#f5b400] text-white font-extrabold text-sm shadow-sm hover:bg-[#eab308] transition"
              title="Click to Add Funds"
            >
              {formatMoney(user.walletBalance, currency)}
            </Link>
            {(!collapsed || isMobile) && (
              <div className="mt-2 font-extrabold text-base text-white tracking-tight truncate max-w-full">
                {user.name}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-2.5 py-2 space-y-1 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const badgeCount = item.href === "/support" ? unreadSupportCount : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`relative flex items-center gap-3 px-3 py-2.5 rounded-full text-sm font-semibold transition ${
                active
                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              } ${collapsed && !isMobile ? "justify-center px-2" : ""}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!collapsed || isMobile) && (
                <span className="truncate flex-1">{item.label}</span>
              )}
              {badgeCount > 0 && (
                <span
                  className={
                    collapsed && !isMobile
                      ? "absolute -top-0.5 right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold flex items-center justify-center shadow"
                      : "ml-auto min-w-[22px] h-[22px] px-1.5 rounded-md bg-amber-400 text-white text-xs font-extrabold flex items-center justify-center shadow-xs"
                  }
                >
                  {badgeCount > 99 ? "99+" : badgeCount}
                </span>
              )}
            </Link>
          );
        })}

        {user?.role === "ADMIN" && (
          <div className="pt-3 mt-3 border-t border-white/10">
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              title={collapsed && !isMobile ? t.nav.admin : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-full text-sm font-semibold transition ${
                pathname.startsWith("/admin")
                  ? "bg-teal-600 text-white shadow-sm"
                  : "text-teal-300 hover:bg-white/10 hover:text-white"
              } ${collapsed && !isMobile ? "justify-center px-2" : ""}`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{t.nav.admin}</span>}
            </Link>
          </div>
        )}
      </nav>

      {/* Sign out footer */}
      {user && (
        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer ${
              collapsed && !isMobile ? "justify-center" : ""
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {(!collapsed || isMobile) && <span>{t.nav.logout}</span>}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f8fafc]">
      {/* Desktop Sidebar (shown for signed-in users) */}
      {user && (
        <aside
          className={`hidden md:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
            collapsed ? "w-20" : "w-64"
          }`}
        >
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Mobile Drawer Sidebar */}
      {user && mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-64 h-full shadow-2xl">{renderSidebarContent(true)}</div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {mode === "DEMO" && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-1.5 text-xs">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-2 text-center">
              <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wide bg-amber-200/80 text-amber-950 px-2 py-0.5 rounded">
                <FlaskConical className="w-3.5 h-3.5" />
                {t.banner.demoBadge}
              </span>
              <span>{t.banner.demoText}</span>
            </div>
          </div>
        )}

        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {user ? (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="md:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
            ) : (
              <Link
                href="/"
                className="flex items-center gap-2.5 font-extrabold text-slate-900 tracking-tight"
              >
                <img
                  src="/logo.jpg"
                  alt={brandName}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-amber-400/80 shadow-sm shrink-0"
                />
                <span className="text-base sm:text-lg truncate">{brandName}</span>
              </Link>
            )}
            {user && (
              <span className="md:hidden font-extrabold text-slate-900 text-base truncate">
                {brandName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <a
              href="https://t.me/Khmertech328"
              target="_blank"
              rel="noopener noreferrer"
              title="Telegram Support (@Khmertech328)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-xs font-bold hover:bg-sky-100 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Telegram</span>
            </a>
            <LanguageSwitcher locale={locale} />
            {user ? (
              <Link
                href="/add-funds"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold hover:bg-amber-200 transition"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {formatMoney(user.walletBalance, currency)}
              </Link>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t.nav.login}
                </Link>
                <Link
                  href="/register"
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold bg-teal-700 text-white hover:bg-teal-800 shadow-xs"
                >
                  {t.nav.register}
                </Link>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>

        <footer className="border-t border-slate-200 bg-white mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>
              © {new Date().getFullYear()} {brandName}. {t.home.timezoneNote}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <a
                href="https://t.me/Khmertech328"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
              >
                <Send className="w-3.5 h-3.5" />
                Support: @Khmertech328
              </a>
              <a
                href="https://t.me/khmertech_smm"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                Channel: @khmertech_smm
              </a>
            </div>
          </div>
        </footer>
      </div>

      {/* Floating Support Message Notification Pop-up */}
      {user && supportPopup && !pathname.startsWith("/support") && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] rounded-2xl bg-slate-900 text-white border border-amber-400/50 shadow-2xl p-4 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                {locale === "km" ? "សារថ្មីក្នុងប្រអប់ជំនួយ" : "New Support Message"}
              </span>
              <button
                type="button"
                onClick={() => setSupportPopup(null)}
                className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm font-bold text-white truncate mt-0.5">
              #{supportPopup.ticketNumber} · {supportPopup.subject}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <Link
                href={`/support?ticket=${encodeURIComponent(supportPopup.id)}`}
                onClick={() => setSupportPopup(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition"
              >
                {locale === "km" ? "មើលសារ" : "View message"}
              </Link>
              <button
                type="button"
                onClick={() => setSupportPopup(null)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {locale === "km" ? "បិទ" : "Dismiss"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
