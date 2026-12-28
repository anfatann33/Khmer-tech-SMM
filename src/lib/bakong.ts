import { getBakongApiToken, getBakongApiUrl, sanitizeMessage } from "@/lib/env";

export interface BakongTransactionData {
  hash?: string;
  fromAccountId?: string;
  toAccountId?: string;
  currency?: string;
  amount?: number | string;
  description?: string;
  createdDateMs?: number;
  acknowledgedDateMs?: number;
}

export type BakongCheckResult =
  | { paid: true; transaction: BakongTransactionData }
  | { paid: false; reason: "NOT_FOUND" | "MISSING_TOKEN" | "TOKEN_INVALID" | "ERROR"; message?: string };

export interface BakongClientOptions {
  apiUrl?: string;
  token?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Calls NBC Bakong Open API `POST /v1/check_transaction_by_md5` to verify
 * whether a generated dynamic KHQR code has been paid.
 */
export async function checkBakongTransactionByMd5(
  md5: string,
  options?: BakongClientOptions
): Promise<BakongCheckResult> {
  const token = (options?.token ?? getBakongApiToken()).trim();
  if (!token) {
    return {
      paid: false,
      reason: "MISSING_TOKEN",
      message: "BAKONG_API_TOKEN is not configured on the server.",
    };
  }

  const baseUrl = (options?.apiUrl ?? getBakongApiUrl()).replace(/\/+$/, "");
  const endpoint = `${baseUrl}/check_transaction_by_md5`;
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ md5 }),
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await res.text();

    if (res.status === 401) {
      return {
        paid: false,
        reason: "TOKEN_INVALID",
        message: "Bakong Open API rejected the token (401). Please renew BAKONG_API_TOKEN.",
      };
    }

    if (res.status === 403) {
      const isCloudFrontGeo =
        text.includes("The request could not be satisfied") ||
        text.toLowerCase().includes("cloudfront");
      return {
        paid: false,
        reason: "ERROR",
        message: isCloudFrontGeo
          ? "Bakong Open API blocked this IP (403 Geo-restriction: a Cambodia KH IP is required — disable VPN or host on a Cambodia VPS)."
          : "Bakong Open API returned 403 Forbidden. Check your IP and token.",
      };
    }

    let parsed: {
      responseCode?: number;
      errorCode?: number | null;
      responseMessage?: string;
      data?: BakongTransactionData | null;
    };

    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        paid: false,
        reason: "ERROR",
        message: `Bakong returned non-JSON response (HTTP ${res.status}).`,
      };
    }

    if (parsed.responseCode === 0 && parsed.data) {
      return {
        paid: true,
        transaction: parsed.data,
      };
    }

    const rawMsg = parsed.responseMessage || "";
    const lowerMsg = rawMsg.toLowerCase();
    if (
      lowerMsg.includes("token") ||
      lowerMsg.includes("unauthorized") ||
      lowerMsg.includes("expired")
    ) {
      return {
        paid: false,
        reason: "TOKEN_INVALID",
        message: sanitizeMessage(
          `Bakong Open API rejected BAKONG_API_TOKEN (${rawMsg}). Please renew your token at api-bakong.nbc.gov.kh.`
        ),
      };
    }

    if (rawMsg && !lowerMsg.includes("not found") && !lowerMsg.includes("could not be found")) {
      return {
        paid: false,
        reason: "ERROR",
        message: sanitizeMessage(`Bakong API error: ${rawMsg}`),
      };
    }

    return {
      paid: false,
      reason: "NOT_FOUND",
      message: sanitizeMessage(rawMsg || "Transaction not found yet."),
    };
  } catch (err) {
    return {
      paid: false,
      reason: "ERROR",
      message: sanitizeMessage(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
