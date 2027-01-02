import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/FormDialog";
import { FilterPills } from "@/components/PageControls";
import { NextStepFields } from "@/components/records/NextStepFields";
import { isExchange, NO_NEXT_STEP, planNextStep } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { Activity, Direction } from "@/lib/types";

/** Ticks an activity off: how it went, then what comes next. Both can be left empty. */
export function CompleteDialog({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const [result, setResult] = useState("");
  const [direction, setDirection] = useState<Direction>(activity.direction ?? "out");
  const [next, setNext] = useState(NO_NEXT_STEP);

  async function save() {
    const done = await run(async () => {
      if (result.trim()) await api.post("/activity-notes", { activityId: activity.id, content: result.trim() });
      return api.patch(`/activities/${activity.id}/complete`, {
        completed: true,
        direction: isExchange(activity.type) ? direction : null,
      });
    }, t("activity.completed"));
    if (!done) return;
    onClose();
    if (next.day) {
      const ids = {
        organizationId: activity.organization_id ?? undefined,
        contactId: activity.contact_id ?? undefined,
        dealId: activity.deal_id ?? undefined,
      };
      await run(() => planNextStep(next, ids, activity.subject || t(`activityType.${next.type}`)), t("nextStep.planned"));
    }
  }

  return (
    <FormDialog title={t("activity.complete")} description={activity.subject} onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Textarea
          autoFocus
          aria-label={t("activity.result")}
          placeholder={t("activity.result")}
          value={result}
          onChange={(e) => setResult(e.target.value)}
          rows={3}
        />
        {isExchange(activity.type) && (
          <FilterPills
            label={t("activity.direction")}
            options={(["out", "in"] as const).map((value) => ({ value, label: t(`direction.${value}`) }))}
            value={direction}
            onChange={setDirection}
          />
        )}
        <NextStepFields value={next} onChange={setNext} />
        <Button type="submit" disabled={busy}>
          {t("activity.completeButton")}
        </Button>
      </form>
    </FormDialog>
  );
}
