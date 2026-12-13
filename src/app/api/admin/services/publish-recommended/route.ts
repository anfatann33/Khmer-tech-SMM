import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import { applyRecommendedSmmGenServices } from "@/lib/recommended-services";

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const result = await applyRecommendedSmmGenServices({ adminId: user.id });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeMessage(err) },
      { status: 502 }
    );
  }
}
