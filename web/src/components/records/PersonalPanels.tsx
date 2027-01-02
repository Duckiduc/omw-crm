import { useState, type FormEvent, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Section } from "@/components/Page";
import { Picker } from "@/components/Picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAction, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatDay } from "@/lib/format";
import type { Option } from "@/lib/types";
import { LINK } from "./shared";

function Item({ children, name, path }: { children: ReactNode; name: string; path: string }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  return (
    <li className="bg-tile flex items-center gap-3 rounded-2xl p-3 text-sm">
      <div className="min-w-0 flex-1">{children}</div>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={busy}
        aria-label={t("common.deleteNamed", { name })}
        onClick={() => void run(() => api.delete(path), t("common.deleted"))}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

function AddForm({ ready, onAdd, children }: { ready: boolean; onAdd: () => Promise<unknown>; children: ReactNode }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void run(onAdd);
      }}
    >
      {children}
      <Button type="submit" variant="outline" disabled={busy || !ready}>
        <Plus />
        {t("common.add")}
      </Button>
    </form>
  );
}

/** Dates, gift ideas and relatives, kept for personal contacts only. */
export function PersonalPanels({ contactId }: { contactId: number }) {
  return (
    <>
      <ImportantDates contactId={contactId} />
      <GiftIdeas contactId={contactId} />
      <Relatives contactId={contactId} />
    </>
  );
}

function ImportantDates({ contactId }: { contactId: number }) {
  const { t } = useTranslation();
  const { data } = useLoad<{ importantDates: { id: number; label: string; date: string }[] }>(`/contact-important-dates/contact/${contactId}`);
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  return (
    <Section title={t("personal.importantDates")}>
      <ul className="grid gap-2">
        {data?.importantDates.map((item) => (
          <Item key={item.id} name={item.label} path={`/contact-important-dates/${item.id}`}>
            {item.label} · {formatDay(item.date)}
          </Item>
        ))}
      </ul>
      <AddForm
        ready={!!label.trim() && !!date}
        onAdd={async () => {
          await api.post("/contact-important-dates", { contactId, label: label.trim(), date });
          setLabel("");
          setDate("");
        }}
      >
        <Input aria-label={t("personal.occasion")} placeholder={t("personal.occasion")} value={label} onChange={(e) => setLabel(e.target.value)} className="w-40 flex-1" />
        <Input type="date" aria-label={t("personal.date")} value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
      </AddForm>
    </Section>
  );
}

function GiftIdeas({ contactId }: { contactId: number }) {
  const { t } = useTranslation();
  const { run } = useAction();
  const { data } = useLoad<{ giftIdeas: { id: number; description: string; occasion: string | null; purchased: boolean }[] }>(
    `/contact-gift-ideas/contact/${contactId}`,
  );
  const [description, setDescription] = useState("");
  return (
    <Section title={t("personal.giftIdeas")}>
      <ul className="grid gap-2">
        {data?.giftIdeas.map((idea) => (
          <Item key={idea.id} name={idea.description} path={`/contact-gift-ideas/${idea.id}`}>
            <label className="flex items-center gap-2.5">
              <Checkbox
                checked={idea.purchased}
                onCheckedChange={(purchased) => void run(() => api.put(`/contact-gift-ideas/${idea.id}`, { purchased }))}
              />
              <span className={idea.purchased ? "text-muted-foreground line-through" : undefined}>
                {[idea.description, idea.occasion].filter(Boolean).join(" · ")}
              </span>
            </label>
          </Item>
        ))}
      </ul>
      <AddForm
        ready={!!description.trim()}
        onAdd={async () => {
          await api.post("/contact-gift-ideas", { contactId, description: description.trim() });
          setDescription("");
        }}
      >
        <Input aria-label={t("personal.giftIdea")} placeholder={t("personal.giftIdea")} value={description} onChange={(e) => setDescription(e.target.value)} className="w-40 flex-1" />
      </AddForm>
    </Section>
  );
}

interface Relative {
  id: number;
  contactId: number;
  relatedContactId: number;
  label: string;
  contactName: string;
  relatedContactName: string;
}

function Relatives({ contactId }: { contactId: number }) {
  const { t } = useTranslation();
  const { data } = useLoad<{ relationships: Relative[] }>(`/contact-relationships/contact/${contactId}`);
  const [person, setPerson] = useState<Option | null>(null);
  const [label, setLabel] = useState("");
  return (
    <Section title={t("personal.relatives")}>
      <ul className="grid gap-2">
        {data?.relationships.map((item) => {
          const [id, name] = item.contactId === contactId ? [item.relatedContactId, item.relatedContactName] : [item.contactId, item.contactName];
          return (
            <Item key={item.id} name={name} path={`/contact-relationships/${item.id}`}>
              <Link to={`/contacts/${id}`} className={LINK}>
                {name}
              </Link>
              <span className="text-muted-foreground"> · {item.label}</span>
            </Item>
          );
        })}
      </ul>
      <AddForm
        ready={!!person && !!label.trim()}
        onAdd={async () => {
          await api.post("/contact-relationships", { contactId, relatedContactId: person!.id, label: label.trim() });
          setPerson(null);
          setLabel("");
        }}
      >
        <div className="min-w-44 flex-1">
          <Picker kind="contact" aria-label={t("personal.person")} placeholder={t("personal.person")} query={{ category: "personal" }} excludeId={contactId} value={person} onChange={setPerson} />
        </div>
        <Input aria-label={t("personal.link")} placeholder={t("personal.link")} value={label} onChange={(e) => setLabel(e.target.value)} className="w-32" />
      </AddForm>
    </Section>
  );
}
