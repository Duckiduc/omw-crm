import { useTranslation } from "react-i18next";
import { ButtonLink } from "@/components/ButtonLink";

export default function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold">{t("errors.not_found")}</h1>
      <ButtonLink to="/dashboard">{t("nav.home")}</ButtonLink>
    </main>
  );
}
