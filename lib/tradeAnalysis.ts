/* ---------------------------------------------------------------------------
   Analyse d'un trade : confluences, confirmation, bonus.

   Trois listes d'étiquettes que l'utilisateur coche sur chaque trade, et dont
   il tient lui-même le vocabulaire — chacun lit le marché avec ses propres
   mots, une liste figée aurait servi à peu de monde. Les valeurs par défaut ne
   sont qu'un point de départ.

   Un seul magasin pour les options ET les coches (`useCloudState`, aucune
   migration) : supprimer une option doit retirer ses coches dans le même
   geste, sinon des identifiants orphelins compteraient encore le trade comme
   « recappé » sans rien afficher.
   ------------------------------------------------------------------------- */

export const TRADE_ANALYSIS_KEY = "tao_trade_analysis";
export const TRADE_ANALYSIS_CLOUD_KEY = "trades_analysis";

export type AnalysisField = "confluences" | "confirmation" | "bonus";
export const ANALYSIS_FIELDS: readonly AnalysisField[] = ["confluences", "confirmation", "bonus"];

export interface AnalysisOption { id: string; label: string }

export interface TradeAnalysisStore {
  options: Record<AnalysisField, AnalysisOption[]>;
  byTrade: Record<string, Partial<Record<AnalysisField, string[]>>>;
}

const opt = (id: string, label: string): AnalysisOption => ({ id, label });

export const DEFAULT_ANALYSIS_OPTIONS: Record<AnalysisField, AnalysisOption[]> = {
  confluences: [
    opt("fvg", "FVG"),
    opt("ifvg", "IFVG"),
    opt("ob", "Order block"),
    opt("breaker", "Breaker"),
    opt("sweep", "Liquidity sweep"),
  ],
  confirmation: [
    opt("ifvg", "IFVG"),
    opt("crt", "CRT"),
    opt("mss", "MSS"),
    opt("bos", "BOS"),
    opt("rejection", "Rejet"),
    opt("close", "Clôture au-delà"),
  ],
  bonus: [
    opt("smt", "SMT"),
    opt("cisd", "CISD"),
    opt("displacement", "Displacement"),
  ],
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function normalizeOptions(raw: unknown, fallback: AnalysisOption[]): AnalysisOption[] {
  /* Absent → les valeurs par défaut ; présent, même vide → le choix de
     l'utilisateur. Sans cette distinction, vider une liste la ferait
     revenir pleine au rechargement suivant. */
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  return raw.flatMap((o) => {
    if (!isObj(o) || typeof o.id !== "string" || typeof o.label !== "string") return [];
    if (!o.label.trim() || seen.has(o.id)) return [];
    seen.add(o.id);
    return [{ id: o.id, label: o.label }];
  });
}

/** Lecture tolérante : un magasin ancien, absent ou abîmé rend un état utilisable. */
export function normalizeAnalysisStore(raw: unknown): TradeAnalysisStore {
  const src = isObj(raw) ? raw : {};
  const rawOptions = isObj(src.options) ? src.options : {};
  const options = Object.fromEntries(
    ANALYSIS_FIELDS.map((f) => [f, normalizeOptions(rawOptions[f], DEFAULT_ANALYSIS_OPTIONS[f])]),
  ) as Record<AnalysisField, AnalysisOption[]>;

  const byTrade: TradeAnalysisStore["byTrade"] = {};
  if (isObj(src.byTrade)) {
    for (const [tradeId, entry] of Object.entries(src.byTrade)) {
      if (!isObj(entry)) continue;
      const clean: Partial<Record<AnalysisField, string[]>> = {};
      for (const f of ANALYSIS_FIELDS) {
        const ids = entry[f];
        if (Array.isArray(ids)) {
          const kept = ids.filter((x): x is string => typeof x === "string");
          if (kept.length) clean[f] = kept;
        }
      }
      if (Object.keys(clean).length) byTrade[tradeId] = clean;
    }
  }
  return { options, byTrade };
}

export function tagsOf(store: TradeAnalysisStore, tradeId: string | number | null | undefined, field: AnalysisField): string[] {
  if (tradeId == null) return [];
  return store.byTrade[String(tradeId)]?.[field] ?? [];
}

/**
 * Coche ou décoche une option sur un trade et sur toutes ses exécutions : un
 * trade fractionné se juge d'un bloc. L'état de la PREMIÈRE exécution décide
 * du sens — sinon un groupe à moitié coché basculerait exécution par
 * exécution et ne serait jamais d'accord avec lui-même.
 */
export function toggleTag(
  store: TradeAnalysisStore,
  tradeIds: Array<string | number>,
  field: AnalysisField,
  optionId: string,
): TradeAnalysisStore {
  const ids = tradeIds.filter((x) => x != null).map(String);
  if (!ids.length) return store;
  const on = !tagsOf(store, ids[0], field).includes(optionId);
  const byTrade = { ...store.byTrade };
  for (const id of ids) {
    const entry = { ...(byTrade[id] || {}) };
    const cur = entry[field] || [];
    const next = on ? (cur.includes(optionId) ? cur : [...cur, optionId]) : cur.filter((x) => x !== optionId);
    if (next.length) entry[field] = next;
    else delete entry[field];
    if (Object.keys(entry).length) byTrade[id] = entry;
    else delete byTrade[id];
  }
  return { ...store, byTrade };
}

const slug = (label: string) =>
  label.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Ajoute une option. Un libellé déjà présent (à la casse près) n'en crée pas
 * une seconde : deux « FVG » se cocheraient séparément et les statistiques se
 * couperaient en deux.
 */
export function addOption(store: TradeAnalysisStore, field: AnalysisField, label: string): TradeAnalysisStore {
  const name = label.trim();
  if (!name) return store;
  const list = store.options[field];
  if (list.some((o) => o.label.toLowerCase() === name.toLowerCase())) return store;
  const base = slug(name) || "opt";
  let id = base;
  for (let i = 2; list.some((o) => o.id === id); i += 1) id = `${base}-${i}`;
  return { ...store, options: { ...store.options, [field]: [...list, { id, label: name }] } };
}

export function removeOption(store: TradeAnalysisStore, field: AnalysisField, optionId: string): TradeAnalysisStore {
  const options = { ...store.options, [field]: store.options[field].filter((o) => o.id !== optionId) };
  const byTrade: TradeAnalysisStore["byTrade"] = {};
  for (const [tradeId, entry] of Object.entries(store.byTrade)) {
    const next = { ...entry };
    const kept = (next[field] || []).filter((x) => x !== optionId);
    if (kept.length) next[field] = kept;
    else delete next[field];
    if (Object.keys(next).length) byTrade[tradeId] = next;
  }
  return { options, byTrade };
}

/** Au moins une étiquette posée sur l'une des exécutions. */
export function hasAnalysis(store: TradeAnalysisStore, tradeIds: Array<string | number>): boolean {
  return tradeIds.some((id) => ANALYSIS_FIELDS.some((f) => tagsOf(store, id, f).length > 0));
}
