import type { ReactNode } from "react";
import { Globe, Mail, MapPin, Phone } from "lucide-react";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import type { Organization } from "@/lib/types/organization";

/** Website as a link, only for ordinary web addresses. */
export function WebsiteLink({ url }: { url: string }) {
  if (!/^https?:\/\//i.test(url)) return <span className="truncate">{url}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="relative z-1 truncate underline-offset-4 hover:underline"
    >
      {url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}
    </a>
  );
}

export function OrganizationCard({
  organization: org,
  onOpen,
  actions,
}: {
  organization: Organization;
  onOpen: () => void;
  actions: ReactNode;
}) {
  return (
    <li className="bg-tile hover:ring-ring/40 has-[button[data-card-open]:focus-visible]:ring-ring/50 relative flex flex-col gap-4 rounded-[2rem] p-5 transition-shadow hover:ring-2 has-[button[data-card-open]:focus-visible]:ring-3">
      <div className="flex items-start gap-3">
        <PersonAvatar name={org.name} className="size-12" />
        <div className="min-w-0 flex-1 pt-0.5">
          {/* The button covers the whole card; other controls sit above it. */}
          <button
            type="button"
            data-card-open
            onClick={onOpen}
            className="block max-w-full truncate text-left font-semibold outline-none after:absolute after:inset-0 after:rounded-[2rem]"
          >
            {org.name}
          </button>
          {org.industry && <p className="text-muted-foreground truncate text-sm">{org.industry}</p>}
        </div>
      </div>

      <ul className="grid gap-2 text-sm">
        {org.website && (
          <Detail icon={<Globe />}>
            <WebsiteLink url={org.website} />
          </Detail>
        )}
        {org.email && (
          <Detail icon={<Mail />}>
            <a href={`mailto:${org.email}`} className="relative z-1 truncate underline-offset-4 hover:underline">
              {org.email}
            </a>
          </Detail>
        )}
        {org.phone && (
          <Detail icon={<Phone />}>
            <a href={`tel:${org.phone}`} className="relative z-1 truncate underline-offset-4 hover:underline">
              {org.phone}
            </a>
          </Detail>
        )}
        {org.address && (
          <Detail icon={<MapPin />}>
            <span className="truncate">{org.address}</span>
          </Detail>
        )}
      </ul>

      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
        <span className="flex gap-4 text-sm">
          <Count value={Number(org.contactCount ?? 0)} one="contact" many="contacts" />
          <Count value={Number(org.dealCount ?? 0)} one="deal" many="deals" />
        </span>
        <div className="relative z-1">{actions}</div>
      </div>
    </li>
  );
}

function Count({ value, one, many }: { value: number; one: string; many: string }) {
  return (
    <span>
      <span className="font-semibold tabular-nums">{value}</span>{" "}
      <span className="text-muted-foreground">{value === 1 ? one : many}</span>
    </span>
  );
}

function Detail({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="[&_svg]:text-muted-foreground flex min-w-0 items-center gap-2.5 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}
      {children}
    </li>
  );
}
