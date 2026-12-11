import { prisma } from "@/lib/prisma";
import { safeLog, sanitizeMessage } from "@/lib/env";

export async function recordAdminAction(params: {
  adminId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const sanitizedDetails: Record<string, unknown> = {};
  if (params.details) {
    for (const [k, v] of Object.entries(params.details)) {
      if (
        k.toLowerCase().includes("key") ||
        k.toLowerCase().includes("password") ||
        k.toLowerCase().includes("secret")
      ) {
        sanitizedDetails[k] = "[REDACTED]";
      } else if (typeof v === "string") {
        sanitizedDetails[k] = sanitizeMessage(v);
      } else {
        sanitizedDetails[k] = v;
      }
    }
  }

  try {
    await prisma.adminAuditLog.create({
      data: {
        adminId: params.adminId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        detailsJson: Object.keys(sanitizedDetails).length
          ? JSON.stringify(sanitizedDetails)
          : null,
      },
    });
  } catch (err) {
    safeLog("error", "audit_log_write_failed", {
      action: params.action,
      error: sanitizeMessage(err),
    });
  }
}
