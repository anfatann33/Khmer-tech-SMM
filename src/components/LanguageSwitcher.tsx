"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Locale } from "@/lib/i18n/dictionaries";

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  async function switchLocale(next: Locale) {
    if (next === locale) return;
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: next }),
    });
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold"
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        disabled={isPending}
        onClick={() => switchLocale("en")}
        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
          locale === "en"
            ? "bg-teal-700 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        disabled={isPending}
        onClick={() => switchLocale("km")}
        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
          locale === "km"
            ? "bg-teal-700 text-white shadow-xs"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        ខ្មែរ
      </button>
    </div>
  );
}
