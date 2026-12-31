import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-[#d5def3] text-[#2c4478]",
  "bg-[#f1d9d6] text-[#7c2f2b]",
  "bg-[#dfe6d6] text-[#435229]",
  "bg-[#ece0cf] text-[#6b4a1c]",
  "bg-[#e1d9ee] text-[#523b7a]",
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
