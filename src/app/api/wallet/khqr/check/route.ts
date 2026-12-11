import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { hasBakongApiToken } from "@/lib/env";
import { verifyAndCreditKhqrTopUp } from "@/lib/bakong-verify";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const checkSchema = z.object({
  topUpId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`khqr-check:${user.id}:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Checking too frequently. Please wait a few seconds." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = checkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing topUpId." }, { status: 400 });
  }

  if (!hasBakongApiToken()) {
    return NextResponse.json({
      status: "PENDING",
      paid: false,
      autoVerifyEnabled: false,
      message: "BAKONG_API_TOKEN is not configured yet. Submit for manual review.",
    });
  }

  const result = await verifyAndCreditKhqrTopUp(parsed.data.topUpId, user.id);
  return NextResponse.json({
    ...result,
    autoVerifyEnabled: true,
  });
}
