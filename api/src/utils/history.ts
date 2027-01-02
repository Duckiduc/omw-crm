import type { SessionUser } from "../types/hono.ts";
import { manages, visibleActivities, visibleAttachments, visibleDeals } from "./access.ts";

/** Exchanges with the customer, as opposed to notes and tasks done alone. */
export const EXCHANGE = "('call', 'email', 'meeting')";

export type HistoryColumn = "organization_id" | "contact_id" | "deal_id";

/**
 * Everything dated about a company, contact or deal, as one set of rows:
 * kind, id, at, title, body, person, contact, deal and details.
 * `column = $1` picks the record.
 */
export function historySql(user: SessionUser, column: HistoryColumn): string {
  const dealColumn = column === "deal_id" ? "id" : column;
  return `
    SELECT a.type AS kind, a.id, a.completed_at AS at, a.subject AS title, a.description AS body,
      a.owner_id AS user_id, a.contact_id, a.deal_id,
      jsonb_build_object('direction', a.direction, 'comments',
        (SELECT jsonb_agg(an.content ORDER BY an.created_at) FROM activity_notes an WHERE an.activity_id = a.id)) AS details
    FROM activities a WHERE a.${column} = $1 AND a.completed AND ${visibleActivities(user)}
    UNION ALL
    SELECT 'deal', d.id, d.created_at, d.title, NULL, d.owner_id, d.contact_id, d.id,
      jsonb_build_object('event', 'created', 'value', d.value, 'currency', d.currency)
    FROM deals d WHERE d.${dealColumn} = $1 AND ${visibleDeals(user)}
    UNION ALL
    SELECT 'deal', d.id, ch.changed_at, d.title, NULL, ch.user_id, d.contact_id, d.id,
      jsonb_build_object('event', 'stage', 'stage', s.name, 'stageKind', s.kind, 'value', d.value,
        'currency', d.currency, 'reason', CASE WHEN s.kind = 'lost' AND d.stage_id = s.id THEN lr.label END)
    FROM deal_stage_changes ch JOIN deals d ON d.id = ch.deal_id JOIN deal_stages s ON s.id = ch.to_stage_id
    LEFT JOIN lost_reasons lr ON lr.id = d.lost_reason_id
    WHERE ch.from_stage_id IS NOT NULL AND d.${dealColumn} = $1 AND ${visibleDeals(user)}
    UNION ALL
    SELECT 'file', f.id, f.created_at, f.filename, NULL, f.owner_id, f.contact_id, f.deal_id,
      jsonb_build_object('size', f.size, 'canEdit', ${manages(user, "f.owner_id")})
    FROM attachments f WHERE f.${column} = $1 AND ${visibleAttachments(user)}`;
}
