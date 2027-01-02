import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { DataState, Facts, PageHeader, Section, Tile } from "@/components/Page";
import { Choose } from "@/components/fields";
import { QuickLog } from "@/components/records/QuickLog";
import { RecordActions } from "@/components/records/RecordActions";
import { LINK, RecordLinks, StageBadge } from "@/components/records/shared";
import { Timeline } from "@/components/records/Timeline";
import { Badge } from "@/components/ui/badge";
import { useUser } from "@/hooks/useAuth";
import { useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { formatDay, formatMoment, formatMoney, isPast } from "@/lib/format";
import type { DealDetail, Stage } from "@/lib/types";

export default function DealPage() {
  const { id } = useParams();
  const load = useLoad<DealDetail>(`/deals/${id}`);
  return <DataState load={load}>{(deal) => <Detail key={deal.id} deal={deal} />}</DataState>;
}

function Detail({ deal: d }: { deal: DealDetail }) {
  const { t } = useTranslation();
  const user = useUser();
  const { edit, moveDeal } = useEditor();
  const stages = useLoad<Stage[]>("/deals/stages");
  const canWrite = user.role !== "reader";
  const open = d.stage_kind === "open";
  const option = (id: number | null, name: string | null) => (id ? { id, name: name ?? "" } : null);

  return (
    <div className="grid gap-6">
      <PageHeader
        over={
          <span className="flex flex-wrap items-center gap-2">
            {!d.can_edit && <StageBadge name={d.stage_name} kind={d.stage_kind} />}
            {d.is_private && (
              <Badge variant="outline">
                <Lock /> {t("common.private")}
              </Badge>
            )}
            <span>
              <RecordLinks
                organization={{ id: d.organization_id, name: d.organization_name }}
                contact={{ id: d.contact_id, name: d.contact_name }}
              />
            </span>
          </span>
        }
        title={d.title}
      >
        {d.can_edit && (
          <>
            <Choose
              aria-label={t("deal.stage")}
              className="bg-tile w-48"
              value={String(d.stage_id)}
              options={(stages.data ?? [{ id: d.stage_id, name: d.stage_name } as Stage]).map((stage) => ({ value: String(stage.id), label: stage.name }))}
              onChange={(next) => {
                const stage = stages.data?.find((s) => String(s.id) === next);
                if (stage && stage.id !== d.stage_id) void moveDeal(d, stage);
              }}
            />
            <RecordActions kind="deal" record={d} name={d.title} />
          </>
        )}
      </PageHeader>

      {open && d.no_next_step && (
        <div className="bg-tile text-alert-text flex flex-wrap items-center justify-between gap-2 rounded-2xl p-4 text-sm font-medium">
          {t("deal.noNextStepLong")}
          {canWrite && (
            <button
              type="button"
              className={`text-foreground underline ${LINK}`}
              onClick={() =>
                edit("activity", {
                  defaults: {
                    deal: { id: d.id, name: d.title },
                    organization: option(d.organization_id, d.organization_name),
                    contact: option(d.contact_id, d.contact_name),
                  },
                })
              }
            >
              {t("nextStep.plan")}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={t("deal.amount")} detail={t("deal.beforeTax")}>{formatMoney(d.value, d.currency)}</Tile>
        {open ? (
          <Tile label={t("deal.probability")} detail={formatMoney((Number(d.value) * d.effective_probability) / 100, d.currency)}>
            {d.effective_probability} %
          </Tile>
        ) : (
          <Tile label={t("deal.closedOn")} detail={d.lost_reason}>{d.closed_at ? formatMoment(d.closed_at) : "–"}</Tile>
        )}
        <Tile label={t("deal.expectedClose")} detail={open && isPast(d.expected_close_date) && <span className="text-alert-text">{t("deal.closeDatePassed")}</span>}>
          {d.expected_close_date ? formatDay(d.expected_close_date) : "–"}
        </Tile>
        <Tile label={t("common.owner")}>{d.owner_name}</Tile>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-6">
          {canWrite && <QuickLog dealId={d.id} />}
          <Timeline ids={{ dealId: d.id }} />
        </div>
        <div className="grid gap-6">
          <Section title={t("deal.stageHistory")}>
            <ol className="grid gap-3 text-sm">
              {d.stageHistory.map((step) => (
                <li key={step.changedAt} className="flex justify-between gap-3">
                  <div>
                    <span className="font-medium">{step.stage}</span>
                    <p className="text-muted-foreground text-xs">{[formatMoment(step.changedAt), step.userName].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className="text-muted-foreground text-xs">{t("deal.days", { count: Math.floor(step.days) })}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title={t("common.details")}>
            <Facts
              items={[
                [t("deal.createdOn"), formatMoment(d.created_at)],
                [t("deal.lostReason"), d.lost_reason],
                [t("common.notes"), d.notes],
              ]}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
