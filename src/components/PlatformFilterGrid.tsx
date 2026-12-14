"use client";

import { Facebook, Instagram, LayoutGrid, Youtube } from "lucide-react";
import { inferPlatformFromName } from "./PlatformIcon";

export type FilterPlatformKey = "ALL" | "Facebook" | "TikTok" | "YouTube" | "Instagram";

function TikTokGlyph({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z" />
    </svg>
  );
}

export function matchesSelectedPlatform(
  service: { platform: string; category: string; name: string },
  selected: FilterPlatformKey
): boolean {
  if (selected === "ALL") return true;
  if (service.platform.toLowerCase() === selected.toLowerCase()) return true;
  return inferPlatformFromName(`${service.category} ${service.name}`) === selected;
}

interface PlatformFilterGridProps {
  selected: FilterPlatformKey;
  onSelect: (platform: FilterPlatformKey) => void;
  allLabel?: string;
}

const BUTTONS: Array<{
  key: FilterPlatformKey;
  label: string;
  renderIcon: () => React.ReactNode;
}> = [
  {
    key: "ALL",
    label: "All",
    renderIcon: () => <LayoutGrid className="w-4 h-4 shrink-0" />,
  },
  {
    key: "Facebook",
    label: "Facebook",
    renderIcon: () => <Facebook className="w-4 h-4 shrink-0" />,
  },
  {
    key: "TikTok",
    label: "TikTok",
    renderIcon: () => <TikTokGlyph className="w-4 h-4 shrink-0" />,
  },
  {
    key: "YouTube",
    label: "YouTube",
    renderIcon: () => <Youtube className="w-4 h-4 shrink-0" />,
  },
  {
    key: "Instagram",
    label: "Instagram",
    renderIcon: () => <Instagram className="w-4 h-4 shrink-0" />,
  },
];

export function PlatformFilterGrid({
  selected,
  onSelect,
  allLabel,
}: PlatformFilterGridProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
      {BUTTONS.map((btn) => {
        const active = selected === btn.key;
        const text = btn.key === "ALL" && allLabel ? allLabel : btn.label;
        return (
          <button
            key={btn.key}
            type="button"
            onClick={() => onSelect(btn.key)}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer border ${
              active
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400 shadow-md shadow-indigo-500/20"
                : "bg-[#1e1e36] hover:bg-[#2a2a4a] text-slate-100 border-slate-700/70"
            }`}
          >
            {btn.renderIcon()}
            <span>{text}</span>
          </button>
        );
      })}
    </div>
  );
}
