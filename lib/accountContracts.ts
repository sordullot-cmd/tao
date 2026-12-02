/**
 * Le CONTRAT d'un compte : ce qu'il reste à faire pour le passer financé, et
 * ce qu'on en a retiré une fois qu'il l'est.
 *
 * ── Ce que ce module ajoute ──────────────────────────────────────────────
 * L'app savait déjà additionner des P&L. Elle ne savait pas répondre aux deux
 * questions qu'on se pose vraiment devant un compte de prop firm : « combien
 * me manque-t-il, et de combien puis-je encore perdre ? » avant, « combien
 * ai-je sorti, et quand puis-je redemander ? » après. Les deux se calculent à
 * partir des trades déjà enregistrés — rien à ressaisir — plus deux choses que
 * seul l'utilisateur connaît : le barème exact de son compte, et les retraits
 * qu'il a effectivement reçus.
 *
 * ── Où ça vit ────────────────────────────────────────────────────────────
 * Dans le magasin générique (`useCloudState`), pas dans une colonne : ni
 * migration SQL, ni schéma à décrire, et le relais entre instances fait que la
 * carte du compte et la liste des comptes voient les mêmes écritures. Le
 * magasin est NORMALISÉ à la lecture plutôt que migré, si bien qu'un champ
 * ajouté plus tard prend sa valeur par défaut chez les anciens comptes.
 *
 * ── Reprise de l'existant ────────────────────────────────────────────────
 * `readFundedMeta()` (localStorage, cf. lib/propFirms) portait déjà la date de
 * passage financé et le minimum de retrait. Ces valeurs sont REPRISES à la
 * première lecture au lieu d'être perdues : personne ne doit ressaisir ce
 * qu'il avait déjà renseigné.
 */

import { parseAccountSize, readFundedMeta } from "@/lib/propFirms";
import { firmBrandId } from "@/lib/accountBrand";
import { resolveAccountRules, resolveProgramRules, type AccountRules } from "@/lib/propFirmRules";
import { tradeInstant, type DatedTrade } from "@/lib/tradeOrder";

export const CONTRACTS_KEY = "tao_account_contracts";
export const CONTRACTS_CLOUD_KEY = "account_contracts";

/** Un retrait effectivement demandé, avec ce que l'utilisateur en sait. */
export interface Payout {
  id: string;
  /** Jour du retrait, `AAAA-MM-JJ`. */
  date: string;
  amount: number;
  /** « en attente » tant que la firme n'a pas versé. */
  pending?: boolean;
  note?: string;
}

/**
 * Ce que l'utilisateur a posé LUI-MÊME sur ce compte.
 *
 * Tout ce qui vaut `null` suit le barème de la firme ou le défaut du type de
 * compte : les comptes jamais édités profitent des règles corrigées sans
 * écraser les valeurs saisies à la main.
 */
export interface AccountContract {
  target: number | null;
  maxDD: number | null;
  minDays: number | null;
  dailyLoss: number | null;
  /** Part maximale du profit total que peut représenter le meilleur jour. */
  consistencyPct: number | null;
  /**
   * Drawdown EOD trailing (`true`) ou statique (`false`). `null` suit la
   * firme — FTMO est statique, presque tout le monde ailleurs est en EOD.
   */
  trailing: boolean | null;
  payoutMin: number | null;
  /** Matelas à laisser sur le compte : il ne part jamais avec le retrait. */
  payoutBuffer: number | null;
  payoutDays: number | null;
  payoutWinDays: number | null;
  /** Jour de passage financé : les compteurs du financé repartent de là. */
  fundedAt: string | null;
  payouts: Payout[];
  /**
   * Type du compte AVANT son passage en échec. `account_type` vaut alors
   * « failed », et sans ce champ on ne saurait plus quel barème ni quel point
   * de départ (éval ou financé) relire sur la page du compte.
   */
  failedFrom: "eval" | "funded" | null;
  /**
   * Programme de la firme (« alphafutures:advanced », cf. lib/propCatalog).
   * C'est lui qui donne au compte sa grille exacte ; `null` = compte d'avant
   * le catalogue, qui garde le barème par taille.
   */
  program: string | null;
}

export type ContractStore = Record<string, AccountContract>;

const EMPTY: AccountContract = {
  target: null, maxDD: null, minDays: null, dailyLoss: null, consistencyPct: null, trailing: null,
  payoutMin: null, payoutBuffer: null, payoutDays: null, payoutWinDays: null,
  fundedAt: null, payouts: [], failedFrom: null, program: null,
};

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const dayOf = (v: unknown): string => String(v ?? "").slice(0, 10);

/** Un contrat lisible, quelle que soit la forme trouvée dans le magasin. */
export function normalizeContract(raw: unknown): AccountContract {
  const r = (raw || {}) as Record<string, unknown>;
  const payouts = Array.isArray(r.payouts) ? r.payouts : [];
  return {
    target: num(r.target),
    maxDD: num(r.maxDD),
    minDays: num(r.minDays),
    dailyLoss: num(r.dailyLoss),
    consistencyPct: r.consistencyPct == null || r.consistencyPct === "" ? null : num(r.consistencyPct),
    trailing: typeof r.trailing === "boolean" ? r.trailing : null,
    payoutMin: num(r.payoutMin),
    payoutBuffer: num(r.payoutBuffer),
    payoutDays: num(r.payoutDays),
    payoutWinDays: num(r.payoutWinDays),
    fundedAt: dayOf(r.fundedAt) || null,
    failedFrom: r.failedFrom === "eval" || r.failedFrom === "funded" ? r.failedFrom : null,
    program: typeof r.program === "string" && r.program.includes(":") ? r.program : null,
    payouts: payouts
      .map((p, i) => {
        const o = (p || {}) as Record<string, unknown>;
        const amount = num(o.amount) ?? 0;
        const date = dayOf(o.date);
        if (!date) return null;
        return {
          id: String(o.id ?? `${date}-${i}`),
          date,
          amount,
          pending: o.pending === true,
          note: o.note ? String(o.note) : undefined,
        } as Payout;
      })
      .filter((p): p is Payout => p !== null)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
  };
}

/**
 * Le magasin entier, normalisé, complété par les métadonnées « financé » de
 * l'ancienne version pour les comptes qui n'ont pas encore de contrat propre.
 */
export function normalizeStore(raw: unknown): ContractStore {
  const src = (raw || {}) as Record<string, unknown>;
  const out: ContractStore = {};
  for (const [id, v] of Object.entries(src)) out[id] = normalizeContract(v);

  /* Reprise : `funded_at` et `funded_payout_min` étaient déjà renseignés sur la
     page Comptes. On ne les recopie que là où le contrat ne dit rien — une
     valeur saisie ici doit rester la plus forte. */
  const legacy = readFundedMeta();
  for (const [id, meta] of Object.entries(legacy || {})) {
    const cur = out[id] || { ...EMPTY };
    out[id] = {
      ...cur,
      fundedAt: cur.fundedAt ?? (dayOf(meta?.funded_at) || null),
      payoutMin: cur.payoutMin ?? num(meta?.funded_payout_min),
      maxDD: cur.maxDD ?? num(meta?.funded_max_dd),
    };
  }
  return out;
}

/** Le contrat d'un compte, jamais `undefined`. */
export function contractOf(store: ContractStore | null | undefined, accountId: string): AccountContract {
  return (store || {})[accountId] || { ...EMPTY };
}

/** Lecture SYNCHRONE, hors composant — la liste des comptes en a besoin. */
export function readContracts(): ContractStore {
  if (typeof window === "undefined") return {};
  try {
    return normalizeStore(JSON.parse(localStorage.getItem(CONTRACTS_KEY) || "{}"));
  } catch {
    return normalizeStore({});
  }
}

/* ─── Objectifs effectifs ─────────────────────────────────────────────────── */

export interface Objectives {
  target: number;
  maxDD: number;
  trailing: boolean;
  /** Trailing intraday (cf. `AccountRules.intraday`) ; faux si statique. */
  intraday: boolean;
  minDays: number;
  dailyLoss: number;
  /** Part maximale du profit total attribuable au meilleur jour. 0 = désactivée. */
  consistencyPct: number;
  payoutMin: number;
  payoutBuffer: number;
  payoutDays: number;
  payoutWinDays: number;
  winDayMin: number;
  /** Barème de la firme, repli générique, ou valeurs saisies à la main. */
  source: "firm" | "default" | "custom";
  /**
   * La cible monte avec la consistance (cf. `evalProgress`) : évaluation à
   * règle de consistance, cible non saisie à la main. Une cible saisie reste
   * celle de l'utilisateur, telle quelle.
   */
  targetFollowsConsistency?: boolean;
}

/** Drawdown d'un financé quand ni la firme ni le compte n'en disent rien. */
export const FUNDED_DEFAULT_DD = 2_000;

/**
 * Le barème de la firme, écrasé champ par champ par ce que l'utilisateur a posé.
 *
 * Un FINANCÉ est en EOD trailing d'office, quel que soit le barème : c'est la
 * règle des comptes financés futures, et un plancher statique y annoncerait
 * une marge qui grossit avec les gains alors qu'elle reste de 2 000. Seul un
 * choix explicite sur le compte (`trailing: false`) l'en sort.
 */
export function resolveObjectives(
  contract: AccountContract,
  rules: AccountRules,
  { funded = false }: { funded?: boolean } = {},
): Objectives {
  const pick = (mine: number | null, theirs: number) => (mine == null ? theirs : mine);
  const edited = [
    contract.target, contract.maxDD, contract.minDays, contract.dailyLoss,
    contract.consistencyPct,
    contract.payoutMin, contract.payoutBuffer, contract.payoutDays, contract.payoutWinDays,
    contract.trailing,
  ].some(v => v != null);
  /* Cible « de base » d'un compte à consistance : celle de la firme, relevée
     par `evalProgress` quand le meilleur jour l'exige. Une cible saisie (non
     nulle) reste celle de l'utilisateur. */
  const consistencyPct = pick(contract.consistencyPct, rules.consistencyPct ?? (funded ? 40 : 50));
  const followsConsistency = !contract.target && consistencyPct > 0;
  const trailing = contract.trailing ?? (funded ? true : rules.trailing);
  return {
    target: followsConsistency ? rules.target : pick(contract.target, rules.target),
    maxDD: pick(contract.maxDD, rules.maxDD || (funded ? FUNDED_DEFAULT_DD : 0)),
    trailing,
    /* Le compte ne choisit qu'entre trailing et statique : repassé en
       trailing, il reprend la mesure de sa grille, intraday comprise. */
    intraday: trailing && !!rules.intraday,
    minDays: pick(contract.minDays, rules.minDays),
    dailyLoss: pick(contract.dailyLoss, rules.dailyLoss),
    consistencyPct: pick(contract.consistencyPct, rules.consistencyPct ?? (funded ? 40 : 50)),
    payoutMin: pick(contract.payoutMin, rules.payoutMin),
    payoutBuffer: pick(contract.payoutBuffer, rules.payoutBuffer),
    payoutDays: pick(contract.payoutDays, rules.payoutDays),
    payoutWinDays: pick(contract.payoutWinDays, rules.payoutWinDays),
    winDayMin: rules.winDayMin,
    source: edited ? "custom" : rules.source,
    targetFollowsConsistency: followsConsistency,
  };
}

/**
 * Le barème d'un compte : la grille de son programme quand il en a un, le
 * barème par taille de sa firme sinon. Une seule porte, pour que la liste, la
 * carte et la bascule en échec lisent le même chiffre.
 */
export function rulesForAccount(
  account: { account_type?: string | null; eval_account_size?: string | null } | null | undefined,
  contract: AccountContract,
  firm: { brand?: string | null; name?: string } | null | undefined,
): AccountRules {
  const phase = contractTypeOf(account, contract) === "funded" ? "funded" : "eval";
  return resolveProgramRules(contract.program, account?.eval_account_size, phase)
    ?? resolveAccountRules(firmBrandId(firm), parseAccountSize(account?.eval_account_size));
}

/* ─── Progression ────────────────────────────────────────────────────────── */

interface ContractTrade extends DatedTrade {
  pnl?: unknown;
}

/** Les trades postérieurs à `since` (jour inclus), du plus ancien au plus récent. */
function since(trades: ContractTrade[] | null | undefined, from: string | null): ContractTrade[] {
  const floor = from ? `${from}T00:00:00` : "";
  return [...(trades || [])]
    .filter(tr => dayOf(tr?.date))
    .map(tr => ({ tr, at: tradeInstant({ ...tr, date: dayOf(tr.date) }) }))
    .filter(({ at }) => !floor || at >= floor)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ tr }) => tr);
}

/** P&L par jour tradé, dans l'ordre. */
function dailyPnl(trades: ContractTrade[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const tr of trades) {
    const d = dayOf(tr.date);
    byDay.set(d, (byDay.get(d) || 0) + (Number(tr.pnl) || 0));
  }
  return byDay;
}

export interface EvalProgress {
  pnl: number;
  /**
   * Le plus haut cumul de CLÔTURE atteint — c'est lui, et non le plus haut du
   * jour, qui fait monter un drawdown EOD.
   */
  peak: number;
  /** Cible effective — relevée par la consistance quand elle l'exige. */
  target: number;
  /** La consistance a relevé la cible au-dessus de celle de la firme. */
  targetRaised: boolean;
  /** 0 à 1 — borné, pour une barre qui ne déborde pas. */
  pct: number;
  /** Ce qui est déjà mangé de la marge, maintenant. */
  ddUsed: number;
  maxDD: number;
  /** Ce qui sépare le solde du plancher, maintenant. */
  ddLeft: number;
  /** Le plancher en P&L : le cumul à ne jamais toucher. */
  floor: number;
  /**
   * Le trailing a rattrapé le capital de départ : le plancher n'en bougera
   * plus. C'est le moment où la marge cesse d'être un sursis et devient du
   * profit qu'on peut perdre sans perdre le compte.
   */
  locked: boolean;
  daysTraded: number;
  minDays: number;
  /** La pire journée, en négatif. */
  worstDay: number;
  /**
   * Plus gros P&L journalier positif du CYCLE de consistance : depuis le
   * dernier retrait s'il y en a un, depuis le début de la période sinon. La
   * journée en cours y entre telle qu'elle est, sans attendre la clôture.
   */
  bestDay: number;
  /** Profit des trades du même cycle, avant retraits. */
  tradingPnl: number;
  /** Part du profit total attribuable au meilleur jour. */
  bestDayPct: number;
  consistencyLimit: number;
  /** Profit net supplémentaire à répartir sur de futurs jours pour respecter la règle. */
  consistencyRemaining: number;
  consistencyMet: boolean;
  dailyLoss: number;
  /** Tous les objectifs sont tenus : le compte peut passer financé. */
  passed: boolean;
  /** Une limite a été franchie — le compte est perdu, pas en retard. */
  breached: boolean;
  /** Jour où la limite a été touchée, `AAAA-MM-JJ`. */
  failedAt: string | null;
  /** Laquelle : le plancher du drawdown, ou la perte maximale du jour. */
  failReason: "drawdown" | "daily" | null;
}

interface ProgressScope {
  /** Les compteurs repartent de ce jour (passage financé). */
  from?: string | null;
  /** Retraits : l'argent sorti fait baisser le solde, pas le plancher. */
  payouts?: Payout[] | null;
  /** Jour en cours (AAAA-MM-JJ) : sa séance n'est pas close. Défaut : aujourd'hui, heure locale. */
  today?: string;
}

/* Date locale et non `toISOString()` : en UTC, la séance du soir à Paris
   basculerait au lendemain et serait tenue pour close. */
const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Où en est un compte face à ses limites.
 *
 * Le drawdown se mesure de deux façons selon la firme, et la différence n'est
 * pas un détail : STATIQUE, il se compte depuis le capital de départ ;
 * TRAILING, il suit le plus haut atteint — à +2 000 sur un compte à 2 500 de
 * marge, il reste 2 500 et non 4 500. Se tromper de mesure fait croire à une
 * réserve qui n'existe pas.
 *
 * Le trailing est EOD : le plancher ne monte qu'avec la CLÔTURE de la journée.
 * Le suivre trade par trade, comme avant, faisait payer un pic intraday rendu
 * dans la séance — exactement ce que l'EOD épargne, et la raison pour laquelle
 * on choisit ce type de compte. En revanche le plancher est TOUCHÉ en séance :
 * c'est chaque trade qui se compare à lui, pas la clôture.
 *
 * Un programme INTRADAY fait l'inverse : le plancher suit le plus haut
 * atteint en séance. Faute de cours tick par tick, ce plus haut est celui du
 * cumul après chaque trade clôturé — un pic latent jamais encaissé échappe à
 * la mesure, qui reste donc un peu optimiste ; c'est la meilleure lecture que
 * les trades permettent.
 *
 * Il cesse de monter au capital de départ (plancher à 0 en P&L), comme chez
 * Topstep : sinon un compte à +10 000 aurait un plancher à +7 500, et
 * annoncerait l'échec d'un compte qui, chez la firme, est encore largement
 * vivant.
 *
 * L'échec est COLLANT : un plancher touché ne se rattrape pas en regagnant ce
 * qui a été perdu. La firme a déjà fermé le compte.
 */
export function evalProgress(
  trades: ContractTrade[] | null | undefined,
  obj: Objectives,
  scope: ProgressScope = {},
): EvalProgress {
  const list = since(trades, scope.from ?? null);
  const floorOf = (eodPeak: number) =>
    (obj.trailing ? Math.min(Math.max(0, eodPeak), obj.maxDD) : 0) - obj.maxDD;

  /* Les retraits se rangent à leur jour, après les trades : ils baissent le
     solde de clôture sans jamais faire monter le pic. */
  const payoutsByDay = new Map<string, number>();
  for (const p of scope.payouts || []) {
    if (scope.from && p.date < scope.from) continue;
    payoutsByDay.set(p.date, (payoutsByDay.get(p.date) || 0) + (Number(p.amount) || 0));
  }

  /* La consistance repart de zéro à chaque retrait : le meilleur jour et le
     profit qu'on lui compare ne regardent que les journées APRÈS le dernier
     payout. Le jour même du retrait reste dans le cycle d'avant — on demande
     le payout sur ce qu'on a déjà fait. Le drawdown, lui, continue de courir
     sur toute la période : c'est le même compte. */
  const consFrom = (scope.payouts || [])
    .map(p => p.date)
    .filter(d => d && (!scope.from || d >= scope.from))
    .sort()
    .pop() || null;
  const inCycle = (day: string) => !consFrom || day > consFrom;

  let cum = 0, tradingPnl = 0, eodPeak = 0, worstDay = 0, bestDay = 0;
  let failedAt: string | null = null;
  let failReason: EvalProgress["failReason"] = null;
  const days = new Set<string>();
  let current = "", dayPnl = 0;
  const fail = (day: string, reason: "drawdown" | "daily") => {
    if (failedAt) return;
    failedAt = day;
    failReason = reason;
  };

  /* La pire journée se lit à la CLÔTURE (c'est le chiffre du calendrier) ;
     la limite journalière, elle, se touche en séance — d'où deux mesures. */
  const closeDay = (day: string) => {
    if (dayPnl < worstDay) worstDay = dayPnl;
    if (inCycle(day) && dayPnl > bestDay) bestDay = dayPnl;
    cum -= payoutsByDay.get(day) || 0;
    payoutsByDay.delete(day);
    if (cum > eodPeak) eodPeak = cum;
  };

  for (const tr of list) {
    const day = dayOf(tr.date);
    if (day !== current) {
      if (current) closeDay(current);
      /* Un retrait posé un jour SANS trade doit passer avant la séance
         suivante, sinon il gonflerait le solde le temps d'une journée. */
      for (const d of [...payoutsByDay.keys()].sort()) {
        if (d < day) { cum -= payoutsByDay.get(d) || 0; payoutsByDay.delete(d); }
      }
      current = day;
      dayPnl = 0;
      days.add(day);
    }
    const floor = floorOf(eodPeak);
    const pnl = Number(tr.pnl) || 0;
    cum += pnl;
    if (inCycle(day)) tradingPnl += pnl;
    dayPnl += pnl;
    if (obj.maxDD > 0 && cum <= floor) fail(day, "drawdown");
    if (obj.dailyLoss > 0 && -dayPnl >= obj.dailyLoss) fail(day, "daily");
    if (obj.intraday && cum > eodPeak) eodPeak = cum;
  }
  /* La journée en cours n'est pas close : son P&L compte dans le solde, mais
     ne fait PAS monter le pic. La fermer ici faisait grimper le plancher en
     pleine séance — l'inverse exact de l'EOD. */
  const today = scope.today ?? localDay(new Date());
  if (current) {
    if (current < today) closeDay(current);
    else {
      if (dayPnl < worstDay) worstDay = dayPnl;
      if (inCycle(current) && dayPnl > bestDay) bestDay = dayPnl;
    }
  }
  for (const v of payoutsByDay.values()) cum -= v;

  const floor = floorOf(eodPeak);
  const breached = failedAt !== null;
  const ddLeft = obj.maxDD > 0 && !breached ? Math.max(0, cum - floor) : 0;
  const daysTraded = days.size;
  /* Cible de base d'un compte à consistance : celle de la firme, tant que la
     consistance n'exige pas plus. Au-delà, le profit qui rend la règle
     tenable — à 50 %, un meilleur jour de 1 560 impose 3 120 et un centime
     (pile la limite compte comme au-dessus). Sans trade, rien ne s'ajoute.
     Le profit exigé est celui du CYCLE (depuis le dernier retrait) ; on le
     ramène au cumul du compte, que la cible mesure. Une cible saisie à la
     main n'est jamais touchée. */
  const consistencyTarget = obj.targetFollowsConsistency && obj.consistencyPct > 0 && bestDay > 0
    ? (cum - tradingPnl) + Math.floor(bestDay / (obj.consistencyPct / 100) * 100) / 100 + 0.01
    : 0;
  /* Un financé de programme n'a pas de cible au catalogue (0) : c'est alors
     la consistance seule qui en donne une, dès le premier jour en profit. */
  const target = Math.max(obj.target, consistencyTarget);
  const targetOk = target > 0 && cum >= target;
  const daysOk = daysTraded >= obj.minDays;
  const bestDayPct = tradingPnl > 0 ? bestDay / tradingPnl * 100 : 0;
  const consistencyMet = obj.consistencyPct <= 0 || tradingPnl <= 0 || bestDayPct <= obj.consistencyPct;
  const consistencyRemaining = consistencyMet || tradingPnl <= 0 || bestDay <= 0
    ? 0
    : Math.ceil(Math.max(0, bestDay / (obj.consistencyPct / 100) - tradingPnl) * 100) / 100;

  return {
    pnl: cum,
    peak: eodPeak,
    target,
    targetRaised: target > obj.target,
    pct: target > 0 ? Math.max(0, Math.min(1, cum / target)) : 0,
    ddUsed: obj.maxDD > 0 ? Math.max(0, obj.maxDD - ddLeft) : 0,
    maxDD: obj.maxDD,
    ddLeft,
    floor,
    locked: obj.trailing && obj.maxDD > 0 && eodPeak >= obj.maxDD,
    daysTraded,
    minDays: obj.minDays,
    worstDay,
    bestDay,
    tradingPnl,
    bestDayPct,
    consistencyLimit: obj.consistencyPct,
    consistencyRemaining,
    consistencyMet,
    dailyLoss: obj.dailyLoss,
    passed: targetOk && daysOk && consistencyMet && !breached,
    breached,
    failedAt,
    failReason,
  };
}

export interface AccountAxis {
  /** Valeur du compte sous laquelle l'évaluation est perdue. */
  floor: number;
  /** Valeur du compte à la cible. */
  ceiling: number;
  /** Valeur du compte maintenant. */
  current: number;
  /** Valeur de départ — le capital, ou 0 si la taille n'est pas renseignée. */
  start: number;
}

/**
 * L'évaluation vue comme un SEGMENT du compte : un plancher, un plafond, et
 * nous quelque part entre les deux.
 *
 * Le plancher est le nombre qu'on regarde vraiment en séance — « 50k moins le
 * drawdown », soit la valeur à ne jamais franchir. Il ne vaut `capital − maxDD`
 * qu'au départ : sur un drawdown TRAILING, il monte avec la plus haute clôture
 * (à +2 000 sur un compte à 2 500 de marge, le plancher est déjà remonté de
 * 2 000). L'afficher figé donnerait une réserve qui n'existe plus.
 *
 * Sans taille de compte renseignée, l'axe retombe en P&L pur (départ à zéro,
 * plancher négatif) : la lecture reste juste, seule l'échelle change.
 */
export function accountAxis(
  capital: number | null | undefined,
  progress: EvalProgress,
  obj: Objectives,
): AccountAxis {
  const c = Number(capital);
  const start = Number.isFinite(c) && c > 0 ? c : 0;
  return {
    floor: start + progress.floor,
    ceiling: start + obj.target,
    current: start + progress.pnl,
    start,
  };
}

export interface PayoutState {
  /** P&L réalisé depuis le passage financé. */
  earned: number;
  /** Somme des retraits enregistrés (les en attente comptent : l'argent est sorti). */
  withdrawn: number;
  /** Ce qui reste sur le compte et n'a pas encore été retiré. */
  balance: number;
  /** Matelas que la firme veut voir rester sur le compte. 0 = aucun. */
  buffer: number;
  /** La part du solde qui dépasse le matelas — le plafond d'un retrait. */
  withdrawable: number;
  min: number;
  daysTraded: number;
  daysRequired: number;
  winDays: number;
  winDaysRequired: number;
  /** Rien ne s'y oppose : le retrait peut être demandé maintenant. */
  eligible: boolean;
  /** Ce qu'on peut demander aujourd'hui — 0 tant qu'une condition manque. */
  available: number;
  /** Ce qui manque, en une phrase, ou `null` si rien ne manque. */
  blocker: string | null;
  /** Date du dernier retrait, pour la lecture de l'historique. */
  lastAt: string | null;
  /** Le plancher a été touché depuis le passage financé : le compte est perdu. */
  failed: boolean;
}

/**
 * Où en est un compte financé côté retraits.
 *
 * Le solde retirable n'est pas le P&L : c'est le P&L MOINS ce qui a déjà été
 * sorti. La colonne « payout dispo » de la liste des comptes montrait le P&L
 * brut, si bien qu'un retrait encaissé restait affiché comme disponible et que
 * la même somme se comptait deux fois.
 *
 * Et ce n'est pas non plus tout ce qui reste : le MATELAS de la firme (safety
 * net) se gagne d'abord et ne sort jamais. Sur un Apex 50k, un compte à +3 200
 * ne laisse pas partir 3 200 mais 600 — le reste est le matelas de 2 600 qui
 * doit être là au moment de la demande et encore là après le virement. C'est la
 * différence entre un payout accordé et un payout refusé en entier.
 */
export function payoutState(
  trades: ContractTrade[] | null | undefined,
  contract: AccountContract,
  obj: Objectives,
): PayoutState {
  const list = since(trades, contract.fundedAt);
  const earned = list.reduce((s, tr) => s + (Number(tr.pnl) || 0), 0);
  const withdrawn = contract.payouts.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const balance = earned - withdrawn;

  /* Les jours tradés et gagnants repartent de zéro à chaque retrait, comme
     la consistance : un jour qui a servi à un payout ne sert pas au suivant.
     Le jour du retrait reste dans le cycle d'avant. Le solde, lui, se compte
     toujours depuis le passage financé. */
  const lastPayout = contract.payouts
    .map(p => p.date)
    .filter(d => d && (!contract.fundedAt || d >= contract.fundedAt))
    .sort()
    .pop() || null;
  const byDay = dailyPnl(lastPayout ? list.filter(tr => dayOf(tr.date) > lastPayout) : list);
  const daysTraded = byDay.size;
  const winDays = [...byDay.values()].filter(v => v >= Math.max(1, obj.winDayMin)).length;

  const buffer = Math.max(0, obj.payoutBuffer);
  /* Ce qui DÉPASSE le matelas, jamais le solde : c'est le seul chiffre qu'on
     ait le droit de demander, et c'est donc lui qu'on compare au minimum de
     retrait. Comparer le solde laisserait annoncer « 500 disponibles » sur un
     compte dont les 500 sont précisément ce qui manque au matelas. */
  const withdrawable = Math.max(0, balance - buffer);

  const daysMissing = Math.max(0, obj.payoutDays - daysTraded);
  const winMissing = Math.max(0, obj.payoutWinDays - winDays);
  /* `<=` et non `<` : un solde pile au niveau du matelas le constitue sans rien
     laisser au-dessus, et annoncer « 0 à retirer » comme une éligibilité ferait
     ouvrir une demande vide. */
  const belowBuffer = buffer > 0 && balance <= buffer;
  const belowMin = obj.payoutMin > 0 && withdrawable < obj.payoutMin;
  /* Le financé a son propre plancher, compté depuis le passage : la firme ne
     verse rien sur un compte qu'elle a fermé, quel que soit le solde affiché. */
  const progress = evalProgress(trades, obj, { from: contract.fundedAt, payouts: contract.payouts });
  const failed = progress.breached;

  /* Un seul obstacle annoncé à la fois, le plus proche du terrain : savoir
     qu'il manque « 2 jours gagnants ET 300 $ » n'aide pas plus que de savoir
     ce qui bloque en premier, et deux phrases se lisent moins vite qu'une. */
  const blocker =
    failed ? "Compte en échec"
    : balance <= 0 ? "Rien à retirer pour le moment"
    : daysMissing > 0 ? `Encore ${daysMissing} jour${daysMissing > 1 ? "s" : ""} tradé${daysMissing > 1 ? "s" : ""}`
    : winMissing > 0 ? `Encore ${winMissing} jour${winMissing > 1 ? "s" : ""} gagnant${winMissing > 1 ? "s" : ""}`
    : belowBuffer ? `Buffer à conserver pas encore dépassé`
    : belowMin ? `Minimum de retrait non atteint`
    : !progress.consistencyMet ? "Limite de consistency dépassée"
    : null;

  return {
    earned,
    withdrawn,
    balance,
    buffer,
    withdrawable,
    min: obj.payoutMin,
    daysTraded,
    daysRequired: obj.payoutDays,
    winDays,
    winDaysRequired: obj.payoutWinDays,
    eligible: blocker === null,
    available: blocker === null ? withdrawable : 0,
    blocker,
    lastAt: contract.payouts[0]?.date ?? null,
    failed,
  };
}

/* ─── Écritures ──────────────────────────────────────────────────────────── */

/** Identifiant d'un retrait — unique sans dépendre de `crypto`, absent en test. */
export function newPayoutId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Le magasin, un contrat remplacé. Rend un NOUVEL objet (état React). */
export function withContract(
  store: ContractStore | null | undefined,
  accountId: string,
  patch: Partial<AccountContract>,
): ContractStore {
  const base = contractOf(store, accountId);
  return { ...(store || {}), [accountId]: normalizeContract({ ...base, ...patch }) };
}

/** Le magasin, un retrait ajouté au compte. */
export function withPayout(
  store: ContractStore | null | undefined,
  accountId: string,
  payout: Omit<Payout, "id"> & { id?: string },
): ContractStore {
  const base = contractOf(store, accountId);
  const entry: Payout = { ...payout, id: payout.id || newPayoutId() };
  return withContract(store, accountId, { payouts: [entry, ...base.payouts] });
}

/** Le magasin, un retrait retiré du compte. */
export function withoutPayout(
  store: ContractStore | null | undefined,
  accountId: string,
  payoutId: string,
): ContractStore {
  const base = contractOf(store, accountId);
  return withContract(store, accountId, { payouts: base.payouts.filter(p => p.id !== payoutId) });
}

/* ─── Comptes en échec ───────────────────────────────────────────────────── */

export const FAILED_TYPE = "failed";

/* Clé du GROUPE des comptes en échec — ligne dépliée de la page Comptes,
   entité des plus actifs, page du groupe. Préfixée pour ne jamais croiser un
   id de firme. */
export const FAILED_GROUP = "group:failed";

/** Le compte a été basculé en échec — c'est le seul test que les pages font. */
export function isFailedAccount(account: object | null | undefined): boolean {
  // `object` et non un type de compte : les hooks n'exposent pas tous `account_type`.
  return ((account as { account_type?: string | null } | null)?.account_type || "") === FAILED_TYPE;
}

/**
 * Le type sous lequel LIRE un compte : celui d'avant l'échec s'il est tombé.
 * Le barème et le point de départ (éval entière, ou financé depuis son
 * passage) en dépendent ; « failed » n'en dit rien.
 */
export function contractTypeOf(
  account: { account_type?: string | null } | null | undefined,
  contract: AccountContract,
): string {
  const type = account?.account_type || "live";
  return type === FAILED_TYPE ? contract.failedFrom || "eval" : type;
}

/* ─── Vue d'ensemble ─────────────────────────────────────────────────────── */

interface PayoutAccount {
  id: string;
  account_type?: string | null;
  eval_account_size?: string | null;
  firm_id?: string | null;
}

/**
 * L'état des retraits de CHAQUE compte financé, en un passage.
 *
 * Cette porte existe pour que la liste des comptes, la page d'une firme et la
 * carte d'un compte disent le même chiffre. Elles le calculaient chacune de son
 * côté — `P&L − minimum de retrait` — et se trompaient de la même façon : un
 * retrait déjà encaissé restait compté comme disponible. Un seul calcul, une
 * seule occasion de se tromper.
 */
export function payoutsByAccount(
  accounts: PayoutAccount[] | null | undefined,
  trades: (ContractTrade & { account_id?: string })[] | null | undefined,
  store: ContractStore | null | undefined,
  firmById: Map<string, { brand?: string | null; name?: string }> | null | undefined,
): Map<string, PayoutState> {
  const byAccount = new Map<string, ContractTrade[]>();
  for (const tr of trades || []) {
    const id = String(tr?.account_id ?? "");
    if (!id) continue;
    const list = byAccount.get(id);
    if (list) list.push(tr);
    else byAccount.set(id, [tr]);
  }

  const out = new Map<string, PayoutState>();
  for (const acc of accounts || []) {
    if ((acc.account_type || "live") !== "funded") continue;
    const contract = contractOf(store, acc.id);
    const firm = (acc.firm_id ? firmById?.get(acc.firm_id) : null) ?? null;
    const rules = rulesForAccount(acc, contract, firm);
    out.set(acc.id, payoutState(byAccount.get(acc.id) || [], contract, resolveObjectives(contract, rules, { funded: true })));
  }
  return out;
}

/**
 * L'état face aux limites de chaque compte de prop firm, en un passage.
 *
 * Même raison d'être que `payoutsByAccount` : la liste des comptes doit dire
 * « échec » sur le même calcul que la carte du compte, sans le refaire à sa
 * façon. Un financé se compte depuis son passage, retraits déduits.
 */
export function progressByAccount(
  accounts: PayoutAccount[] | null | undefined,
  trades: (ContractTrade & { account_id?: string })[] | null | undefined,
  store: ContractStore | null | undefined,
  firmById: Map<string, { brand?: string | null; name?: string }> | null | undefined,
): Map<string, EvalProgress> {
  const byAccount = new Map<string, ContractTrade[]>();
  for (const tr of trades || []) {
    const id = String(tr?.account_id ?? "");
    if (!id) continue;
    const list = byAccount.get(id);
    if (list) list.push(tr);
    else byAccount.set(id, [tr]);
  }

  const out = new Map<string, EvalProgress>();
  for (const acc of accounts || []) {
    const contract = contractOf(store, acc.id);
    const type = contractTypeOf(acc, contract);
    if (type !== "eval" && type !== "funded") continue;
    const firm = (acc.firm_id ? firmById?.get(acc.firm_id) : null) ?? null;
    const rules = rulesForAccount(acc, contract, firm);
    const scope = type === "funded" ? { from: contract.fundedAt, payouts: contract.payouts } : {};
    const obj = resolveObjectives(contract, rules, { funded: type === "funded" });
    out.set(acc.id, evalProgress(byAccount.get(acc.id) || [], obj, scope));
  }
  return out;
}

/**
 * Les comptes encore vivants dont le plancher vient d'être touché : ceux que
 * la coquille doit basculer en échec. Un compte déjà « failed » n'y figure
 * jamais — la bascule n'a lieu qu'une fois.
 */
export function accountsToFail(
  accounts: PayoutAccount[] | null | undefined,
  trades: (ContractTrade & { account_id?: string })[] | null | undefined,
  store: ContractStore | null | undefined,
  firmById: Map<string, { brand?: string | null; name?: string }> | null | undefined,
): Array<{ id: string; from: "eval" | "funded" }> {
  const alive = (accounts || []).filter(a => !isFailedAccount(a));
  const progress = progressByAccount(alive, trades, store, firmById);
  const out: Array<{ id: string; from: "eval" | "funded" }> = [];
  for (const acc of alive) {
    if (!progress.get(acc.id)?.breached) continue;
    out.push({ id: acc.id, from: acc.account_type === "funded" ? "funded" : "eval" });
  }
  return out;
}

/**
 * L'inverse : les comptes « failed » que le calcul ne fait plus tomber, à
 * rendre à leur type d'avant. L'échec reste collant face aux TRADES — un
 * plancher touché le reste, et le calcul le redit à chaque passage —, mais pas
 * face à une RÈGLE retirée : la perte journalière par défaut a fait tomber des
 * comptes que la firme n'a jamais fermés.
 *
 * Un compte sans aucun trade chargé n'est pas rendu : faute de trades, le
 * calcul ne voit rien de touché, ce qui ne prouve pas que rien ne l'a été.
 */
export function accountsToRevive(
  accounts: PayoutAccount[] | null | undefined,
  trades: (ContractTrade & { account_id?: string })[] | null | undefined,
  store: ContractStore | null | undefined,
  firmById: Map<string, { brand?: string | null; name?: string }> | null | undefined,
): Array<{ id: string; to: "eval" | "funded" }> {
  const withTrades = new Set((trades || []).map(tr => String(tr?.account_id ?? "")));
  const fallen = (accounts || []).filter(a => isFailedAccount(a) && withTrades.has(a.id));
  const progress = progressByAccount(fallen, trades, store, firmById);
  const out: Array<{ id: string; to: "eval" | "funded" }> = [];
  for (const acc of fallen) {
    const p = progress.get(acc.id);
    if (!p || p.breached) continue;
    out.push({ id: acc.id, to: contractOf(store, acc.id).failedFrom || "eval" });
  }
  return out;
}
