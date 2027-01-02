import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Choose } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay, toDay } from "@/lib/format";
import type { ActivityType } from "@/lib/types";
import { shortcutDays, useOptions, type NextStep } from "./shared";

/** Tomorrow, next week, next month or a chosen day, then what to do. */
export function NextStepFields({ value, onChange }: { value: NextStep; onChange: (next: NextStep) => void }) {
  const { t } = useTranslation();
  const { plannedTypes } = useOptions();
  const id = useId();
  const days = shortcutDays();
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-medium">{t("nextStep.title")}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        {(["tomorrow", "nextWeek", "nextMonth"] as const).map((key) => (
          <Button
            key={key}
            type="button"
            variant={value.day === days[key] ? "default" : "outline"}
            aria-pressed={value.day === days[key]}
            title={formatDay(days[key])}
            onClick={() => onChange({ ...value, day: value.day === days[key] ? "" : days[key] })}
          >
            {t(`nextStep.${key}`)}
          </Button>
        ))}
        <Input
          type="date"
          aria-label={t("nextStep.otherDay")}
          min={toDay(new Date())}
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
          className="w-40"
        />
      </div>
      {value.day && (
        <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
          <Choose
            aria-label={t("activity.type")}
            value={value.type}
            onChange={(type) => onChange({ ...value, type: type as ActivityType })}
            options={plannedTypes}
          />
          <Input
            id={id}
            aria-label={t("nextStep.subject")}
            placeholder={t("nextStep.subject")}
            maxLength={255}
            value={value.subject}
            onChange={(e) => onChange({ ...value, subject: e.target.value })}
          />
        </div>
      )}
    </fieldset>
  );
}
