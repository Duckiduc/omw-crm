import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sharesApi } from "@/lib/api/shares";
import { useToast } from "@/hooks/useToast";
import type { ShareableType, SharePermission, ShareUser } from "@/lib/types/share";

interface ShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceType: ShareableType;
  resourceId: number;
  resourceLabel: string;
}

export function ShareModal({ open, onOpenChange, resourceType, resourceId, resourceLabel }: ShareModalProps) {
  const { showToast } = useToast();
  const [users, setUsers] = useState<ShareUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [permission, setPermission] = useState<SharePermission>("read");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      sharesApi.usersForSharing().then((res) => res.data && setUsers(res.data));
      setSelectedUserId("");
      setPermission("read");
    }
  }, [open]);

  async function handleShare() {
    if (!selectedUserId) return;
    setSubmitting(true);
    const res = await sharesApi.create({
      resourceType,
      resourceId,
      sharedWithUserId: Number(selectedUserId),
      permission,
    });
    setSubmitting(false);
    if (res.data) {
      showToast("Shared successfully", "success");
      onOpenChange(false);
    } else {
      showToast(res.error ?? "Failed to share", "error");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share {resourceLabel}</DialogTitle>
          <DialogDescription>Give another user access to this {resourceType}.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <label className="text-sm font-medium">User</label>
            <Select value={selectedUserId} onValueChange={(v) => setSelectedUserId(v ?? "")}>
              <SelectTrigger>
                <SelectValue placeholder="Select a user" />
              </SelectTrigger>
              <SelectContent>
                {users.map((user) => (
                  <SelectItem key={user.id} value={String(user.id)}>
                    {user.firstName} {user.lastName} ({user.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <label className="text-sm font-medium">Permission</label>
            <Select value={permission} onValueChange={(v) => setPermission((v as SharePermission) ?? "read")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="read">Read only</SelectItem>
                <SelectItem value="write">Read &amp; write</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleShare} disabled={!selectedUserId || submitting}>
            Share
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
