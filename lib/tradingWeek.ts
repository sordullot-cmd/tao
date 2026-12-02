/**
 * Semaine de trading — le bilan qui remplace la journée une fois le marché
 * fermé pour le week-end.
 *
 * Même principe que `lib/tradingDay` : rien n'est copié. Les grades, les
 * clôtures, les journaux et les recaps restent là où la journée les a écrits ;
 * la semaine ne fait que les RELIRE sur sept jours. Ne vit ici que ce qui
 * n'existait nulle part : les objectifs qu'on se fixe pour une semaine, le
 * bilan qu'on en écrit et sa clôture.
 *
 * Le magasin a sa propre clé `useCloudState` plutôt qu'un champ du magasin de
 * la journée : les deux pages l'écriraient sinon en même temps, et le bilan
 * d'une semaine n'a rien à faire dans l'objet qu'on réécrit à chaque coche.
 */

import { getLocalDateString } from "@/lib/dateUtils";
import { GRADES, type Grade, type TradeLike, executionIds } from "@/lib/tradingDay";
import { bucketStats, valencesOf, type Bucket } from "@/lib/tradeInsights";

export const TRADING_WEEK_KEY = "tao_trading_week";
export const TRADING_WEEK_CLOUD_KEY = "trading_week";

/* ── Heure de marché ────────────────────────────────────────────────────── */

/* Le fuseau du CME, pas celui de l'utilisateur : la fermeture du vendredi
   tombe à 17 h à New York, que l'on trade depuis Paris ou Montréal, et le
   passage à l'heure d'été ne se fait pas le même dimanche des deux côtés de
   l'Atlantique — un décalage fixe se serait trompé deux semaines par an. */
const MARKET_TZ = "America/New_York";
const WEEKLY_CLOSE_MIN = 17 * 60; // vendredi 17:00 ET
const WEEKLY_OPEN_MIN = 18 * 60;  // dimanche 18:00 ET

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Jour de la semaine (0 = dimanche) et minutes depuis minuit, à New York. */
export function marketClock(now: Date = new Date()): { weekday: number; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: MARKET_TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
    const weekday = WEEKDAY_INDEX[get("weekday")];
    const minutes = (Number(get("hour")) % 24) * 60 + Number(get("minute"));
    if (weekday != null && Number.isFinite(minutes)) return { weekday, minutes };
  } catch { /* fuseau inconnu du moteur : l'heure locale vaut mieux que rien */ }
  return { weekday: now.getDay(), minutes: now.getHours() * 60 + now.getMinutes() };
}

/**
 * Vrai entre la fermeture hebdomadaire (vendredi 17 h ET) et la réouverture
 * (dimanche 18 h ET) : le moment où il n'y a plus de journée à faire, et où
 * la page passe au bilan de la semaine.
 */
export function isWeekReviewTime(now: Date = new Date()): boolean {
  const { weekday, minutes } = marketClock(now);
  if (weekday === 6) return true;
  if (weekday === 5) return minutes >= WEEKLY_CLOSE_MIN;
  if (weekday === 0) return minutes < WEEKLY_OPEN_MIN;
  return false;
}

/* ── Calendrier ─────────────────────────────────────────────────────────── */

/* Midi et non minuit : un changement d'heure ne fait jamais basculer midi
   sur la veille. */
const at = (iso: string): Date => new Date(`${iso}T12:00:00`);

export function shiftDate(iso: string, days: number): string {
  const d = at(iso);
  d.setDate(d.getDate() + days);
  return getLocalDateString(d);
}

/**
 * Clé d'une semaine : la date de son lundi. Le dimanche appartient à la
 * semaine qui finit — c'est le jour où on en fait le bilan, pas le premier
 * jour de la suivante.
 */
export function weekKeyOf(iso: string): string {
  const offset = (at(iso).getDay() + 6) % 7;
  return shiftDate(iso, -offset);
}

export const shiftWeek = (key: string, n: number): string => shiftDate(key, n * 7);

/** Les sept dates de la semaine, du lundi au dimanche. */
export const weekDates = (key: string): string[] => Array.from({ length: 7 }, (_, i) => shiftDate(key, i));

/* ── Magasin ────────────────────────────────────────────────────────────── */

/* Trois états et pas une case : « pas tenu » est une réponse, et la confondre
   avec « pas encore relu » ferait passer un objectif manqué pour un oubli. */
export const OBJECTIVE_STATUSES = ["pending", "met", "missed"] as const;
export type ObjectiveStatus = typeof OBJECTIVE_STATUSES[number];

export interface WeekObjective {
  id: string;
  text: string;
  status: ObjectiveStatus;
}

export interface WeekEntry {
  /** Les objectifs fixés POUR cette semaine — écrits pendant le bilan de la précédente. */
  objectives: WeekObjective[];
  wentWell: string;
  improve: string;
  lesson: string;
  grade: Grade | null;
  /** ISO — l'heure de la clôture. */
  closedAt: string | null;
}

export interface TradingWeekStore {
  weeks: Record<string, WeekEntry>;
}

export const EMPTY_WEEK: WeekEntry = { objectives: [], wentWell: "", improve: "", lesson: "", grade: null, closedAt: null };

const uid = (): string => `wo_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function normalizeWeek(value: unknown): WeekEntry {
  const v = (value && typeof value === "object" ? value : {}) as Partial<WeekEntry>;
  const objectives = (Array.isArray(v.objectives) ? v.objectives : [])
    .filter((o): o is WeekObjective => !!o && typeof o.id === "string" && typeof o.text === "string" && !!o.text.trim())
    .map(o => ({ id: o.id, text: o.text, status: OBJECTIVE_STATUSES.includes(o.status) ? o.status : "pending" as const }));
  return {
    objectives,
    wentWell: String(v.wentWell ?? ""),
    improve: String(v.improve ?? ""),
    lesson: String(v.lesson ?? ""),
    grade: GRADES.includes(v.grade as Grade) ? (v.grade as Grade) : null,
    closedAt: typeof v.closedAt === "string" ? v.closedAt : null,
  };
}

export function normalizeWeekStore(value: unknown): TradingWeekStore {
  const v = (value && typeof value === "object" ? value : {}) as Partial<TradingWeekStore>;
  const weeks: Record<string, WeekEntry> = {};
  if (v.weeks && typeof v.weeks === "object") {
    for (const [key, entry] of Object.entries(v.weeks)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) weeks[key] = normalizeWeek(entry);
    }
  }
  return { weeks };
}

export const weekEntry = (store: TradingWeekStore, key: string): WeekEntry => store.weeks[key] ?? EMPTY_WEEK;

function patchWeek(store: TradingWeekStore, key: string, patch: Partial<WeekEntry>): TradingWeekStore {
  return { ...store, weeks: { ...store.weeks, [key]: { ...weekEntry(store, key), ...patch } } };
}

export function addObjective(store: TradingWeekStore, key: string, text: string): TradingWeekStore {
  const clean = text.trim();
  if (!clean) return store;
  const list = weekEntry(store, key).objectives;
  return patchWeek(store, key, { objectives: [...list, { id: uid(), text: clean, status: "pending" }] });
}

export function removeObjective(store: TradingWeekStore, key: string, id: string): TradingWeekStore {
  return patchWeek(store, key, { objectives: weekEntry(store, key).objectives.filter(o => o.id !== id) });
}

/** Re-cliquer sur l'état déjà pris le retire : on se trompe de bouton aussi. */
export function setObjectiveStatus(store: TradingWeekStore, key: string, id: string, status: ObjectiveStatus): TradingWeekStore {
  return patchWeek(store, key, {
    objectives: weekEntry(store, key).objectives.map(o => (
      o.id === id ? { ...o, status: o.status === status ? "pending" : status } : o
    )),
  });
}

export type ReviewField = "wentWell" | "improve" | "lesson";

export function setReviewField(store: TradingWeekStore, key: string, field: ReviewField, text: string): TradingWeekStore {
  return patchWeek(store, key, { [field]: text });
}

export function setWeekGrade(store: TradingWeekStore, key: string, grade: Grade | null): TradingWeekStore {
  return patchWeek(store, key, { grade });
}

export function closeWeek(store: TradingWeekStore, key: string, now: Date = new Date()): TradingWeekStore {
  return patchWeek(store, key, { closedAt: now.toISOString() });
}

export function reopenWeek(store: TradingWeekStore, key: string): TradingWeekStore {
  return patchWeek(store, key, { closedAt: null });
}

/* ── Chiffres ───────────────────────────────────────────────────────────── */

export interface StatTrade extends TradeLike {
  symbol?: string | null;
  direction?: string | null;
  exitTime?: string;
  exit_time?: string;
}

const pnlOf = (t: TradeLike): number => Number(t.pnl) || 0;

export interface WeekStats {
  count: number;
  wins: number;
  losses: number;
  net: number;
  winRate: number | null;
  profitFactor: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  /** Espérance par trade. */
  expectancy: number | null;
  best: number | null;
  worst: number | null;
  /** Plus forte baisse depuis un sommet de la courbe cumulée, en positif. */
  maxDrawdown: number;
  maxLosingStreak: number;
  curve: number[];
}

/** Lignes FUSIONNÉES, dans l'ordre de prise (cf. `mergeExecutions`). */
export function weekStats(trades: TradeLike[]): WeekStats {
  const pnls = trades.map(pnlOf);
  const wins = pnls.filter(p => p > 0);
  const losses = pnls.filter(p => p < 0);
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  let cum = 0, peak = 0, maxDrawdown = 0, run = 0, maxLosingStreak = 0;
  const curve: number[] = [];
  for (const p of pnls) {
    cum += p;
    curve.push(cum);
    peak = Math.max(peak, cum);
    maxDrawdown = Math.max(maxDrawdown, peak - cum);
    if (p < 0) { run += 1; maxLosingStreak = Math.max(maxLosingStreak, run); } else run = 0;
  }
  const grossLoss = -sum(losses);
  return {
    count: trades.length,
    wins: wins.length,
    losses: losses.length,
    net: cum,
    winRate: trades.length ? (wins.length / trades.length) * 100 : null,
    // Sans perte, pas de ratio : « ∞ » affiché un lundi soir ne dit rien de plus que « aucune perte ».
    profitFactor: grossLoss > 0 ? sum(wins) / grossLoss : null,
    avgWin: wins.length ? sum(wins) / wins.length : null,
    avgLoss: losses.length ? sum(losses) / losses.length : null,
    expectancy: trades.length ? cum / trades.length : null,
    best: pnls.length ? Math.max(...pnls) : null,
    worst: pnls.length ? Math.min(...pnls) : null,
    maxDrawdown,
    maxLosingStreak,
    curve,
  };
}

/** Minutes depuis minuit d'une heure « HH:MM(:SS) » ou d'une date ISO. */
function minutesOf(v: unknown): number | null {
  const s = String(v ?? "");
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (m && !s.includes("T")) return (+m[1]) * 60 + (+m[2]);
  const d = new Date(s);
  return s && !isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null;
}

export const entryHour = (t: StatTrade): number | null => {
  const m = minutesOf(t.entryTime || t.entry_time);
  return m == null ? null : Math.floor(m / 60);
};

export const directionKey = (t: StatTrade): "long" | "short" | null => {
  const d = String(t.direction || "").toLowerCase();
  if (d === "long" || d === "buy") return "long";
  if (d === "short" || d === "sell") return "short";
  return null;
};

const asInsight = (t: StatTrade) => ({ ...t, pnl: pnlOf(t) });

export const bySymbol = (trades: StatTrade[]): Bucket[] =>
  bucketStats(trades.map(asInsight), t => (t.symbol ? [String(t.symbol).toUpperCase()] : []))
    .sort((a, b) => b.pnl - a.pnl);

export const byHour = (trades: StatTrade[]): Bucket[] =>
  bucketStats(trades.map(asInsight), t => { const h = entryHour(t); return h == null ? [] : [String(h).padStart(2, "0")]; })
    .sort((a, b) => a.id.localeCompare(b.id));

export const byDirection = (trades: StatTrade[]): Bucket[] =>
  bucketStats(trades.map(asInsight), t => { const d = directionKey(t); return d ? [d] : []; }, ["long", "short"]);

/* ── Lecture ────────────────────────────────────────────────────────────── */

export interface WeekDay {
  date: string;
  trades: StatTrade[];
  net: number;
  grade: Grade | null;
  signedOff: boolean;
}

/* Une note se compare à une autre : A vaut 4, F vaut 0. */
export const gradeScore = (g: Grade | null): number | null => (g ? GRADES.indexOf(g) : null);
export const gradeOfScore = (s: number | null): Grade | null =>
  s == null ? null : GRADES[Math.max(0, Math.min(GRADES.length - 1, Math.round(s)))];

export function averageGrade(grades: (Grade | null)[]): Grade | null {
  const scores = grades.map(gradeScore).filter((s): s is number => s != null);
  return scores.length ? gradeOfScore(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}

export type InsightTone = "good" | "bad" | "info";

export interface WeekInsight {
  /** Clé i18n sous `week.insight.` ; `vars` remplit ses `{x}`. */
  id: string;
  tone: InsightTone;
  vars: Record<string, string | number>;
}

export interface InsightInput {
  /** Lignes fusionnées de la semaine, dans l'ordre de prise. */
  trades: StatTrade[];
  days: WeekDay[];
  previous: WeekStats | null;
  emotions?: Record<string, string[]>;
}

/** Il faut au moins deux trades dans un groupe pour qu'il dise quelque chose. */
const MIN_SAMPLE = 2;

/**
 * Les constats chiffrés de la semaine, du plus parlant au plus anecdotique.
 *
 * Chacun n'est rendu que s'il tient sur assez de trades : « ton meilleur
 * créneau est 15 h » sur un seul trade serait du bruit déguisé en leçon.
 * Les montants sont rendus bruts, la page les formate.
 */
export function weekInsights({ trades, days, previous, emotions = {} }: InsightInput): WeekInsight[] {
  const out: WeekInsight[] = [];
  if (!trades.length) return out;
  const stats = weekStats(trades);

  // Comparaison à la semaine d'avant — le premier repère qu'on cherche.
  if (previous && previous.count > 0) {
    const delta = stats.net - previous.net;
    out.push({ id: delta >= 0 ? "betterThanLast" : "worseThanLast", tone: delta >= 0 ? "good" : "bad", vars: { delta: Math.abs(delta) } });
  }

  // Créneaux horaires.
  const hours = byHour(trades).filter(b => b.count >= MIN_SAMPLE);
  if (hours.length >= 2) {
    const best = hours.reduce((a, b) => (b.pnl > a.pnl ? b : a));
    const worst = hours.reduce((a, b) => (b.pnl < a.pnl ? b : a));
    if (best.pnl > 0) out.push({ id: "bestHour", tone: "good", vars: { hour: `${best.id}h`, pnl: best.pnl, n: best.count } });
    if (worst.pnl < 0 && worst.id !== best.id) out.push({ id: "worstHour", tone: "bad", vars: { hour: `${worst.id}h`, pnl: worst.pnl, n: worst.count } });
  }

  // Instruments.
  const symbols = bySymbol(trades);
  if (symbols.length >= 2) {
    const worst = symbols[symbols.length - 1];
    if (worst.pnl < 0 && worst.count >= MIN_SAMPLE) out.push({ id: "worstSymbol", tone: "bad", vars: { symbol: worst.id, pnl: worst.pnl, n: worst.count } });
  }

  // Sens.
  const dirs = byDirection(trades);
  if (dirs.length === 2 && dirs.every(d => d.count >= MIN_SAMPLE) && Math.sign(dirs[0].pnl) !== Math.sign(dirs[1].pnl)) {
    const [good, bad] = dirs[0].pnl > dirs[1].pnl ? dirs : [dirs[1], dirs[0]];
    out.push({ id: "direction", tone: "info", vars: { good: good.id, goodPnl: good.pnl, bad: bad.id, badPnl: bad.pnl } });
  }

  // Le trade d'après une perte, le même jour : c'est là que se loge la vengeance.
  const afterLoss: StatTrade[] = [];
  for (const d of days) {
    for (let i = 1; i < d.trades.length; i++) if (pnlOf(d.trades[i - 1]) < 0) afterLoss.push(d.trades[i]);
  }
  if (afterLoss.length >= MIN_SAMPLE) {
    const s = weekStats(afterLoss);
    if (s.net < 0) out.push({ id: "afterLoss", tone: "bad", vars: { pnl: s.net, n: s.count, wr: Math.round(s.winRate ?? 0) } });
  }

  // Surtrading : les journées les plus chargées contre les autres.
  const active = days.filter(d => d.trades.length > 0);
  if (active.length >= 3) {
    const counts = active.map(d => d.trades.length).sort((a, b) => a - b);
    const median = counts[Math.floor(counts.length / 2)];
    const heavy = active.filter(d => d.trades.length > median);
    const heavyNet = heavy.reduce((s, d) => s + d.net, 0);
    if (heavy.length && heavyNet < 0) out.push({ id: "overtrading", tone: "bad", vars: { n: median, pnl: heavyNet, days: heavy.length } });
  }

  // Émotions : négatives contre positives.
  const tagged = trades.map(tr => ({ tr, v: valencesOf(executionIds(tr).flatMap(id => emotions[id] || [])) }));
  const neg = tagged.filter(x => x.v.includes("negative")).map(x => x.tr);
  if (neg.length >= 1) {
    const s = weekStats(neg);
    if (s.net < 0) out.push({ id: "emotions", tone: "bad", vars: { pnl: s.net, n: s.count } });
  }

  // Ce que la note du jour dit de son P&L.
  const graded = days.filter(d => d.grade && d.trades.length);
  const high = graded.filter(d => (gradeScore(d.grade) ?? 0) >= 3);
  const low = graded.filter(d => (gradeScore(d.grade) ?? 0) <= 2);
  if (high.length && low.length) {
    const avg = (xs: WeekDay[]) => xs.reduce((s, d) => s + d.net, 0) / xs.length;
    out.push({ id: "grades", tone: "info", vars: { high: avg(high), low: avg(low) } });
  }

  if (stats.maxLosingStreak >= 3) out.push({ id: "losingStreak", tone: "bad", vars: { n: stats.maxLosingStreak } });

  return out;
}
