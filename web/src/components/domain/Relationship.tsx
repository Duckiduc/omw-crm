import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RELATIONSHIP_OPTIONS, getRelationshipOption } from "@/lib/relationship";
import type { ContactRelationship } from "@/lib/types/contact";
import { cn } from "@/lib/utils";

export function RelationshipBadge({ relationship }: { relationship: ContactRelationship }) {
  const option = getRelationshipOption(relationship);
  return (
    <Badge variant="outline" className={cn("border-transparent", option.className)}>
      {option.label}
    </Badge>
  );
}

export function RelationshipSelect({
  value,
  onValueChange,
  placeholder = "Relationship",
}: {
  value: ContactRelationship | "";
  onValueChange: (value: ContactRelationship | "") => void;
  placeholder?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onValueChange((v as ContactRelationship | "") ?? "")}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {RELATIONSHIP_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
