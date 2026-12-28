import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasBakongApiToken } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { checkBakongTransactionByMd5 } from "@/lib/bakong";

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await prisma.storeSettings.findUnique({
    where: { id: "default" },
    select: { khqrBakongAccountId: true },
  });

  if (!settings?.khqrBakongAccountId?.trim()) {
    return NextResponse.json({
      ok: false,
      error: "Bakong Account ID is empty in Admin Settings.",
    });
  }

  if (!hasBakongApiToken()) {
    return NextResponse.json({
      ok: false,
      error: "BAKONG_API_TOKEN is not set in your server environment variables (Railway Variables).",
    });
  }

  // Read-only MD5 probe: 401 => expired/invalid token, 403 => Geo/IP block, NOT_FOUND => token & IP accepted
  const check = await checkBakongTransactionByMd5("00000000000000000000000000000000");
  if (!check.paid && check.reason === "NOT_FOUND") {
    return NextResponse.json({
      ok: true,
      message: `Bakong Open API OK! Token is valid and KHQR payments to ${settings.khqrBakongAccountId.trim()} can auto-verify.`,
    });
  }

  if (check.paid) {
    return NextResponse.json({
      ok: true,
      message: "Bakong Open API connection OK!",
    });
  }

  return NextResponse.json({
    ok: false,
    reason: check.reason,
    error: check.message || "Bakong Open API check failed.",
  });
}
