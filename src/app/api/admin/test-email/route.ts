import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getConfiguredEmailProvider, sendTestEmail } from "@/lib/mailer";

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await prisma.storeSettings.findUnique({ where: { id: "default" } });
  const provider = getConfiguredEmailProvider();

  if (provider === "NONE") {
    return NextResponse.json(
      {
        ok: false,
        provider,
        error:
          "Email is not configured yet. Add BREVO_API_KEY (recommended on Railway) or RESEND_API_KEY in Railway Variables.",
      },
      { status: 400 }
    );
  }

  const result = await sendTestEmail({
    to: user.email,
    brandName: settings?.brandName || "Khmer Tech SMM",
  });

  if (!result.sent) {
    return NextResponse.json(
      {
        ok: false,
        provider: result.provider,
        error: result.reason || "Failed to send test email.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    provider: result.provider,
    to: user.email,
    message: `Test email sent to ${user.email} via ${result.provider}!`,
  });
}
