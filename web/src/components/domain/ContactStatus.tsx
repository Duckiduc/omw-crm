import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CONTACT_STATUS_OPTIONS, getContactStatusOption } from "@/lib/contactStatus";
import type { ContactStatus } from "@/lib/types/contact";
import { cn } from "@/lib/utils";

export function ContactStatusBadge({ status }: { status: ContactStatus }) {
  const option = getContactStatusOption(status);
  return (
    <Badge variant="outline" className={cn("border-transparent", option.className)}>
      {option.label}
    </Badge>
  );
}

export function ContactStatusSelect({
  value,
  onValueChange,
  placeholder = "Status",
}: {
  value: ContactStatus | "";
  onValueChange: (value: ContactStatus | "") => void;
  placeholder?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onValueChange((v as ContactStatus | "") ?? "")}
    >
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="">All statuses</SelectItem>
        {CONTACT_STATUS_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
