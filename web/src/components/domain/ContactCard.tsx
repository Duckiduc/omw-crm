import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Building2, Cake, Mail, Phone } from "lucide-react";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { ContactStatusBadge } from "@/components/domain/ContactStatus";
import { RelationshipBadge } from "@/components/domain/Relationship";
import { Badge } from "@/components/ui/badge";
import { formatCalendarDate, formatDate } from "@/lib/dashboard";
import type { Contact } from "@/lib/types/contact";

const MAX_TAGS = 3;

export function ContactCard({ contact, actions }: { contact: Contact; actions: ReactNode }) {
  const name = `${contact.firstName} ${contact.lastName}`;
  const personal = contact.category === "personal";
  const hiddenTags = contact.tags.length - MAX_TAGS;
  return (
    <li className="bg-tile hover:ring-ring/40 focus-within:ring-ring/50 relative flex flex-col gap-4 rounded-[2rem] p-5 transition-shadow hover:ring-2 has-[a[data-card-link]:focus-visible]:ring-3">
      <div className="flex items-start gap-3">
        <PersonAvatar name={name} photoUrl={contact.photoUrl} className="size-12" />
        <div className="min-w-0 flex-1 pt-0.5">
          {/* The link covers the whole card; other controls sit above it. */}
          <Link
            to={`/contacts/${contact.id}`}
            data-card-link
            className="block truncate font-semibold outline-none after:absolute after:inset-0 after:rounded-[2rem]"
          >
            {name}
          </Link>
          {contact.position && !personal && (
            <p className="text-muted-foreground truncate text-sm">{contact.position}</p>
          )}
        </div>
        {!personal && <ContactStatusBadge status={contact.status} />}
        {personal && contact.relationship && <RelationshipBadge relationship={contact.relationship} />}
      </div>

      <ul className="grid gap-2 text-sm">
        {!personal && contact.organizationName && (
          <Detail icon={<Building2 />}>
            <span className="truncate">{contact.organizationName}</span>
          </Detail>
        )}
        {contact.email && (
          <Detail icon={<Mail />}>
            <a href={`mailto:${contact.email}`} className="relative z-1 truncate underline-offset-4 hover:underline">
              {contact.email}
            </a>
          </Detail>
        )}
        {contact.phone && (
          <Detail icon={<Phone />}>
            <a href={`tel:${contact.phone}`} className="relative z-1 truncate underline-offset-4 hover:underline">
              {contact.phone}
            </a>
          </Detail>
        )}
        {personal && contact.birthday && <Detail icon={<Cake />}>{formatCalendarDate(contact.birthday)}</Detail>}
      </ul>

      {(contact.tags.length > 0 || contact.isSharedWithMe) && (
        <div className="flex flex-wrap gap-1.5">
          {contact.isSharedWithMe && <Badge variant="outline">Shared with you</Badge>}
          {contact.tags.slice(0, MAX_TAGS).map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
          {hiddenTags > 0 && <Badge variant="secondary">+{hiddenTags}</Badge>}
        </div>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
        <span className="text-muted-foreground text-xs">
          {contact.lastContactedAt ? `Last contact ${formatDate(contact.lastContactedAt)}` : "Not contacted yet"}
        </span>
        <div className="relative z-1">{actions}</div>
      </div>
    </li>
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
