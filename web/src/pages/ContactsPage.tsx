import { useState } from "react";
import { Download, Plus, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { Choose } from "@/components/fields";
import { ImportDialog } from "@/components/ImportDialog";
import { DataState, EmptyState, PageHeader, Section } from "@/components/Page";
import { Pager, SearchField } from "@/components/PageControls";
import { contactName } from "@/components/Picker";
import { LINK, ScopePills, StatusBadge, useOptions } from "@/components/records/shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useUser } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import { useDebounced, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { useFilters } from "@/hooks/useFilters";
import { apiUrl } from "@/lib/api";
import { formatNumber, formatRelative } from "@/lib/format";
import type { Contact, Pagination, Scope } from "@/lib/types";
import { ReachButtons } from "./OrganizationPage";

export default function ContactsPage() {
  const { t } = useTranslation();
  const user = useUser();
  const { mode } = useContactMode();
  const { edit } = useEditor();
  const { statuses } = useOptions();
  const [importing, setImporting] = useState(false);
  const { filters, page, set } = useFilters({ search: "", status: "", tags: "", scope: "all", reachableBy: "" });
  const search = useDebounced(filters.search);
  const query = { ...filters, search, category: mode, ...(mode === "personal" ? { scope: "all", reachableBy: "" } : {}) };
  const load = useLoad<{ contacts: Contact[]; pagination: Pagination }>("/contacts", { ...query, page });
  const tags = useLoad<{ tags: string[] }>("/contacts/tags/all");
  const tagList = tags.data?.tags ?? [];
  const professional = mode === "professional";
  const canWrite = user.role !== "reader";
  const canExport = professional && (user.role === "admin" || user.role === "manager");
  const filtered = !!(filters.search || filters.status || filters.tags || filters.reachableBy || filters.scope !== "all");

  return (
    <div className="grid gap-6">
      <PageHeader over={load.data && t("contact.count", { count: load.data.pagination.total, value: formatNumber(load.data.pagination.total) })} title={t("nav.contacts")}>
        {canExport && filters.reachableBy && (
          <a href={apiUrl("/contacts/export", query)} className={buttonVariants({ variant: "outline" })}>
            <Download />
            {t("contact.exportList")}
          </a>
        )}
        {canWrite && (
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload />
              {t("import.button")}
            </Button>
            <Button onClick={() => edit("contact")}>
              <Plus />
              {t("contact.add")}
            </Button>
          </>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        <SearchField value={filters.search} onChange={(value) => set({ search: value })} label={t("contact.search")} />
        <Choose aria-label={t("contact.status")} value={filters.status} onChange={(status) => set({ status })} options={statuses} emptyLabel={t("contact.allStatuses")} className="w-44" />
        {tagList.length > 0 && (
          <Choose aria-label={t("contact.tags")} value={filters.tags} onChange={(tag) => set({ tags: tag })} options={tagList.map((tag) => ({ value: tag, label: tag }))} emptyLabel={t("contact.allTags")} className="w-40" />
        )}
        {professional && (
          <>
            <Choose
              aria-label={t("contact.reachable")}
              value={filters.reachableBy}
              onChange={(reachableBy) => set({ reachableBy })}
              options={[
                { value: "email", label: t("contact.reachableByEmail") },
                { value: "phone", label: t("contact.reachableByPhone") },
              ]}
              emptyLabel={t("contact.reachableAny")}
              className="w-56"
            />
            <ScopePills value={filters.scope as Scope} onChange={(scope) => set({ scope })} />
          </>
        )}
      </div>
      <Section>
        <DataState load={load}>
          {({ contacts, pagination }) =>
            contacts.length === 0 ? (
              <EmptyState action={!filtered && canWrite && <Button onClick={() => edit("contact")}>{t("contact.add")}</Button>}>
                {filtered ? t("common.noMatch") : t("contact.none")}
              </EmptyState>
            ) : (
              <div className="grid gap-5">
                <div className="bg-tile overflow-hidden rounded-[1.5rem]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("common.name")}</TableHead>
                        <TableHead className="hidden md:table-cell">{t("common.organization")}</TableHead>
                        <TableHead className="hidden sm:table-cell">{t("contact.status")}</TableHead>
                        <TableHead className="hidden xl:table-cell">{t("contact.tags")}</TableHead>
                        <TableHead className="hidden lg:table-cell">{t("contact.lastContacted")}</TableHead>
                        {professional && <TableHead className="hidden xl:table-cell">{t("common.owner")}</TableHead>}
                        <TableHead><span className="sr-only">{t("contact.reach")}</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {contacts.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="whitespace-normal">
                            <div className="flex items-center gap-3">
                              <PersonAvatar name={contactName(c)} photoUrl={c.photoUrl} className="hidden sm:flex" />
                              <div className="min-w-0">
                                <Link to={`/contacts/${c.id}`} className={`font-medium break-words ${LINK}`}>
                                  {contactName(c)}
                                </Link>
                                <p className="text-muted-foreground text-xs">
                                  {c.position}
                                  {c.organizationName && <span className="md:hidden">{c.position && " · "}{c.organizationName}</span>}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden max-w-52 truncate md:table-cell">
                            {c.organizationId && (
                              <Link to={`/organizations/${c.organizationId}`} className={LINK}>
                                {c.organizationName}
                              </Link>
                            )}
                          </TableCell>
                          <TableCell className="hidden sm:table-cell"><StatusBadge status={c.status} /></TableCell>
                          <TableCell className="hidden xl:table-cell">
                            <div className="flex max-w-56 flex-wrap gap-1">
                              {c.tags.slice(0, 3).map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}
                              {c.tags.length > 3 && <span className="text-muted-foreground text-xs">+{c.tags.length - 3}</span>}
                            </div>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">{c.lastContactedAt && formatRelative(c.lastContactedAt)}</TableCell>
                          {professional && <TableCell className="hidden xl:table-cell">{c.ownerName}</TableCell>}
                          <TableCell><div className="flex justify-end"><ReachButtons name={contactName(c)} email={c.email} phone={c.phone} /></div></TableCell>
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
      {importing && <ImportDialog kind="contacts" onClose={() => setImporting(false)} />}
    </div>
  );
}
