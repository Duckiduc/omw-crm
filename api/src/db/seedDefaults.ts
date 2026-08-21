import type { TxQuery } from "./client.ts";

const DEFAULT_DEAL_STAGES = [
  { name: "Lead", order_index: 1 },
  { name: "Qualified", order_index: 2 },
  { name: "Proposal", order_index: 3 },
  { name: "Negotiation", order_index: 4 },
  { name: "Won", order_index: 5 },
  { name: "Lost", order_index: 6 },
];

export async function seedDealStagesForUser(tx: TxQuery, userId: number): Promise<void> {
  for (const stage of DEFAULT_DEAL_STAGES) {
    await tx(
      "INSERT INTO deal_stages (name, order_index, user_id) VALUES ($1, $2, $3)",
      [stage.name, stage.order_index, userId],
    );
  }
}
