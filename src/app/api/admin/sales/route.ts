import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getAdminSalesReport } from "@/lib/admin-sales";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
    select: { currency: true },
  });
  const salesReport = await getAdminSalesReport(settings?.currency || "USD");

  return NextResponse.json({ salesReport });
}
