import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FilterPills } from "@/components/PageControls";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { ActivityType, Direction } from "@/lib/types";
import { NextStepFields } from "./NextStepFields";
import { isExchange, NO_NEXT_STEP, planNextStep, type RecordIds } from "./shared";

const TYPES = ["call", "note", "email", "meeting"] as const;

/** Writes down what just happened, and what comes next, without leaving the page. */
export function QuickLog(ids: RecordIds) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const [type, setType] = useState<ActivityType>("call");
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<Direction>("out");
  const [next, setNext] = useState(NO_NEXT_STEP);

  async function save() {
    const logged = await run(
      () =>
        api.post("/activities", {
          ...ids,
          type,
          description: text.trim(),
          completed: true,
          direction: isExchange(type) ? direction : null,
        }),
      t("quickLog.saved"),
    );
    if (!logged) return;
    setText("");
    setNext(NO_NEXT_STEP);
    // Separate, so a problem here never makes someone log the same call twice.
    if (next.day) await run(() => planNextStep(next, ids, t(`activityType.${next.type}`)), t("nextStep.planned"));
  }

  return (
    <form
      aria-label={t("quickLog.title")}
      className="bg-tile grid gap-4 rounded-[1.5rem] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <FilterPills
          label={t("activity.type")}
          options={TYPES.map((value) => ({ value, label: t(`activityType.${value}`) }))}
          value={type as (typeof TYPES)[number]}
          onChange={setType}
        />
        {isExchange(type) && (
          <FilterPills
            label={t("activity.direction")}
            options={(["out", "in"] as const).map((value) => ({ value, label: t(`direction.${value}`) }))}
            value={direction}
            onChange={setDirection}
          />
        )}
      </div>
      <Textarea
        aria-label={t("quickLog.text")}
        placeholder={t("quickLog.text")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
      />
      <NextStepFields value={next} onChange={setNext} />
      <Button type="submit" disabled={busy || !text.trim()} className="justify-self-start">
        {t("common.save")}
      </Button>
    </form>
  );
}
