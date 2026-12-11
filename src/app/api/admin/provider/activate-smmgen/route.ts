import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { activateSmmGenProvider } from "@/lib/catalog-sync";
import { recordAdminAction } from "@/lib/audit";

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const summary = await activateSmmGenProvider();

  await recordAdminAction({
    adminId: user.id,
    action: "ACTIVATE_SMMGEN",
    entityType: "StoreSettings",
    entityId: "default",
    details: summary as unknown as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true, summary });
}
