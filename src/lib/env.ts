import type { ProviderMode, SmmProvider } from "@prisma/client";

export function getProviderDisplayName(provider: SmmProvider): string {
  return provider === "SMMGEN" ? "SMMGen" : "SMMFollows";
}

export function getSmmGenApiUrl(): string {
  return (process.env.SMMGEN_API_URL || "https://my.smmgen.com/api/v2").trim();
}

export function getSmmGenApiKey(): string {
  return (process.env.SMMGEN_API_KEY || "").trim();
}

export function hasSmmGenApiKey(): boolean {
  return getSmmGenApiKey().length > 0;
}

export function getSmmFollowsApiUrl(): string {
  return (process.env.SMMFOLLOWS_API_URL || "https://smmfollows.com/api/v2").trim();
}

export function getSmmFollowsApiKey(): string {
  return (process.env.SMMFOLLOWS_API_KEY || "").trim();
}

export function hasSmmFollowsApiKey(): boolean {
  return getSmmFollowsApiKey().length > 0;
}

export function getBakongApiUrl(): string {
  return (process.env.BAKONG_API_URL || "https://api-bakong.nbc.gov.kh/v1").trim();
}

export function getBakongApiToken(): string {
  return (process.env.BAKONG_API_TOKEN || "").trim();
}

export function hasBakongApiToken(): boolean {
  return getBakongApiToken().length > 0;
}

// Backwards-compatible aliases
export const getSmmApiUrl = getSmmGenApiUrl;
export const getSmmApiKey = getSmmGenApiKey;
export const hasSmmApiKey = hasSmmGenApiKey;

export function getProviderApiUrl(provider: SmmProvider): string {
  return provider === "SMMGEN" ? getSmmGenApiUrl() : getSmmFollowsApiUrl();
}

export function getProviderApiKey(provider: SmmProvider): string {
  return provider === "SMMGEN" ? getSmmGenApiKey() : getSmmFollowsApiKey();
}

export function hasProviderApiKey(provider: SmmProvider): boolean {
  return getProviderApiKey(provider).length > 0;
}

export function getConfiguredSmmMode(): ProviderMode {
  const raw = (process.env.SMM_MODE || "demo").trim().toLowerCase();
  return raw === "live" ? "LIVE" : "DEMO";
}

export function isLiveModeConfigured(): boolean {
  return getConfiguredSmmMode() === "LIVE";
}

export function isLiveModeReady(provider: SmmProvider = "SMMGEN"): boolean {
  return isLiveModeConfigured() && hasProviderApiKey(provider);
}

/**
 * Redacts all configured supplier API keys and common secret patterns from any string
 * before logging, storing in DB, or returning in API errors.
 */
export function sanitizeMessage(input: unknown): string {
  let msg =
    input instanceof Error
      ? input.message
      : typeof input === "string"
        ? input
        : String(input ?? "Unknown error");

  const secrets = [
    getSmmGenApiKey(),
    getSmmFollowsApiKey(),
    getBakongApiToken(),
  ].filter((s) => s && s.length >= 4);
  for (const secret of secrets) {
    msg = msg.split(secret).join("[REDACTED_KEY]");
  }

  // Redact key=... in form-encoded strings or URLs
  msg = msg.replace(/([?&]|\b)key=[^&\s"']+/gi, "$1key=[REDACTED_KEY]");
  return msg.slice(0, 500);
}

export function safeLog(
  level: "info" | "warn" | "error",
  event: string,
  meta?: Record<string, unknown>
): void {
  const sanitizedMeta: Record<string, unknown> = {};
  if (meta) {
    for (const [k, v] of Object.entries(meta)) {
      if (
        k.toLowerCase().includes("key") ||
        k.toLowerCase().includes("password") ||
        k.toLowerCase().includes("secret")
      ) {
        sanitizedMeta[k] = "[REDACTED]";
      } else if (typeof v === "string" || v instanceof Error) {
        sanitizedMeta[k] = sanitizeMessage(v);
      } else {
        sanitizedMeta[k] = v;
      }
    }
  }

  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizedMeta,
  });

  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
