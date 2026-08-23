import { useState } from "react";
import { Pencil, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";

interface NoteLike {
  id: number;
  content: string;
  authorName: string;
  createdAt: string;
}

interface NotesPanelProps {
  notes: NoteLike[];
  onAdd: (content: string) => Promise<{ error?: string } | void>;
  onUpdate: (id: number, content: string) => Promise<{ error?: string } | void>;
  onDelete: (id: number) => Promise<{ error?: string } | void>;
}

export function NotesPanel({ notes, onAdd, onUpdate, onDelete }: NotesPanelProps) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleAdd() {
    if (!draft.trim()) return;
    setSubmitting(true);
    const res = await onAdd(draft.trim());
    setSubmitting(false);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    } else {
      setDraft("");
    }
  }

  async function handleSaveEdit(id: number) {
    if (!editDraft.trim()) return;
    const res = await onUpdate(id, editDraft.trim());
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    } else {
      setEditingId(null);
    }
  }

  async function handleDelete(id: number) {
    if (!(await confirm("Delete this note?"))) return;
    const res = await onDelete(id);
    if (res && "error" in res && res.error) {
      showToast(res.error, "error");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a note..."
          rows={3}
        />
        <Button onClick={handleAdd} disabled={submitting || !draft.trim()} className="w-fit">
          <Plus /> Add note
        </Button>
      </div>

      {notes.length === 0 ? (
        <p className="text-muted-foreground text-sm">No notes yet.</p>
      ) : (
        <div className="grid gap-3">
          {notes.map((note) => (
            <Card key={note.id}>
              <CardContent className="pt-4">
                {editingId === note.id ? (
                  <div className="grid gap-2">
                    <Textarea value={editDraft} onChange={(e) => setEditDraft(e.target.value)} rows={3} />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleSaveEdit(note.id)}>
                        Save
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm whitespace-pre-wrap">{note.content}</p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-muted-foreground text-xs">
                        {note.authorName} · {new Date(note.createdAt).toLocaleString()}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            setEditingId(note.id);
                            setEditDraft(note.content);
                          }}
                        >
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(note.id)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
