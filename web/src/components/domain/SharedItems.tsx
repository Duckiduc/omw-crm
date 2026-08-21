import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Share } from "@/lib/types/share";

const RESOURCE_ROUTES: Record<string, string> = {
  contact: "/contacts",
  activity: "/activities",
};

export function SharedItems({ shares, onRemove }: { shares: Share[]; onRemove?: (id: number) => void }) {
  const navigate = useNavigate();

  if (shares.length === 0) {
    return <p className="text-muted-foreground p-6 text-center text-sm">No shared items.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Item</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Direction</TableHead>
          <TableHead>With / By</TableHead>
          <TableHead>Permission</TableHead>
          <TableHead className="w-16" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {shares.map((share) => {
          const route = RESOURCE_ROUTES[share.resourceType];
          return (
            <TableRow
              key={share.id}
              className={route ? "cursor-pointer" : undefined}
              onClick={() => route && navigate(`${route}/${share.resourceId}`)}
            >
              <TableCell className="font-medium">{share.resourceTitle}</TableCell>
              <TableCell>
                <Badge variant="secondary" className="capitalize">
                  {share.resourceType}
                </Badge>
              </TableCell>
              <TableCell>{share.isSharedWithMe ? "Shared with me" : "Shared by me"}</TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {share.isSharedWithMe
                  ? `${share.ownerFirstName ?? ""} ${share.ownerLastName ?? ""}`
                  : `${share.sharedWithFirstName ?? ""} ${share.sharedWithLastName ?? ""}`}
              </TableCell>
              <TableCell className="capitalize">{share.permissions}</TableCell>
              <TableCell onClick={(e) => e.stopPropagation()}>
                {!share.isSharedWithMe && onRemove && (
                  <Button variant="ghost" size="icon-sm" onClick={() => onRemove(share.id)}>
                    <Trash2 />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
