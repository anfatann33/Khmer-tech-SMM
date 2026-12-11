import { cookies } from "next/headers";
import { getDictionary, type Dictionary, type Locale } from "./dictionaries";

export const LOCALE_COOKIE = "kt_locale";

export async function getServerLocale(): Promise<Locale> {
  const store = await cookies();
  const val = store.get(LOCALE_COOKIE)?.value;
  return val === "km" ? "km" : "en";
}

export async function getServerI18n(): Promise<{ locale: Locale; t: Dictionary }> {
  const locale = await getServerLocale();
  return { locale, t: getDictionary(locale) };
}
