"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "next-auth/react";
import {
  Menu,
  X,
  Zap,
  ShoppingBag,
  ShieldCheck,
  LogOut,
  FlaskConical,
} from "lucide-react";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { LanguageSwitcher } from "./LanguageSwitcher";

interface NavbarProps {
  brandName: string;
  mode: "DEMO" | "LIVE";
  locale: Locale;
  user: { id: string; name: string; email: string; role: "CUSTOMER" | "ADMIN" } | null;
  t: Dictionary;
}

export function Navbar({ brandName, mode, locale, user, t }: NavbarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const navLinkClass = (href: string) => {
    const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
    return `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
      active
        ? "bg-teal-50 text-teal-800"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
    }`;
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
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

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 font-extrabold text-slate-900 tracking-tight">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-700 text-white flex items-center justify-center shadow-sm">
            <Zap className="w-5 h-5" />
          </span>
          <span className="text-base sm:text-lg truncate max-w-[180px] sm:max-w-none">
            {brandName}
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-1">
          <Link href="/" className={navLinkClass("/")}>
            {t.nav.catalog}
          </Link>
          {user && (
            <Link href="/orders" className={navLinkClass("/orders")}>
              <ShoppingBag className="w-4 h-4" />
              {t.nav.orders}
            </Link>
          )}
          {user?.role === "ADMIN" && (
            <Link href="/admin" className={navLinkClass("/admin")}>
              <ShieldCheck className="w-4 h-4" />
              {t.nav.admin}
            </Link>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <LanguageSwitcher locale={locale} />
          {user ? (
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <div className="text-right leading-tight">
                <div className="text-xs font-semibold text-slate-900">{user.name}</div>
                <div className="text-[11px] text-slate-500">{user.role}</div>
              </div>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/" })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t.nav.logout}
              </button>
            </div>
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

        {/* Mobile controls */}
        <div className="flex md:hidden items-center gap-2">
          <LanguageSwitcher locale={locale} />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="p-2 rounded-lg border border-slate-200 text-slate-700"
            aria-label="Toggle menu"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {open && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <Link href="/" onClick={() => setOpen(false)} className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">
            {t.nav.catalog}
          </Link>
          {user && (
            <Link href="/orders" onClick={() => setOpen(false)} className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">
              {t.nav.orders}
            </Link>
          )}
          {user?.role === "ADMIN" && (
            <Link href="/admin" onClick={() => setOpen(false)} className="block px-3 py-2 rounded-lg text-sm font-medium text-teal-800 bg-teal-50">
              {t.nav.admin}
            </Link>
          )}
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/" })}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-rose-700 hover:bg-rose-50"
              >
                {t.nav.logout} ({user.email})
              </button>
            ) : (
              <>
                <Link href="/login" onClick={() => setOpen(false)} className="block text-center px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700">
                  {t.nav.login}
                </Link>
                <Link href="/register" onClick={() => setOpen(false)} className="block text-center px-3 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold">
                  {t.nav.register}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
