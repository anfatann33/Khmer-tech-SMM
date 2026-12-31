import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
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

const bulkPatchItemSchema = z.object({
  id: z.string().trim().min(1),
  customName: z.string().trim().max(160).nullable().optional(),
  customRetailPrice: z
    .union([z.string(), z.number(), z.null()])
    .refine((v) => {
      if (v === null || v === "") return true;
      try {
        return new Decimal(v).gt(0);
      } catch {
        return false;
      }
    }, "Custom retail price must be a positive decimal")
    .optional(),
  isActive: z.boolean().optional(),
});

const bulkPatchSchema = z.union([
  z.object({
    items: z.array(bulkPatchItemSchema).min(1).max(200),
  }),
  z.object({
    serviceIds: z.array(z.string().trim().min(1)).min(1).max(500),
    isActive: z.boolean(),
  }),
]);

export async function PATCH(request: Request) {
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

  const parsed = bulkPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid bulk save payload." },
      { status: 400 }
    );
  }

  const settings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
    select: { activeProvider: true },
  });
  const blockLegacy = settings?.activeProvider !== "SMMFOLLOWS";

  if ("serviceIds" in parsed.data) {
    const { serviceIds, isActive } = parsed.data;
    const res = await prisma.service.updateMany({
      where: {
        id: { in: serviceIds },
        ...(isActive
          ? {
              isTypeSupported: true,
              isProviderAvailable: true,
              ...(blockLegacy ? { provider: { not: "SMMFOLLOWS" } } : {}),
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
      action: isActive ? "BULK_PUBLISH_SELECTED_SERVICES" : "BULK_UNPUBLISH_SELECTED_SERVICES",
      entityType: "Service",
      details: { selectedCount: serviceIds.length, updatedCount: res.count },
    });

    return NextResponse.json({ ok: true, updatedCount: res.count });
  }

  const { items } = parsed.data;
  const ids = items.map((item) => item.id);
  const existingRows = await prisma.service.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      provider: true,
      isTypeSupported: true,
      isProviderAvailable: true,
    },
  });
  const existingById = new Map(existingRows.map((row) => [row.id, row]));

  const ops = [];
  for (const item of items) {
    const existing = existingById.get(item.id);
    if (!existing) continue;

    const canActivate =
      existing.isTypeSupported &&
      existing.isProviderAvailable &&
      !(blockLegacy && existing.provider === "SMMFOLLOWS");

    const normalizedOverride =
      item.customRetailPrice === undefined
        ? undefined
        : item.customRetailPrice === null || item.customRetailPrice === ""
          ? null
          : new Decimal(item.customRetailPrice).toFixed(6);

    ops.push(
      prisma.service.update({
        where: { id: item.id },
        data: {
          ...(item.customName !== undefined ? { customName: item.customName || null } : {}),
          ...(normalizedOverride !== undefined ? { customRetailPrice: normalizedOverride } : {}),
          ...(item.isActive !== undefined
            ? { isActive: item.isActive ? canActivate : false }
            : {}),
        },
      })
    );
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops);
  }

  revalidatePath("/");
  revalidatePath("/new-order");
  revalidatePath("/mass-order");

  await recordAdminAction({
    adminId: user.id,
    action: "BULK_SAVE_SERVICES",
    entityType: "Service",
    details: { updatedCount: ops.length },
  });

  return NextResponse.json({ ok: true, updatedCount: ops.length });
}
