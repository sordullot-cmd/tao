/**
 * Catalogue des programmes de prop firms — accès et fusion.
 *
 * Le schéma est dans ./types ; les grilles, une par firme, dans ./<marque>.
 * Ce module ne fait que les relier : retrouver un programme par sa clé,
 * fusionner les règles communes d'un programme avec celles d'une taille, et
 * traduire une phase dans le barème que le reste de l'app sait déjà lire
 * (`AccountRules`, lib/propFirmRules).
 *
 * ── La clé d'un programme ────────────────────────────────────────────────
 * `marque:programme` (« alphafutures:advanced »). Elle est rangée dans le
 * contrat du compte (lib/accountContracts, magasin `useCloudState`) plutôt que
 * dans une colonne : aucune migration, et un compte d'avant le catalogue n'a
 * simplement pas de programme — il garde l'ancien barème par taille.
 */

import type { DrawdownKind, FirmCatalog, PhaseRules, ProgramSize, ProgramVariant, PropProgram } from "./types";
import { ALPHAFUTURES } from "./alphafutures";
import { TOPSTEP } from "./topstep";
import { FTMO } from "./ftmo";
import { APEX } from "./apex";
import { TRADEIFY } from "./tradeify";
import { LUCID } from "./lucid";
import { TRADEDAY } from "./tradeday";
import { MYFUNDEDFUTURES } from "./myfundedfutures";
import { ALPHACAPITAL } from "./alphacapital";
import { TAKEPROFITTRADER } from "./takeprofittrader";
import { FUNDEDNEXT } from "./fundednext";
import { THE5ERS } from "./the5ers";
import { UPCOMERS } from "./upcomers";
import { EARN2TRADE } from "./earn2trade";
import { applyFill, completePhase } from "./fill";

export type { FirmCatalog, PhaseRules, ProgramSize, PropProgram, DrawdownKind, ProgramVariant } from "./types";

/* Les grilles telles qu'écrites, options comprises ; le reste de l'app ne
   voit que la version dédoublée.

   L'ordre est celui de la notoriété, futures et forex confondus, et non
   l'alphabet : c'est l'ordre d'affichage du choix de la firme (grille de la
   page vide, colonne de l'assistant), et la plupart des comptes se prennent
   chez les premières — autant qu'elles soient sous la main. Le premier sert
   aussi de firme par défaut de l'assistant. */
const RAW_CATALOGS: FirmCatalog[] = [
  APEX, LUCID, TRADEIFY, ALPHAFUTURES, MYFUNDEDFUTURES, FTMO, TOPSTEP,
  FUNDEDNEXT, TAKEPROFITTRADER, THE5ERS, EARN2TRADE, ALPHACAPITAL, TRADEDAY, UPCOMERS,
];

export const FIRM_CATALOGS: FirmCatalog[] = RAW_CATALOGS.map((c) => ({
  ...c,
  programs: c.programs.map((p) => applyFill(c.brand, p)).flatMap(expandOptions),
}));

const BY_BRAND = new Map(FIRM_CATALOGS.map((c) => [c.brand, c]));

/** La grille d'une marque, ou null si elle n'est pas au catalogue. */
export function firmCatalog(brand: string | null | undefined): FirmCatalog | null {
  return (brand && BY_BRAND.get(brand)) || null;
}

export function programKey(brand: string, programId: string): string {
  return `${brand}:${programId}`;
}

export interface ProgramRef {
  firm: FirmCatalog;
  program: PropProgram;
}

/**
 * Le programme désigné par une clé. Une clé qui ne pointe plus sur rien (la
 * firme a retiré le programme et la grille a suivi) rend null : le compte
 * retombe alors sur l'ancien barème au lieu de casser sa page.
 */
export function findProgram(key: string | null | undefined): ProgramRef | null {
  if (!key) return null;
  const [brand, id] = String(key).split(":");
  const firm = firmCatalog(brand);
  const program = firm?.programs.find((p) => p.id === id)
    || firm?.programs.find((p) => p.formerIds?.includes(id));
  return firm && program ? { firm, program } : null;
}

/**
 * La taille d'un programme à partir du libellé stocké (« 50k », « 50K »,
 * « 50000 ») — la casse et l'écriture varient selon l'âge du compte.
 */
export function programSize(program: PropProgram, size: string | null | undefined): ProgramSize | null {
  const want = capitalOf(size);
  if (!want) return null;
  return program.sizes.find((s) => s.capital === want) || null;
}

function capitalOf(size: unknown): number | null {
  const m = String(size ?? "").match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const unit = (m[2] || "").toLowerCase();
  return unit === "k" ? n * 1000 : unit === "m" ? n * 1_000_000 : n;
}

export type Phase = "eval" | "funded";

/**
 * Les règles d'une phase pour une taille : le commun du programme, écrasé par
 * ce que la taille déclare. Les `notes` s'additionnent au lieu de s'écraser —
 * une note de taille précise le commun, elle ne le remplace pas.
 *
 * Rend null quand la phase n'existe pas (l'évaluation d'un programme direct) :
 * l'appelant doit distinguer « pas de règle » de « règles vides ».
 */
export function programPhase(program: PropProgram, size: ProgramSize | null, phase: Phase): PhaseRules | null {
  const merged = mergePhase(program, size, phase);
  if (!merged) return null;
  /* Le financé complète ce qu'il tait avec l'évaluation : il faut donc la
     lire brute, avant ses propres défauts. */
  const evalRules = phase === "funded" ? mergePhase(program, size, "eval") : null;
  return completePhase(merged, phase, { program, size, evalRules });
}

function mergePhase(program: PropProgram, size: ProgramSize | null, phase: Phase): PhaseRules | null {
  const common = program.common?.[phase];
  const own = size?.[phase];
  if (phase === "eval" && program.direct) return null;
  if (!common && !own) return null;
  const notes = [...(common?.notes || []), ...(own?.notes || [])];
  const merged: PhaseRules = { ...stripUndef(common), ...stripUndef(own) };
  if (notes.length) merged.notes = notes;
  else delete merged.notes;
  return merged;
}

function stripUndef<T extends object>(o: T | undefined): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o || {})) if (v !== undefined) out[k] = v;
  return out as Partial<T>;
}

/** Les phases qu'un programme propose — un direct n'a que le financé. */
export function programPhases(program: PropProgram): Phase[] {
  return program.direct ? ["funded"] : ["eval", "funded"];
}

/** Plus petite et plus grande taille d'un programme, pour l'aperçu de la liste. */
export function sizeRange(program: PropProgram): string {
  const caps = program.sizes.map((s) => s.capital).sort((a, b) => a - b);
  if (caps.length === 0) return "";
  const fmt = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${Math.round(n / 1000)}k`);
  return caps.length === 1 ? fmt(caps[0]) : `${fmt(caps[0])} – ${fmt(caps[caps.length - 1])}`;
}

/* ─── Options à l'achat et familles ──────────────────────────────────────── */

/* Une fonction et non une table : `FIRM_CATALOGS` est construit au chargement
   du module, plus haut, avant qu'une constante déclarée ici n'existe. */
function ddName(dd: DrawdownKind): string {
  return dd === "eod" ? "EOD" : dd === "intraday" ? "intraday" : "statique";
}

type PhaseMap = (r: PhaseRules) => PhaseRules;

/** Applique `fn` au commun et aux tailles d'une phase, là où elle existe. */
function mapPhase(p: PropProgram, phase: Phase, common: PhaseMap, size: PhaseMap): PropProgram {
  return {
    ...p,
    common: { ...p.common, [phase]: common(p.common?.[phase] || {}) },
    sizes: p.sizes.map((s) => (s[phase] ? { ...s, [phase]: size(s[phase] as PhaseRules) } : s)),
  };
}

/** La phase parle-t-elle de perte journalière quelque part ? */
function declaresDailyLoss(p: PropProgram, phase: Phase): boolean {
  const has = (r?: PhaseRules) => !!r && (r.dailyLoss !== undefined || r.dailyLossKind !== undefined);
  return has(p.common?.[phase]) || p.sizes.some((s) => has(s[phase]));
}

/**
 * Une variante par combinaison d'options. La première (drawdown du commun,
 * avec perte journalière) garde l'id et le nom d'origine : les comptes créés
 * avant les options pointent dessus et ne doivent pas changer de règles.
 *
 * Sans perte journalière, la phase passe à `null` (« aucune ») seulement là
 * où la grille en parlait : un financé dont la firme ne publie rien reste
 * « non publié » au lieu de devenir « aucune » par déduction.
 */
export function expandOptions(p: PropProgram): PropProgram[] {
  const o = p.options;
  if (!o || (!o.dd?.length && !o.dailyLoss)) return [p];
  const baseDd = p.common?.eval?.ddKind ?? p.common?.funded?.ddKind;
  const dds: (DrawdownKind | undefined)[] = [baseDd, ...(o.dd || []).filter((d) => d !== baseDd)];
  const dlls: (boolean | undefined)[] = o.dailyLoss ? [true, false] : [undefined];
  const out: PropProgram[] = [];
  for (const dd of dds) {
    for (const dll of dlls) {
      const otherDd = dd !== baseDd && dd ? dd : null;
      const noDll = dll === false;
      let q: PropProgram = {
        ...p,
        options: undefined,
        family: p.family ?? p.id,
        variant: { ...p.variant, ...(dd ? { dd } : {}), ...(dll !== undefined ? { dailyLoss: dll } : {}) },
      };
      if (otherDd || noDll) {
        q.id = [p.id, otherDd, noDll ? "no-dll" : null].filter(Boolean).join("-");
        q.name = `${p.name} — ${[otherDd ? `drawdown ${ddName(otherDd)}` : null, noDll ? "sans perte journalière" : null].filter(Boolean).join(", ")}`;
        /* Une option change souvent le prix : la variante prend celui que la
           taille déclare pour elle, et garde celui de base sinon. */
        const optKey = [otherDd, noDll ? "no-dll" : null].filter(Boolean).join("-");
        q = { ...q, sizes: q.sizes.map((s) => (s.optionPrices?.[optKey] != null ? { ...s, price: s.optionPrices[optKey] } : s)) };
      }
      for (const ph of programPhases(p)) {
        if (otherDd) {
          q = mapPhase(q, ph, (r) => ({ ...r, ddKind: otherDd }), (r) => ({ ...r, ddKind: undefined }));
        }
        if (noDll && declaresDailyLoss(p, ph)) {
          q = mapPhase(q, ph,
            (r) => ({ ...r, dailyLoss: null, dailyLossKind: undefined }),
            (r) => ({ ...r, dailyLoss: null, dailyLossKind: undefined }));
        }
      }
      out.push(q);
    }
  }
  return out;
}

/** Un onglet de l'assistant : un programme seul, ou une famille de jumeaux. */
export interface ProgramTab {
  id: string;
  name: string;
  short?: string;
  tagline?: string;
  members: PropProgram[];
}

export function programTabs(c: FirmCatalog): ProgramTab[] {
  const tabs = new Map<string, ProgramTab>();
  for (const p of c.programs) {
    const id = p.family ?? p.id;
    let tab = tabs.get(id);
    if (!tab) {
      const f = c.families?.[id];
      tab = f
        ? { id, name: f.name, short: f.short, tagline: f.tagline, members: [] }
        : { id, name: p.name, short: p.short, tagline: p.tagline, members: [] };
      tabs.set(id, tab);
    }
    tab.members.push(p);
  }
  return [...tabs.values()];
}

/**
 * Les bascules d'un onglet : seulement les axes sur lesquels ses membres
 * diffèrent. Une bascule à une seule position ne serait pas un choix.
 */
export function tabAxes(tab: ProgramTab): { track: string[]; dd: DrawdownKind[]; dailyLoss: boolean[] } {
  const uniq = <T,>(xs: (T | undefined)[]) => [...new Set(xs.filter((x): x is T => x !== undefined))];
  const choice = <T,>(xs: T[]) => (xs.length > 1 ? xs : []);
  return {
    track: choice(uniq(tab.members.map((m) => m.variant?.track))),
    dd: choice(uniq(tab.members.map((m) => m.variant?.dd))),
    dailyLoss: choice(uniq(tab.members.map((m) => m.variant?.dailyLoss))),
  };
}

/**
 * Le membre le plus proche de la combinaison voulue. `first` est l'axe que
 * l'utilisateur vient de toucher : il doit l'emporter, quitte à ce que l'autre
 * axe bouge (Rapid EOD n'existe pas dans toutes les combinaisons).
 */
export function pickVariant(members: PropProgram[], want: ProgramVariant, first?: keyof ProgramVariant): PropProgram {
  const match = (m: PropProgram, k: keyof ProgramVariant) => want[k] === undefined || m.variant?.[k] === want[k];
  const pool = first ? members.filter((m) => match(m, first)) : members;
  const from = pool.length ? pool : members;
  const keys: (keyof ProgramVariant)[] = ["track", "dd", "dailyLoss"];
  return from.find((m) => keys.every((k) => match(m, k)))
    /* Faute de combinaison exacte, la formule prime : c'est le produit, le
       drawdown et la perte journalière n'en sont que des réglages. */
    || from.find((m) => match(m, "track"))
    || from[0];
}
