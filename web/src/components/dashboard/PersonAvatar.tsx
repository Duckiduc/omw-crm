import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-[#cfe3f2] text-[#1d4a6b]",
  "bg-[#f7d3c8] text-[#7d2c19]",
  "bg-[#c9e6d8] text-[#0f4c39]",
  "bg-[#fbe2ae] text-[#654300]",
  "bg-[#e6d6e8] text-[#5a2f61]",
];

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  return ((words[0]?.[0] ?? "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

export function PersonAvatar({
  name,
  photoUrl,
  className,
}: {
  name: string;
  photoUrl?: string | null;
  className?: string;
}) {
  const hash = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return (
    <Avatar className={cn("size-10 ring-2 ring-tile after:hidden", className)}>
      <AvatarImage src={photoUrl ?? undefined} alt="" />
      <AvatarFallback className={cn("text-xs font-semibold", TINTS[hash % TINTS.length])}>
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
