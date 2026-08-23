import { useState } from "react";
import { Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { ContactRelationshipLink } from "@/lib/types/contact";

interface RelatedPeoplePanelProps {
  contactId: number;
  relationships: ContactRelationshipLink[];
  availableContacts: { id: number; name: string }[];
  onAdd: (relatedContactId: number, label: string) => Promise<{ error?: string } | void>;
  onDelete: (id: number) => Promise<{ error?: string } | void>;
}

export function RelatedPeoplePanel({
  contactId,
  relationships,
  availableContacts,
  onAdd,
  onDelete,
}: RelatedPeoplePanelProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [relatedContactId, setRelatedContactId] = useState("");
  const [label, setLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleAdd() {
    if (!relatedContactId || !label.trim()) return;
    setSubmitting(true);
    const res = await onAdd(Number(relatedContactId), label.trim());
    setSubmitting(false);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    } else {
      setRelatedContactId("");
      setLabel("");
    }
  }

  async function handleDelete(id: number) {
    if (!(await confirm("Remove this link?"))) return;
    const res = await onDelete(id);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <Select value={relatedContactId} onValueChange={(v) => setRelatedContactId(v ?? "")}>
          <SelectTrigger className="flex-1">
            <SelectValue placeholder="Select a person" />
          </SelectTrigger>
          <SelectContent>
            {availableContacts.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Spouse" className="w-40" />
        <Button onClick={handleAdd} disabled={submitting || !relatedContactId || !label.trim()}>
          <Plus /> Add
        </Button>
      </div>

      {relationships.length === 0 ? (
        <p className="text-muted-foreground text-sm">No linked people yet.</p>
      ) : (
        <div className="grid gap-2">
          {relationships.map((rel) => {
            const otherName = rel.contactId === contactId ? rel.relatedContactName : rel.contactName;
            return (
              <Card key={rel.id}>
                <CardContent className="flex items-center justify-between py-3">
                  <div>
                    <p className="text-sm font-medium">{otherName}</p>
                    <p className="text-muted-foreground text-xs">{rel.label}</p>
                  </div>
                  <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(rel.id)}>
                    <Trash2 />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
