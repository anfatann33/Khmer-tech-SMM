import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasProviderApiKey, sanitizeMessage } from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import { syncCatalogFromProvider } from "@/lib/catalog-sync";
import { recordAdminAction } from "@/lib/audit";
import type { SmmProvider } from "@prisma/client";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let provider: SmmProvider = "SMMGEN";
  try {
    const body = await request.json();
    if (body?.provider === "SMMFOLLOWS") {
      provider = "SMMFOLLOWS";
    }
  } catch {
    // default to SMMGEN
  }

  // If SMMGEN_API_KEY is configured, import live SMMGen services for review even while SMM_MODE is still "demo"
  const forceMode =
    provider === "SMMGEN" && hasProviderApiKey("SMMGEN") ? "LIVE" : undefined;

  try {
    const client = getSmmProviderClient(provider, forceMode);
    // Import new services as unpublished (activateSupportedNew: false) so admin reviews rates & limits first
    const summary = await syncCatalogFromProvider(client, {
      provider,
      activateSupportedNew: false,
    });

    await recordAdminAction({
      adminId: user.id,
      action: "SYNC_SERVICES",
      entityType: "Service",
      details: summary as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeMessage(err) },
      { status: 502 }
    );
  }
}
