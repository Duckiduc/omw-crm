/**
 * Public register of French companies. Free and open, limited to 7 calls per
 * second. The form must keep working when it is slow or down.
 * https://www.data.gouv.fr/dataservices/api-recherche-dentreprises
 */
const ENDPOINT = "https://recherche-entreprises.api.gouv.fr/search";
const TIMEOUT_MS = 3000;
const CALLS_PER_SECOND = 7;
const CACHE_SIZE = 500;

export interface CompanyMatch {
  name: string;
  legalName: string;
  siren: string;
  siret: string | null;
  vatNumber: string;
  activityCode: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  closed: boolean;
}

interface RegisterResult {
  nom_complet?: string;
  nom_raison_sociale?: string | null;
  siren: string;
  etat_administratif?: string;
  activite_principale?: string | null;
  siege?: {
    siret?: string;
    numero_voie?: string | null;
    indice_repetition?: string | null;
    type_voie?: string | null;
    libelle_voie?: string | null;
    complement_adresse?: string | null;
    code_postal?: string | null;
    libelle_commune?: string | null;
  };
}

/** French VAT numbers are derived from the SIREN. */
export function vatFromSiren(siren: string): string {
  const key = (12 + 3 * (Number(siren) % 97)) % 97;
  return `FR${String(key).padStart(2, "0")}${siren}`;
}

export function toMatch(result: RegisterResult): CompanyMatch {
  const seat = result.siege ?? {};
  const street = [seat.numero_voie, seat.indice_repetition, seat.type_voie, seat.libelle_voie].filter(Boolean).join(" ");
  return {
    name: result.nom_complet ?? result.nom_raison_sociale ?? result.siren,
    legalName: result.nom_raison_sociale ?? result.nom_complet ?? result.siren,
    siren: result.siren,
    siret: seat.siret ?? null,
    vatNumber: vatFromSiren(result.siren),
    activityCode: result.activite_principale ?? null,
    address: [seat.complement_adresse, street].filter(Boolean).join("\n") || null,
    postalCode: seat.code_postal ?? null,
    city: seat.libelle_commune ?? null,
    closed: result.etat_administratif === "C",
  };
}

const cache = new Map<string, CompanyMatch[]>();
const recentCalls: number[] = [];

/** Null when the register can't answer right now. */
export async function lookupCompanies(text: string, fetcher: typeof fetch = fetch): Promise<CompanyMatch[] | null> {
  const compact = text.replace(/\s/g, "");
  // A SIRET starts with the SIREN, which is what the register searches by.
  const term = /^\d{9}(\d{5})?$/.test(compact) ? compact.slice(0, 9) : text.trim().toLowerCase();
  if (term.length < 3) return [];
  const cached = cache.get(term);
  if (cached) return cached;

  const now = Date.now();
  while (recentCalls.length > 0 && recentCalls[0] <= now - 1000) recentCalls.shift();
  if (recentCalls.length >= CALLS_PER_SECOND) return null;
  recentCalls.push(now);

  try {
    const response = await fetcher(`${ENDPOINT}?${new URLSearchParams({ q: term, page: "1", per_page: "6" })}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const body = await response.json() as { results?: RegisterResult[] };
    const matches = (body.results ?? []).map(toMatch);
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    cache.set(term, matches);
    return matches;
  } catch {
    return null;
  }
}
