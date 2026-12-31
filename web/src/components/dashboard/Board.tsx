import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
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
  /** Can be dragged to another column. */
  movable?: boolean;
}

export interface BoardColumn {
  id: string;
  label: string;
  detail?: string;
  items: BoardItem[];
  emptyText: string;
  moreTo: string;
  /** Accepts items dragged from other columns. */
  accepts?: boolean;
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

// The column under the pointer wins; keyboard dragging has no pointer, so it goes by overlap.
const detectColumn: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/** Left and right arrows jump a whole column at a time. */
const jumpColumns: KeyboardCoordinateGetter = (event, { context }) => {
  const direction = event.code === KeyboardCode.Right ? 1 : event.code === KeyboardCode.Left ? -1 : 0;
  const { collisionRect, droppableRects } = context;
  if (!direction || !collisionRect) return undefined;
  event.preventDefault();
  const center = collisionRect.left + collisionRect.width / 2;
  const next = [...droppableRects.values()]
    .map((rect) => ({ rect, distance: (rect.left + rect.width / 2 - center) * direction }))
    .filter(({ distance }) => distance > 20)
    .sort((a, b) => a.distance - b.distance)[0];
  return next && { x: next.rect.left + 12, y: next.rect.top + 12 };
};

const KEYBOARD_CODES = {
  // Enter is left out of `start` so it still opens the item.
  start: [KeyboardCode.Space],
  cancel: [KeyboardCode.Esc],
  end: [KeyboardCode.Space, KeyboardCode.Enter],
};

export function Board({
  columns,
  tiles,
  linkCaption,
  limit = DEFAULT_LIMIT,
  onMove,
}: {
  columns: BoardColumn[] | null;
  tiles?: BoardTile[];
  linkCaption?: string;
  /** Items shown per column before a "more" link. */
  limit?: number;
  /** Called when an item is dropped on a different column. */
  onMove?: (itemId: string, columnId: string) => void;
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

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold, so swiping still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: jumpColumns, keyboardCodes: KEYBOARD_CODES }),
  );
  const findItem = (id: unknown) => columns?.flatMap((c) => c.items).find((item) => item.id === id);
  const findColumn = (id: unknown) => columns?.find((c) => c.id === id);
  const dragging = findItem(draggingId);

  function handleDragEnd({ active, over }: DragEndEvent) {
    setDraggingId(null);
    const target = findColumn(over?.id);
    if (target && !target.items.some((item) => item.id === active.id)) onMove?.(String(active.id), target.id);
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${findItem(active.id)?.title}.`,
    onDragOver: ({ over }) => (over ? `Over ${findColumn(over.id)?.label}.` : "Not over a column."),
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${findItem(active.id)?.title} in ${findColumn(over.id)?.label}.` : "Dropped, nothing changed.",
    onDragCancel: () => "Move cancelled.",
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectColumn}
      onDragStart={({ active }) => setDraggingId(String(active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDraggingId(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: "Press Space to pick up, use the left and right arrow keys to change column, then Space to drop.",
        },
      }}
    >
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div ref={ref} className="relative flex w-full min-w-max gap-8">
          {columns
            ? columns.map((column) => <Column key={column.id} column={column} limit={limit} canMove={!!onMove} />)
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
      {/* No drop animation: the item already shows in its new column. */}
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="bg-popover text-popover-foreground flex cursor-grabbing items-center gap-3 rounded-2xl p-2 shadow-xl">
            <ItemContent item={dragging} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function ColumnLabel({ children }: { children: ReactNode }) {
  return <div className="mt-3 text-center text-sm">{children}</div>;
}

const ITEM_CLASS =
  "hover:bg-accent focus-visible:ring-ring/50 flex items-center gap-3 rounded-2xl p-2 text-left transition-colors outline-none focus-visible:ring-3";

function ItemContent({ item }: { item: BoardItem }) {
  return (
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
}

function Item({ item, canMove }: { item: BoardItem; canMove: boolean }) {
  const movable = canMove && !!item.movable;
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: item.id, disabled: !movable });
  const props = {
    ref: setNodeRef,
    ...(movable ? { ...listeners, "aria-describedby": attributes["aria-describedby"] } : {}),
    "data-board-item": item.id,
    className: cn(ITEM_CLASS, movable && "touch-manipulation select-none", isDragging && "opacity-35"),
  };
  return item.onSelect ? (
    <button type="button" onClick={item.onSelect} {...props}>
      <ItemContent item={item} />
    </button>
  ) : (
    // The browser's own link dragging would get in the way.
    <Link to={item.to} state={item.state} draggable={false} {...props}>
      <ItemContent item={item} />
    </Link>
  );
}

function Column({ column, limit, canMove }: { column: BoardColumn; limit: number; canMove: boolean }) {
  const hidden = column.items.length - limit;
  const { setNodeRef, isOver } = useDroppable({ id: column.id, disabled: !canMove || !column.accepts });
  return (
    <div className="flex w-56 flex-1 flex-col xl:w-44">
      <div
        ref={setNodeRef}
        data-board-card
        data-board-column={column.id}
        className={cn(
          "bg-tile flex min-h-80 flex-1 flex-col gap-1 rounded-[2rem] p-3 transition-shadow",
          isOver && "ring-info ring-2 ring-inset",
        )}
      >
        {column.items.length === 0 && (
          <p className="text-muted-foreground m-auto max-w-40 text-center text-sm">{column.emptyText}</p>
        )}
        {column.items.slice(0, limit).map((item) => (
          <Item key={item.id} item={item} canMove={canMove} />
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
