import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Choose } from "@/components/fields";
import { DataState, EmptyState, PageHeader, Section } from "@/components/Page";
import { FilterPills, Pager, SearchField } from "@/components/PageControls";
import { ActivityRow } from "@/components/records/ActivityRow";
import { ScopePills, useOptions } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useDebounced, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { useFilters } from "@/hooks/useFilters";
import type { Activity, Pagination, Scope } from "@/lib/types";

export default function ActivitiesPage() {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const { activityTypes } = useOptions();
  const { filters, page, set } = useFilters({ search: "", type: "", completed: "false", scope: "me" });
  const search = useDebounced(filters.search);
  const load = useLoad<{ activities: Activity[]; pagination: Pagination }>("/activities", { ...filters, search, page });
  return (
    <div className="grid gap-6">
      <PageHeader title={t("nav.activities")}>
        {user.role !== "reader" && (
          <Button onClick={() => edit("activity")}>
            <Plus />
            {t("activity.add")}
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={filters.search} onChange={(value) => set({ search: value })} label={t("activity.search")} />
        <Choose aria-label={t("activity.type")} value={filters.type} onChange={(type) => set({ type })} options={activityTypes} emptyLabel={t("activity.allTypes")} className="w-40" />
        <FilterPills
          label={t("activity.state")}
          options={[
            { value: "false", label: t("activity.toDo") },
            { value: "true", label: t("activity.done") },
          ]}
          value={filters.completed}
          onChange={(completed) => set({ completed })}
        />
        <ScopePills value={filters.scope as Scope} onChange={(scope) => set({ scope })} />
      </div>
      <Section>
        <DataState load={load}>
          {({ activities, pagination }) =>
            activities.length === 0 ? (
              <EmptyState>{filters.completed === "false" && !filters.search && !filters.type ? t("activity.none") : t("common.noMatch")}</EmptyState>
            ) : (
              <div className="grid gap-5">
                <ul className="grid gap-2">
                  {activities.map((activity) => (
                    <ActivityRow key={activity.id} activity={activity} />
                  ))}
                </ul>
                <Pager page={pagination.page} totalPages={pagination.totalPages} onChange={(next) => set({ page: next })} />
              </div>
            )
          }
        </DataState>
      </Section>
    </div>
  );
}
