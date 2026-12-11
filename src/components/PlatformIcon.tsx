import {
  Facebook,
  Instagram,
  Youtube,
  Send,
  Music2,
  Twitter,
  Globe,
  Clapperboard,
} from "lucide-react";

const platformTheme: Record<
  string,
  { bg: string; text: string; ring: string }
> = {
  Facebook: {
    bg: "bg-gradient-to-br from-blue-500 to-blue-700",
    text: "text-white",
    ring: "ring-blue-200",
  },
  Instagram: {
    bg: "bg-gradient-to-br from-fuchsia-500 via-rose-500 to-amber-500",
    text: "text-white",
    ring: "ring-pink-200",
  },
  TikTok: {
    bg: "bg-gradient-to-br from-slate-900 via-slate-800 to-cyan-600",
    text: "text-white",
    ring: "ring-cyan-200",
  },
  YouTube: {
    bg: "bg-gradient-to-br from-red-500 to-red-700",
    text: "text-white",
    ring: "ring-red-200",
  },
  Telegram: {
    bg: "bg-gradient-to-br from-sky-400 to-blue-600",
    text: "text-white",
    ring: "ring-sky-200",
  },
  X: {
    bg: "bg-gradient-to-br from-slate-800 to-black",
    text: "text-white",
    ring: "ring-slate-300",
  },
  Spotify: {
    bg: "bg-gradient-to-br from-emerald-500 to-green-600",
    text: "text-white",
    ring: "ring-emerald-200",
  },
  Other: {
    bg: "bg-gradient-to-br from-violet-500 to-indigo-600",
    text: "text-white",
    ring: "ring-violet-200",
  },
};

export function inferPlatformFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("facebook") || lower.includes("fb ")) return "Facebook";
  if (lower.includes("instagram") || lower.includes("ig ")) return "Instagram";
  if (lower.includes("tiktok") || lower.includes("tik tok")) return "TikTok";
  if (lower.includes("youtube") || lower.includes("yt ")) return "YouTube";
  if (lower.includes("telegram") || lower.includes("tg ")) return "Telegram";
  if (lower.includes("twitter") || lower.includes(" x ")) return "X";
  if (lower.includes("spotify")) return "Spotify";
  return "Other";
}

export function PlatformIcon({
  platform,
  size = "md",
}: {
  platform: string;
  size?: "sm" | "md";
}) {
  const theme = platformTheme[platform] ?? platformTheme.Other;
  const boxCls = size === "sm" ? "w-7 h-7 rounded-lg" : "w-9 h-9 rounded-xl";
  const iconCls = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";

  const renderIcon = () => {
    switch (platform) {
      case "Facebook":
        return <Facebook className={iconCls} />;
      case "Instagram":
        return <Instagram className={iconCls} />;
      case "YouTube":
        return <Youtube className={iconCls} />;
      case "Telegram":
        return <Send className={iconCls} />;
      case "TikTok":
        return <Clapperboard className={iconCls} />;
      case "X":
        return <Twitter className={iconCls} />;
      case "Spotify":
        return <Music2 className={iconCls} />;
      default:
        return <Globe className={iconCls} />;
    }
  };

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 shadow-xs ring-2 ${theme.bg} ${theme.text} ${theme.ring} ${boxCls}`}
    >
      {renderIcon()}
    </span>
  );
}
