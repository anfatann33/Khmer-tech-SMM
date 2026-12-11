export const PHNOM_PENH_TIMEZONE = "Asia/Phnom_Penh";

export function formatPhnomPenhDateTime(
  value: Date | string | null | undefined,
  locale: "en" | "km" = "en"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";

  const intlLocale = locale === "km" ? "km-KH" : "en-US";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: PHNOM_PENH_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatPhnomPenhDate(
  value: Date | string | null | undefined,
  locale: "en" | "km" = "en"
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";

  const intlLocale = locale === "km" ? "km-KH" : "en-US";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: PHNOM_PENH_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}
