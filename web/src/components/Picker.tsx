import { useState, type ComponentProps } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { errorText, useDebounced, useLoad } from "@/hooks/useData";
import { api, ApiError, type Query } from "@/lib/api";
import type { Contact, Deal, Duplicate, Option, Organization } from "@/lib/types";

const SOURCES = {
  organization: {
    path: "/organizations",
    read: (data: { organizations: Organization[] }) =>
      data.organizations.map((o) => ({ id: o.id, name: o.name, detail: o.city })),
  },
  contact: {
    path: "/contacts",
    read: (data: { contacts: Contact[] }) =>
      data.contacts.map((c) => ({ id: c.id, name: contactName(c), detail: c.organizationName ?? c.email })),
  },
  deal: {
    path: "/deals",
    read: (data: { deals: Deal[] }) => data.deals.map((d) => ({ id: d.id, name: d.title, detail: d.organization_name })),
  },
  member: {
    path: "/members",
    read: (data: { id: number; name: string; teamName: string | null }[]) =>
      data.map((m) => ({ id: m.id, name: m.name, detail: m.teamName })),
  },
};
export type PickerKind = keyof typeof SOURCES;

export const contactName = (contact: { firstName: string; lastName: string }) =>
  `${contact.firstName} ${contact.lastName}`.trim();

const NEW = -1;

/** A search box over the whole base, for choosing one record. */
export function Picker({
  kind,
  value,
  onChange,
  query,
  creatable,
  excludeId,
  placeholder,
  ...input
}: {
  kind: PickerKind;
  value: Option | null;
  onChange: (option: Option | null) => void;
  query?: Query;
  /** Offers to create a company with the name that was typed. */
  creatable?: boolean;
  excludeId?: number;
  placeholder?: string;
} & Pick<
  ComponentProps<"input">,
  "id" | "aria-label" | "aria-invalid" | "aria-describedby" | "aria-required" | "autoFocus"
>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const source = SOURCES[kind];
  const load = useLoad<never>(open ? source.path : null, { ...query, search, limit: 20 });
  const settled = !load.loading && search === text.trim();

  const items: Option[] = (load.data ? source.read(load.data) : []).filter((item) => item.id !== excludeId);
  const exists = items.some((item) => item.name.toLowerCase() === search.toLowerCase());
  if (creatable && settled && search && !exists) items.push({ id: NEW, name: search });

  async function choose(option: Option | null) {
    setText("");
    if (option?.id !== NEW) return onChange(option);
    try {
      const created = await api.post<Organization>("/organizations", { name: option.name });
      onChange({ id: created.id, name: created.name });
      toast.success(t("organization.created", { name: created.name }));
    } catch (error) {
      if (error instanceof ApiError && error.code === "possible_duplicate") {
        // Close enough to one we have: take that one, and say so.
        const [match] = error.details.duplicates as Duplicate[];
        onChange({ id: match.id, name: match.name });
        toast.info(t("organization.existingChosen", { name: match.name }));
      } else toast.error(errorText(error));
    }
  }

  return (
    <Combobox.Root
      items={items}
      filter={null}
      value={value}
      onValueChange={choose}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setText("");
      }}
      onInputValueChange={(next, details) => {
        if (details.reason === "input-change") setText(next);
      }}
      itemToStringLabel={(option: Option) => option.name}
      isItemEqualToValue={(a: Option, b: Option) => a.id === b.id}
    >
      <div className="relative">
        <Combobox.Input
          render={<Input />}
          placeholder={placeholder ?? t("picker.placeholder")}
          className="pr-14"
          {...input}
        />
        <div className="text-muted-foreground absolute inset-y-0 right-3 flex items-center gap-1">
          {!input["aria-required"] && (
            <Combobox.Clear aria-label={t("picker.clear")} className="hover:text-foreground p-0.5">
              <X className="size-3.5" />
            </Combobox.Clear>
          )}
          <Combobox.Trigger aria-label={t("picker.open")} className="p-0.5">
            <ChevronDown className="size-4" />
          </Combobox.Trigger>
        </div>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="bg-popover text-popover-foreground ring-foreground/10 max-h-[min(20rem,var(--available-height))] w-(--anchor-width) min-w-56 overflow-y-auto rounded-2xl p-1 text-sm shadow-md ring-1">
            <Combobox.Status className="text-muted-foreground px-3 py-2 text-sm empty:hidden">
              {load.error ? errorText(load.error) : !load.data ? t("common.loading") : null}
            </Combobox.Status>
            <Combobox.Empty className="text-muted-foreground px-3 py-2 text-sm empty:hidden">
              {load.data && settled ? t("picker.nothing") : null}
            </Combobox.Empty>
            <Combobox.List>
              {(item: Option) => (
                <Combobox.Item
                  key={item.id}
                  value={item}
                  // These still answer the previous text: picking one would take the wrong record.
                  disabled={!settled}
                  className="data-highlighted:bg-accent data-disabled:opacity-50 flex cursor-default items-center gap-2 rounded-xl px-3 py-2 outline-none"
                >
                  {item.id === NEW ? (
                    <>
                      <Plus className="size-4 shrink-0" />
                      {t("organization.createNamed", { name: item.name })}
                    </>
                  ) : (
                    <span className="min-w-0">
                      <span className="block truncate">{item.name}</span>
                      {item.detail && (
                        <span className="text-muted-foreground block truncate text-xs">{item.detail}</span>
                      )}
                    </span>
                  )}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
