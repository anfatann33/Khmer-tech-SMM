import { getServerI18n } from "@/lib/i18n/server";
import { isGoogleAuthConfigured } from "@/lib/auth";
import { RegisterForm } from "@/components/RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const { t } = await getServerI18n();
  const googleEnabled = isGoogleAuthConfigured();
  return (
    <div className="py-6">
      <RegisterForm t={t} googleEnabled={googleEnabled} />
    </div>
  );
}
