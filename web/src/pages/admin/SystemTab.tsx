import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { DataState, Facts, Section } from "@/components/Page";
import { LINK } from "@/components/records/shared";
import { useLoad } from "@/hooks/useData";
import { formatMomentWithTime, formatNumber, formatSize } from "@/lib/format";

interface System {
  version: string;
  versionCheck: boolean;
  latestVersion: string | null;
  lastBackup: { at: string; size: number } | null;
  mail: { configured: boolean; waiting: number; failing: number; lastError: string | null };
}
interface Usage {
  users: number;
  activeUsers: number;
  openDeals: number;
  dealsWithNextStep: number;
  customers: number;
  customersInTouch: number;
  startedAt: string;
  firstImportAt: string | null;
  firstDealAt: string | null;
}
const DAY = 86_400_000;

export function SystemTab() {
  const { t } = useTranslation();
  const system = useLoad<System>("/system");
  const usage = useLoad<Usage>("/system/usage");
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Section title={t("admin.system")}>
        <DataState load={system}>
          {(s) => {
            const newer = s.latestVersion && s.latestVersion !== s.version;
            const late = !s.lastBackup || Date.now() - new Date(s.lastBackup.at).getTime() > 2 * DAY;
            return (
              <Facts
                items={[
                  [t("system.version"), s.version],
                  [
                    t("system.newer"),
                    !s.versionCheck ? t("system.checkOff") : newer ? t("system.available", { version: s.latestVersion }) : s.latestVersion ? t("system.upToDate") : t("system.unknown"),
                  ],
                  [
                    t("system.lastBackup"),
                    <span key="backup" className={late ? "text-alert-text" : undefined}>
                      {s.lastBackup ? `${formatMomentWithTime(s.lastBackup.at)} · ${formatSize(s.lastBackup.size)}` : t("system.noBackup")}
                    </span>,
                  ],
                  [
                    t("admin.mail"),
                    !s.mail.configured ? (
                      <Link key="off" to="/admin/mail" className={`underline ${LINK}`}>{t("system.mailOff")}</Link>
                    ) : s.mail.failing > 0 ? (
                      <span key="mail" className="text-alert-text">{t("system.mailFailing", { count: s.mail.failing })} {s.mail.lastError}</span>
                    ) : (
                      t("system.mailOk", { count: s.mail.waiting })
                    ),
                  ],
                ]}
              />
            );
          }}
        </DataState>
      </Section>
      <Section title={t("usage.title")}>
        <p className="text-muted-foreground mb-4 text-sm">{t("usage.detail")}</p>
        <DataState load={usage}>
          {(u) => (
            <ul className="grid gap-3">
              <Share label={t("usage.active")} part={u.activeUsers} whole={u.users} target={80} />
              <Share label={t("usage.nextStep")} part={u.dealsWithNextStep} whole={u.openDeals} target={90} />
              <Share label={t("usage.inTouch")} part={u.customersInTouch} whole={u.customers} target={70} />
              {u.firstImportAt && u.firstDealAt && (
                <li className="text-sm">{t("usage.started", { time: duration(u) })}</li>
              )}
            </ul>
          )}
        </DataState>
      </Section>
    </div>
  );
}

function duration(u: Usage): string {
  const end = Math.max(new Date(u.firstImportAt!).getTime(), new Date(u.firstDealAt!).getTime());
  const minutes = Math.max(1, Math.round((end - new Date(u.startedAt).getTime()) / 60_000));
  const [value, unit] = minutes < 120 ? [minutes, "minute"] : minutes < 2880 ? [minutes / 60, "hour"] : [minutes / 1440, "day"];
  return formatNumber(Math.round(value as number), { style: "unit", unit: unit as string, unitDisplay: "long" });
}

function Share({ label, part, whole, target }: { label: string; part: number; whole: number; target: number }) {
  const { t } = useTranslation();
  const percent = whole > 0 ? Math.round((part / whole) * 100) : null;
  return (
    <li className="grid gap-1 text-sm">
      <div className="flex justify-between gap-3">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{percent === null ? "–" : formatNumber(percent / 100, { style: "percent" })}</span>
      </div>
      <div aria-hidden className="bg-info/20 h-2 rounded-r">
        <div className="bg-info h-full rounded-r" style={{ width: `${percent ?? 0}%` }} />
      </div>
      <span className="text-muted-foreground text-xs">{t("usage.share", { part, whole, target })}</span>
    </li>
  );
}
