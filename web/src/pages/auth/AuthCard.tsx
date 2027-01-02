import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import i18n from "@/lib/i18n";

/** The frame around every page shown before signing in. */
export function AuthCard({ title, intro, children, back }: { title: string; intro?: ReactNode; children: ReactNode; back?: boolean }) {
  const { t } = useTranslation();
  const other = i18n.language === "fr" ? "en" : "fr";
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4 py-10">
      <title>{`${title} · omwcrm`}</title>
      <div className="text-2xl tracking-tight">
        <span className="font-bold">omw</span>crm
      </div>
      <div className="bg-tile grid w-full max-w-md gap-5 rounded-[2rem] p-6 md:p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {intro && <p className="text-muted-foreground mt-2 text-sm">{intro}</p>}
        </div>
        {children}
        {back && (
          <Link to="/login" className="justify-self-start text-sm underline underline-offset-4">
            {t("auth.backToSignIn")}
          </Link>
        )}
      </div>
      <button type="button" lang={other} onClick={() => void i18n.changeLanguage(other)} className="text-sm underline underline-offset-4">
        {other === "fr" ? "Français" : "English"}
      </button>
    </main>
  );
}
