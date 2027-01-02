import type { TxQuery } from "./client.ts";
import type { Language } from "../types/db.ts";

const STAGES = {
  en: ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"],
  fr: ["Piste", "Qualifiée", "Proposition", "Négociation", "Gagnée", "Perdue"],
};
const KINDS = ["open", "open", "open", "open", "won", "lost"];
const PROBABILITIES = [20, 40, 60, 80, 100, 0];

const LOST_REASONS = {
  en: ["Price", "Chose a competitor", "Project cancelled", "No answer", "Other"],
  fr: ["Prix", "Concurrent choisi", "Projet abandonné", "Sans réponse", "Autre"],
};

export async function createWorkspace(tx: TxQuery, name: string, language: Language): Promise<number> {
  const [workspace] = await tx<{ id: number }>(
    "INSERT INTO workspaces (name, language) VALUES ($1, $2) RETURNING id",
    [name, language],
  );
  for (const [i, stage] of STAGES[language].entries()) {
    await tx(
      `INSERT INTO deal_stages (name, order_index, kind, default_probability, workspace_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [stage, i + 1, KINDS[i], PROBABILITIES[i], workspace.id],
    );
  }
  for (const [i, label] of LOST_REASONS[language].entries()) {
    await tx("INSERT INTO lost_reasons (label, order_index, workspace_id) VALUES ($1, $2, $3)", [
      label,
      i + 1,
      workspace.id,
    ]);
  }
  return workspace.id;
}
