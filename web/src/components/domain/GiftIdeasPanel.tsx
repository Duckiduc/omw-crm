import { useState } from "react";
import { Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { ContactGiftIdea } from "@/lib/types/contact";

interface GiftIdeasPanelProps {
  giftIdeas: ContactGiftIdea[];
  onAdd: (description: string, occasion: string) => Promise<{ error?: string } | void>;
  onTogglePurchased: (id: number, purchased: boolean) => Promise<{ error?: string } | void>;
  onDelete: (id: number) => Promise<{ error?: string } | void>;
}

export function GiftIdeasPanel({ giftIdeas, onAdd, onTogglePurchased, onDelete }: GiftIdeasPanelProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [description, setDescription] = useState("");
  const [occasion, setOccasion] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleAdd() {
    if (!description.trim()) return;
    setSubmitting(true);
    const res = await onAdd(description.trim(), occasion.trim());
    setSubmitting(false);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    } else {
      setDescription("");
      setOccasion("");
    }
  }

  async function handleDelete(id: number) {
    if (!(await confirm("Delete this gift idea?"))) return;
    const res = await onDelete(id);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Gift idea" />
        <Input
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          placeholder="Occasion (optional)"
          className="w-40"
        />
        <Button onClick={handleAdd} disabled={submitting || !description.trim()}>
          <Plus /> Add
        </Button>
      </div>

      {giftIdeas.length === 0 ? (
        <p className="text-muted-foreground text-sm">No gift ideas yet.</p>
      ) : (
        <div className="grid gap-2">
          {giftIdeas.map((idea) => (
            <Card key={idea.id}>
              <CardContent className="flex items-center justify-between py-3">
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={idea.purchased}
                    onCheckedChange={(checked) => onTogglePurchased(idea.id, checked === true)}
                  />
                  <div>
                    <p className={`text-sm font-medium ${idea.purchased ? "text-muted-foreground line-through" : ""}`}>
                      {idea.description}
                    </p>
                    {idea.occasion && <p className="text-muted-foreground text-xs">{idea.occasion}</p>}
                  </div>
                </label>
                <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(idea.id)}>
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
