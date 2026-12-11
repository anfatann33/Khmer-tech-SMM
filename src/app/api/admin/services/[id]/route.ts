import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { recordAdminAction } from "@/lib/audit";

const patchServiceSchema = z.object({
  customName: z.string().trim().max(160).nullable().optional(),
  customDescriptionEn: z.string().trim().max(600).nullable().optional(),
  customDescriptionKm: z.string().trim().max(600).nullable().optional(),
  platform: z.string().trim().min(1).max(40).optional(),
  customCategory: z.string().trim().max(120).nullable().optional(),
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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.service.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Service not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchServiceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid service update." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.isActive && !existing.isTypeSupported) {
    return NextResponse.json(
      {
        error: `Service type "${existing.type}" is not supported for checkout and cannot be activated.`,
      },
      { status: 400 }
    );
  }

  const normalizedOverride =
    data.customRetailPrice === undefined
      ? undefined
      : data.customRetailPrice === null || data.customRetailPrice === ""
        ? null
        : new Decimal(data.customRetailPrice).toFixed(6);

  const updated = await prisma.service.update({
    where: { id },
    data: {
      ...(data.customName !== undefined
        ? { customName: data.customName || null }
        : {}),
      ...(data.customDescriptionEn !== undefined
        ? { customDescriptionEn: data.customDescriptionEn || null }
        : {}),
      ...(data.customDescriptionKm !== undefined
        ? { customDescriptionKm: data.customDescriptionKm || null }
        : {}),
      ...(data.platform !== undefined ? { platform: data.platform } : {}),
      ...(data.customCategory !== undefined
        ? { customCategory: data.customCategory || null }
        : {}),
      ...(normalizedOverride !== undefined
        ? { customRetailPrice: normalizedOverride }
        : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });

  await recordAdminAction({
    adminId: user.id,
    action: "UPDATE_SERVICE",
    entityType: "Service",
    entityId: updated.id,
    details: {
      providerServiceId: updated.providerServiceId,
      isActive: updated.isActive,
      customRetailPrice: updated.customRetailPrice?.toString() ?? null,
    },
  });

  revalidatePath("/");
  revalidatePath("/new-order");
  revalidatePath("/mass-order");

  return NextResponse.json({ service: updated });
}
