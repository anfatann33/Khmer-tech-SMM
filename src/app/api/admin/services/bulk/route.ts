import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { recordAdminAction } from "@/lib/audit";

const bulkSchema = z.object({
  provider: z.enum(["SMMGEN", "SMMLARGE", "SMMFOLLOWS"]).default("SMMGEN"),
  search: z.string().trim().max(120).optional(),
  isActive: z.boolean(),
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
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid bulk update payload." }, { status: 400 });
  }

  const { provider, search, isActive } = parsed.data;
  const q = search?.trim() || "";

  const res = await prisma.service.updateMany({
    where: {
      provider,
      ...(isActive ? { isTypeSupported: true, isProviderAvailable: true } : {}),
      ...(q
        ? {
            OR: [
              ...(/^\d+$/.test(q) ? [{ providerServiceId: Number.parseInt(q, 10) }] : []),
              { providerName: { contains: q, mode: "insensitive" } },
              { customName: { contains: q, mode: "insensitive" } },
              { providerCategory: { contains: q, mode: "insensitive" } },
              { platform: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    data: { isActive },
  });

  revalidatePath("/");
  revalidatePath("/new-order");
  revalidatePath("/mass-order");

  await recordAdminAction({
    adminId: user.id,
    action: isActive ? "BULK_PUBLISH_SERVICES" : "BULK_UNPUBLISH_SERVICES",
    entityType: "Service",
    details: { provider, search: q || null, updatedCount: res.count },
  });

  return NextResponse.json({ ok: true, updatedCount: res.count });
}
