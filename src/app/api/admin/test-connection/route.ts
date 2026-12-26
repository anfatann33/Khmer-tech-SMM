import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getConfiguredSmmMode,
  getProviderDisplayName,
  getProviderEnvKeyName,
  hasProviderApiKey,
  sanitizeMessage,
} from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import { recordAdminAction } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { SmmProvider } from "@prisma/client";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`test-conn:${user.id}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many connection tests. Please wait briefly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let provider: SmmProvider = "SMMGEN";
  try {
    const body = await request.json();
    if (
      body?.provider === "SMMFOLLOWS" ||
      body?.provider === "SMMGEN" ||
      body?.provider === "SMMLARGE"
    ) {
      provider = body.provider;
    }
  } catch {
    // default to SMMGEN
  }

  const mode = getConfiguredSmmMode();
  const providerName = getProviderDisplayName(provider);
  const envVar = getProviderEnvKeyName(provider);

  // Allow testing live balance immediately if the supplier key is configured, even while SMM_MODE is "demo"!
  const effectiveMode =
    (provider === "SMMGEN" || provider === "SMMLARGE") && hasProviderApiKey(provider)
      ? "LIVE"
      : mode;

  if (effectiveMode === "LIVE" && !hasProviderApiKey(provider)) {
    return NextResponse.json(
      {
        ok: false,
        provider,
        mode: effectiveMode,
        error: `${envVar} is empty in your server environment (.env.local / hosting secrets).`,
      },
      { status: 400 }
    );
  }

  try {
    const client = getSmmProviderClient(provider, effectiveMode);
    const balance = await client.getBalance();

    await recordAdminAction({
      adminId: user.id,
      action: "TEST_API_CONNECTION",
      entityType: "Provider",
      details: {
        provider,
        mode: effectiveMode,
        ok: true,
        currency: balance.currency,
      },
    });

    return NextResponse.json({
      ok: true,
      provider,
      providerName,
      mode: effectiveMode,
      balance: balance.balance,
      currency: balance.currency,
      testedAt: new Date().toISOString(),
    });
  } catch (err) {
    const error = sanitizeMessage(err);
    await recordAdminAction({
      adminId: user.id,
      action: "TEST_API_CONNECTION",
      entityType: "Provider",
      details: { provider, mode: effectiveMode, ok: false, error },
    });

    return NextResponse.json(
      {
        ok: false,
        provider,
        providerName,
        mode: effectiveMode,
        error,
      },
      { status: 502 }
    );
  }
}
