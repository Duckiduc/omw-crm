import { useState } from "react";
import { Lock, Plus, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Choose } from "@/components/fields";
import { ImportDialog } from "@/components/ImportDialog";
import { DataState, EmptyState, PageHeader, Section } from "@/components/Page";
import { Pager, SearchField } from "@/components/PageControls";
import { LINK, ScopePills, TypeBadge, useOptions } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useUser } from "@/hooks/useAuth";
import { useDebounced, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { useFilters } from "@/hooks/useFilters";
import { formatNumber, formatRelative } from "@/lib/format";
import type { Organization, Pagination, Scope } from "@/lib/types";

export default function OrganizationsPage() {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const { organizationTypes } = useOptions();
  const [importing, setImporting] = useState(false);
  const { filters, page, set } = useFilters({ search: "", type: "", scope: "all" });
  const search = useDebounced(filters.search);
  const load = useLoad<{ organizations: Organization[]; pagination: Pagination }>("/organizations", { ...filters, search, page });
  const canWrite = user.role !== "reader";
  const filtered = !!(filters.search || filters.type || filters.scope !== "all");

  return (
    <div className="grid gap-6">
      <PageHeader over={load.data && t("organization.count", { count: load.data.pagination.total, value: formatNumber(load.data.pagination.total) })} title={t("nav.organizations")}>
        {canWrite && (
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload />
              {t("import.button")}
            </Button>
            <Button onClick={() => edit("organization")}>
              <Plus />
              {t("organization.add")}
            </Button>
          </>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={filters.search} onChange={(value) => set({ search: value })} label={t("organization.search")} />
        <Choose aria-label={t("organization.type")} value={filters.type} onChange={(type) => set({ type })} options={organizationTypes} emptyLabel={t("organization.allTypes")} className="w-44" />
        <ScopePills value={filters.scope as Scope} onChange={(scope) => set({ scope })} />
      </div>
      <Section>
        <DataState load={load}>
          {({ organizations, pagination }) =>
            organizations.length === 0 ? (
              <EmptyState action={!filtered && canWrite && <Button onClick={() => edit("organization")}>{t("organization.add")}</Button>}>
                {filtered ? t("common.noMatch") : t("organization.none")}
              </EmptyState>
            ) : (
              <div className="grid gap-5">
                <div className="bg-tile overflow-hidden rounded-[1.5rem]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("common.name")}</TableHead>
                        <TableHead>{t("organization.type")}</TableHead>
                        <TableHead className="hidden lg:table-cell">{t("organization.city")}</TableHead>
                        <TableHead className="hidden md:table-cell">{t("common.owner")}</TableHead>
                        <TableHead className="hidden lg:table-cell">{t("organization.lastExchange")}</TableHead>
                        <TableHead className="hidden text-right xl:table-cell">{t("nav.contacts")}</TableHead>
                        <TableHead className="hidden text-right xl:table-cell">{t("nav.deals")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {organizations.map((o) => (
                        <TableRow key={o.id}>
                          <TableCell className="max-w-64 font-medium whitespace-normal">
                            <Link to={`/organizations/${o.id}`} className={LINK}>
                              {o.name}
                            </Link>
                            {o.isPrivate && <Lock aria-label={t("common.private")} className="text-muted-foreground ml-1.5 inline size-3.5" />}
                          </TableCell>
                          <TableCell><TypeBadge type={o.type} /></TableCell>
                          <TableCell className="hidden lg:table-cell">{o.city}</TableCell>
                          <TableCell className="hidden md:table-cell">{o.ownerName}</TableCell>
                          <TableCell className="hidden lg:table-cell">{o.lastExchangeAt && formatRelative(o.lastExchangeAt)}</TableCell>
                          <TableCell className="hidden text-right tabular-nums xl:table-cell">{o.contactCount}</TableCell>
                          <TableCell className="hidden text-right tabular-nums xl:table-cell">{o.dealCount}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Pager page={pagination.page} totalPages={pagination.totalPages} onChange={(next) => set({ page: next })} />
              </div>
            )
          }
        </DataState>
      </Section>
      {importing && <ImportDialog kind="organizations" onClose={() => setImporting(false)} />}
    </div>
  );
}
