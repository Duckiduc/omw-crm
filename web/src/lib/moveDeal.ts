import { dealsApi } from "@/lib/api/deals";
import type { Deal, DealStage } from "@/lib/types/deal";

type UpdateDeals = (change: (deals: Deal[]) => Deal[]) => void;

/** Moves a deal to another stage, showing the change right away and putting the
 *  deal back if saving fails. Returns the error message, or null on success. */
export async function moveDeal(deal: Deal, stage: DealStage, updateDeals: UpdateDeals): Promise<string | null> {
  const setStage = (id: number | null, name: string | null | undefined) =>
    updateDeals((deals) => deals.map((d) => (d.id === deal.id ? { ...d, stage_id: id, stage_name: name } : d)));

  setStage(stage.id, stage.name);
  const res = await dealsApi.update(deal.id, { stageId: stage.id });
  if (res.data) return null;
  setStage(deal.stage_id, deal.stage_name);
  return res.error ?? "Failed to move deal";
}
