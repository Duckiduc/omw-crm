import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "./PersonAvatar";

export interface BoardItem {
  id: string;
  title: string;
  subtitle: string;
  person: string;
  photoUrl?: string | null;
  alert?: boolean;
  to: string;
  state?: unknown;
  /** Handles the click in place instead of navigating to `to`. */
  onSelect?: () => void;
  /** Items sharing a link key in different columns are joined by a line. */
  linkKey?: string;
}

export interface BoardColumn {
  id: string;
  label: string;
  detail?: string;
  items: BoardItem[];
  emptyText: string;
  moreTo: string;
}

export interface BoardTile {
  label: string;
  to: string;
  state?: unknown;
}

const DEFAULT_LIMIT = 5;

interface Connector {
  key: string;
  path: string;
  start: [number, number];
  end: [number, number];
  alert: boolean;
}

function findLinks(columns: BoardColumn[], limit: number): { from: BoardItem; to: BoardItem }[] {
  const links: { from: BoardItem; to: BoardItem }[] = [];
  // Neighbouring columns only: a longer line would pass behind an unrelated card.
  for (let i = 0; i < columns.length - 1; i++) {
    for (const from of columns[i].items.slice(0, limit)) {
      if (!from.linkKey) continue;
      for (const to of columns[i + 1].items.slice(0, limit)) {
        if (to.linkKey === from.linkKey) links.push({ from, to });
      }
    }
  }
  return links;
}

export function Board({
  columns,
  tiles,
  linkCaption,
  limit = DEFAULT_LIMIT,
}: {
  columns: BoardColumn[] | null;
  tiles?: BoardTile[];
  linkCaption?: string;
  /** Items shown per column before a "more" link. */
  limit?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<Connector[]>([]);

  useLayoutEffect(() => {
    const board = ref.current;
    if (!board || !columns) {
      setConnectors([]);
      return;
    }
    const links = findLinks(columns, limit);
    const measure = () => {
      const origin = board.getBoundingClientRect();
      const rows = new Map(
        [...board.querySelectorAll<HTMLElement>("[data-board-item]")].map((el) => [el.dataset.boardItem, el]),
      );
      setConnectors(
        links.flatMap(({ from, to }) => {
          const a = rows.get(from.id);
          const b = rows.get(to.id);
          const cardA = a?.closest("[data-board-card]")?.getBoundingClientRect();
          const cardB = b?.closest("[data-board-card]")?.getBoundingClientRect();
          if (!a || !b || !cardA || !cardB) return [];
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          const x1 = cardA.right - origin.left;
          const x2 = cardB.left - origin.left;
          const y1 = ra.top + ra.height / 2 - origin.top;
          const y2 = rb.top + rb.height / 2 - origin.top;
          const mid = (x1 + x2) / 2;
          return [
            {
              key: `${from.id}-${to.id}`,
              path: `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`,
              start: [x1, y1] as [number, number],
              end: [x2, y2] as [number, number],
              alert: !!(from.alert || to.alert),
            },
          ];
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    return () => observer.disconnect();
  }, [columns, limit]);

  return (
    <>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div ref={ref} className="relative flex w-full min-w-max gap-8">
          {columns
            ? columns.map((column) => <Column key={column.id} column={column} limit={limit} />)
            : Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="bg-tile h-80 w-56 flex-1 xl:w-44 rounded-[2rem]" />
              ))}
          {tiles && <Tiles tiles={tiles} />}
          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
            {connectors.map((c) => (
              <g key={c.key} className={c.alert ? "text-alert" : "text-info"}>
                <path
                  d={c.path}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeDasharray={c.alert ? "4 4" : undefined}
                />
                {[c.start, c.end].map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={3.5} fill="currentColor" />
                ))}
              </g>
            ))}
          </svg>
        </div>
      </div>
      {linkCaption && connectors.length > 0 && (
        <p className="text-muted-foreground mt-4 text-xs">{linkCaption}</p>
      )}
    </>
  );
}

function ColumnLabel({ children }: { children: ReactNode }) {
  return <div className="mt-3 text-center text-sm">{children}</div>;
}

const ITEM_CLASS =
  "hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-3 rounded-2xl p-2 text-left transition-colors outline-none focus-visible:ring-3";

function Item({ item }: { item: BoardItem }) {
  const content = (
    <>
      <PersonAvatar name={item.person} photoUrl={item.photoUrl} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm leading-tight font-medium">{item.title}</span>
        <span
          className={cn("mt-0.5 block text-xs leading-snug", item.alert ? "text-alert-text" : "text-muted-foreground")}
        >
          {item.subtitle}
        </span>
      </span>
    </>
  );
  return item.onSelect ? (
    <button type="button" onClick={item.onSelect} data-board-item={item.id} className={ITEM_CLASS}>
      {content}
    </button>
  ) : (
    <Link to={item.to} state={item.state} data-board-item={item.id} className={ITEM_CLASS}>
      {content}
    </Link>
  );
}

function Column({ column, limit }: { column: BoardColumn; limit: number }) {
  const hidden = column.items.length - limit;
  return (
    <div className="flex w-56 flex-1 flex-col xl:w-44">
      <div data-board-card className="bg-tile flex min-h-80 flex-1 flex-col gap-1 rounded-[2rem] p-3">
        {column.items.length === 0 && (
          <p className="text-muted-foreground m-auto max-w-40 text-center text-sm">{column.emptyText}</p>
        )}
        {column.items.slice(0, limit).map((item) => (
          <Item key={item.id} item={item} />
        ))}
        {hidden > 0 && (
          <Link to={column.moreTo} className="text-muted-foreground hover:text-foreground mt-auto py-1 text-center text-xs">
            {hidden} more
          </Link>
        )}
      </div>
      <ColumnLabel>
        <span className="font-medium">{column.label}</span>
        {column.detail && <span className="text-muted-foreground"> · {column.detail}</span>}
      </ColumnLabel>
    </div>
  );
}

function Tiles({ tiles }: { tiles: BoardTile[] }) {
  return (
    <div className="flex w-56 shrink-0 flex-col">
      <div className="border-tile grid flex-1 grid-cols-2 gap-1.5 rounded-[2rem] border p-1.5">
        {tiles.map((tile, i) => (
          <Link
            key={tile.label}
            to={tile.to}
            state={tile.state}
            className={cn(
              "focus-visible:ring-ring/50 flex min-h-24 items-center rounded-3xl p-3.5 text-sm leading-tight transition-colors outline-none focus-visible:ring-3",
              i === 0 ? "bg-primary text-primary-foreground hover:bg-primary/85" : "bg-tile hover:bg-accent",
            )}
          >
            {tile.label}
          </Link>
        ))}
      </div>
      <ColumnLabel>
        <span className="font-medium">Shortcuts</span>
      </ColumnLabel>
    </div>
  );
}
