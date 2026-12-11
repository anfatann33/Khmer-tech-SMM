import { Suspense } from "react";
import { getServerI18n } from "@/lib/i18n/server";
import { getConfiguredSmmMode } from "@/lib/env";
import { isGoogleAuthConfigured } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { t } = await getServerI18n();
  const isDemo = getConfiguredSmmMode() === "DEMO";
  const googleEnabled = isGoogleAuthConfigured();

  return (
    <div className="py-6">
      <Suspense fallback={null}>
        <LoginForm t={t} isDemo={isDemo} googleEnabled={googleEnabled} />
      </Suspense>
    </div>
  );
}
