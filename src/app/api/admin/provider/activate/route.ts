import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { activateStoreProvider } from "@/lib/catalog-sync";
import { recordAdminAction } from "@/lib/audit";

const activateSchema = z.object({
  provider: z.enum(["SMMGEN", "SMMLARGE"]),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = activateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid supplier. Choose SMMGEN or SMMLARGE." },
      { status: 400 }
    );
  }

  const summary = await activateStoreProvider(parsed.data.provider);

  await recordAdminAction({
    adminId: user.id,
    action: `ACTIVATE_${parsed.data.provider}`,
    entityType: "StoreSettings",
    entityId: "default",
    details: summary as unknown as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true, summary });
}
