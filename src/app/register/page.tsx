import { getServerI18n } from "@/lib/i18n/server";
import { RegisterForm } from "@/components/RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const { t } = await getServerI18n();
  return (
    <div className="py-6">
      <RegisterForm t={t} />
    </div>
  );
}
