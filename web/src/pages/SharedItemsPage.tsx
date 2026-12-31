import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SharedItems } from "@/components/domain/SharedItems";
import { sharesApi } from "@/lib/api/shares";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { Share, ShareableType } from "@/lib/types/share";

export default function SharedItemsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [shares, setShares] = useState<Share[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [directionFilter, setDirectionFilter] = useState<"all" | "shared-with-me" | "shared-by-me">("all");
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    const res = await sharesApi.all({
      resource_type: (typeFilter || undefined) as ShareableType | undefined,
    });
    if (res.data) {
      const filtered =
        directionFilter === "all"
          ? res.data
          : res.data.filter((s) => (directionFilter === "shared-with-me") === s.isSharedWithMe);
      setShares(filtered);
    } else {
      showToast(res.error ?? "Failed to load shared items", "error");
    }
    setIsLoading(false);
  }, [typeFilter, directionFilter, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRemove(id: number) {
    if (!(await confirm("Remove this share?"))) return;
    const res = await sharesApi.remove(id);
    if (res.data) {
      showToast("Share removed", "success");
      load();
    } else {
      showToast(res.error ?? "Failed to remove share", "error");
    }
  }

  const sharedWithMeCount = shares.filter((s) => s.isSharedWithMe).length;
  const sharedByMeCount = shares.filter((s) => !s.isSharedWithMe).length;

  return (
    <div className="grid gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Shared Items</h1>

      <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold">{sharedWithMeCount}</div>
            <p className="text-muted-foreground text-xs">Shared with me</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="text-2xl font-bold">{sharedByMeCount}</div>
            <p className="text-muted-foreground text-xs">Shared by me</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-44">
          <Select value={directionFilter} onValueChange={(v) => setDirectionFilter((v as typeof directionFilter) ?? "all")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All directions</SelectItem>
              <SelectItem value="shared-with-me">Shared with me</SelectItem>
              <SelectItem value="shared-by-me">Shared by me</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v ?? "")}>
            <SelectTrigger>
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All types</SelectItem>
              <SelectItem value="contact">Contact</SelectItem>
              <SelectItem value="activity">Activity</SelectItem>
              <SelectItem value="deal">Deal</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <p className="text-muted-foreground p-6 text-center text-sm">Loading...</p>
          ) : (
            <SharedItems shares={shares} onRemove={handleRemove} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
