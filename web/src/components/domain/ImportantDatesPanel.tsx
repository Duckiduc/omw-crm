import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/domain/DatePicker";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { ContactImportantDate } from "@/lib/types/contact";

interface ImportantDatesPanelProps {
  dates: ContactImportantDate[];
  onAdd: (label: string, date: string) => Promise<{ error?: string } | void>;
  onDelete: (id: number) => Promise<{ error?: string } | void>;
}

function nextOccurrence(date: string): Date {
  const parsed = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const next = new Date(today.getFullYear(), parsed.getMonth(), parsed.getDate());
  if (next < today) next.setFullYear(next.getFullYear() + 1);
  return next;
}

export function ImportantDatesPanel({ dates, onAdd, onDelete }: ImportantDatesPanelProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleAdd() {
    if (!label.trim() || !date) return;
    setSubmitting(true);
    const res = await onAdd(label.trim(), date);
    setSubmitting(false);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    } else {
      setLabel("");
      setDate("");
    }
  }

  async function handleDelete(id: number) {
    if (!(await confirm("Delete this date?"))) return;
    const res = await onDelete(id);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    }
  }

  const sorted = [...dates].sort(
    (a, b) => nextOccurrence(a.date).getTime() - nextOccurrence(b.date).getTime(),
  );

  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. Birthday)" />
        <DatePicker value={date} onChange={setDate} className="w-40" />
        <Button onClick={handleAdd} disabled={submitting || !label.trim() || !date}>
          <Plus /> Add
        </Button>
      </div>

      {sorted.length === 0 ? (
        <p className="text-muted-foreground text-sm">No important dates yet.</p>
      ) : (
        <div className="grid gap-2">
          {sorted.map((d) => (
            <Card key={d.id}>
              <CardContent className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium">{d.label}</p>
                  <p className="text-muted-foreground text-xs">{d.date}</p>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(d.id)}>
                  <Trash2 />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
