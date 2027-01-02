import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { CheckField, Form, PickerField, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { FilterPills } from "@/components/PageControls";
import { isExchange, shortcutDays, useOptions } from "@/components/records/shared";
import { useUser } from "@/hooks/useAuth";
import { toDay, toMoment, toTime } from "@/lib/format";
import type { Activity, ActivityType, Option } from "@/lib/types";
import type { FormProps } from "./EditorProvider";
import { useSave } from "./useSave";

export function ActivityForm({ record, defaults, onClose }: FormProps<"activity">) {
  const { t } = useTranslation();
  const user = useUser();
  const { activityTypes, plannedTypes } = useOptions();
  const { save } = useSave("/activities", onClose);
  const option = (id: number | null | undefined, name: string | null | undefined): Option | null =>
    id ? { id, name: name ?? "" } : null;
  const due = record?.due_date ? new Date(record.due_date) : null;
  const form = useForm({
    defaultValues: {
      done: record?.completed ?? false,
      type: (record?.type ?? "call") as ActivityType,
      subject: record?.subject ?? "",
      description: record?.description ?? "",
      day: due ? toDay(due) : record ? "" : shortcutDays().tomorrow,
      time: due ? toTime(due) : "09:00",
      endTime: record?.end_at ? toTime(new Date(record.end_at)) : "",
      doneDay: toDay(new Date()),
      direction: record?.direction ?? "out",
      assignee: option(record?.assignee_id, record?.assignee_name) ?? { id: user.id, name: `${user.firstName} ${user.lastName}` },
      organization: option(record?.organization_id, record?.organization_name) ?? defaults.organization ?? null,
      contact: option(record?.contact_id, record?.contact_name) ?? defaults.contact ?? null,
      deal: option(record?.deal_id, record?.deal_title) ?? defaults.deal ?? null,
      isPrivate: record?.is_private ?? false,
    },
  });
  const [done, type, day] = form.watch(["done", "type", "day"]);

  return (
    <FormDialog title={record ? t("activity.edit") : t("activity.add")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async (values) => {
          if (!values.subject.trim() && !values.description.trim()) {
            return form.setError("subject", { message: t("activity.subjectNeeded") }, { shouldFocus: true });
          }
          const today = values.doneDay === toDay(new Date());
          await save<Activity>(record?.id, {
            type: values.type,
            subject: values.subject,
            description: values.description,
            organizationId: values.organization?.id ?? null,
            contactId: values.contact?.id ?? null,
            dealId: values.deal?.id ?? null,
            isPrivate: values.isPrivate,
            ...(done
              ? {
                  direction: isExchange(values.type) ? values.direction : null,
                  ...(record
                    ? {}
                    : { completed: true, completedAt: today ? null : toMoment(values.doneDay, "12:00") }),
                }
              : {
                  dueDate: toMoment(values.day, values.time),
                  endAt: values.type === "meeting" && values.endTime ? toMoment(values.day, values.endTime) : "",
                  ...(values.assignee ? { assigneeId: values.assignee.id } : {}),
                }),
          });
        }}
      >
        {!record && (
          <FilterPills
            label={t("activity.when")}
            options={[
              { value: "planned", label: t("activity.toPlan") },
              { value: "done", label: t("activity.alreadyDone") },
            ]}
            value={done ? "done" : "planned"}
            onChange={(value) => {
              form.setValue("done", value === "done");
              if (value === "planned" && type === "note") form.setValue("type", "call");
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <SelectField name="type" label={t("activity.type")} options={done ? activityTypes : plannedTypes} />
          <TextField name="subject" label={t("activity.subject")} autoFocus={!record} maxLength={255} />
        </div>
        {done ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {!record && (
              <TextField name="doneDay" label={t("activity.doneOn")} type="date" max={toDay(new Date())} required />
            )}
            {isExchange(type) && (
              <SelectField
                name="direction"
                label={t("activity.direction")}
                options={[
                  { value: "out", label: t("direction.out") },
                  { value: "in", label: t("direction.in") },
                ]}
              />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <TextField name="day" label={t("activity.day")} type="date" />
            {day && <TextField name="time" label={t("activity.time")} type="time" />}
            {day && type === "meeting" && <TextField name="endTime" label={t("activity.endTime")} type="time" />}
          </div>
        )}
        <TextField name="description" label={t("activity.details")} multiline />
        <div className="grid gap-4 sm:grid-cols-2">
          <PickerField name="organization" label={t("common.organization")} kind="organization" creatable />
          <PickerField name="contact" label={t("common.contact")} kind="contact" />
          <PickerField name="deal" label={t("common.deal")} kind="deal" />
          {!done && <PickerField name="assignee" label={t("activity.assignee")} kind="member" required />}
        </div>
        <CheckField name="isPrivate" label={t("common.private")} hint={t("activity.privateHint")} />
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}
