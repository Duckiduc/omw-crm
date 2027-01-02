import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "./PersonAvatar";

export interface RecentPerson {
  id: number;
  name: string;
  photoUrl: string | null;
  organizationName: string | null;
  lastExchangeAt: string;
  openCount: number;
  overdue: boolean;
}

const AVATAR = 44;
const GAP = 8;
export const recentPeopleWidth = (count: number) => Math.max(0, count * (AVATAR + GAP) - GAP);

/** The people last spoken with. The badge counts what is left to do with them, in red when something is late. */
export function RecentPeople({ people }: { people: RecentPerson[] }) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t("myDay.recentPeople")} className="flex" style={{ gap: GAP }}>
      {people.map((person) => {
        const label = [
          person.name,
          person.organizationName,
          t("myDay.lastExchange", { when: formatRelative(person.lastExchangeAt) }),
          person.openCount > 0 && t("myDay.leftToDo", { count: person.openCount }),
          person.overdue && t("myDay.someLate"),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li key={person.id} className="shrink-0">
            <Link
              to={`/contacts/${person.id}`}
              aria-label={label}
              title={label}
              className="focus-visible:ring-ring/50 relative block rounded-full pb-2 outline-none focus-visible:ring-3"
            >
              <PersonAvatar name={person.name} photoUrl={person.photoUrl} className="size-11" />
              {person.openCount > 0 && (
                <span
                  className={cn(
                    "absolute bottom-0 left-1/2 flex h-4.5 min-w-4.5 -translate-x-1/2 items-center justify-center rounded-full px-1 text-[0.65rem] font-semibold text-white",
                    person.overdue ? "bg-alert" : "bg-info",
                  )}
                >
                  {person.openCount > 99 ? "99+" : person.openCount}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
