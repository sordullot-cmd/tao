/**
 * Vie perso du compte démo : habitudes, Focus, Quête de soi (cartes de l'année,
 * objectifs chiffrés) — cf. lib/devDemo.ts pour le mécanisme.
 *
 * Le personnage : quelqu'un qui trade l'ouverture US, court, va à la salle, et
 * se bat surtout contre sa propre dispersion. Les historiques couvrent huit
 * semaines pour que les séries, les courbes et les comparaisons aient de quoi
 * se tracer ; ils sont tirés d'un aléa DÉTERMINISTE (graine = habitude + jour),
 * pour qu'un rechargement après effacement de la démo redonne le même visage.
 *
 * Toutes les dates partent d'aujourd'hui : un jeu figé à une date vieillirait
 * en une semaine, et toutes les séries seraient « perdues » le mois suivant.
 *
 * Imports limités à des modules neutres. `FOCUS_STORAGE_KEY` n'est PAS importé :
 * il vit dans `useFocusStore`, qui importe `useCloudState`, qui importe
 * `devDemo`, qui importe ce fichier — un cycle qui ferait lire la clé avant
 * qu'elle soit définie.
 */

import {
  STORAGE_HABITS, STORAGE_HABITS_HISTORY, GOALS_STORAGE_KEY, HABIT_AUTO_TYPE,
} from "@/lib/habitGoals";
import { RPG_STORAGE_KEY, TASK_RPG_STORAGE_KEY, TASK_TIMES_STORAGE_KEY } from "@/lib/lifeRpgCategories";
import { emptyStore, type SessionLog, type FocusAttempt, type FocusMode } from "@/lib/focus/model";
import { PALETTE } from "@/lib/ui/palette";

/* Recopiée faute de pouvoir l'importer : elle est au bout du cycle décrit
   plus haut. */
const FOCUS_STORAGE_KEY = "tao_focus_block";

/* ── Calendrier ───────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const NOW = new Date();
const TODAY = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate());
const YEAR = NOW.getFullYear();
/** Jour à `offset` jours d'aujourd'hui (négatif = passé), à minuit local. */
const dayAt = (offset: number) => new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() + offset);
const at = (offset: number, h: number, m = 0) => {
  const d = dayAt(offset);
  d.setHours(h, m, 0, 0);
  return d;
};
const HISTORY_DAYS = 56;

/** Aléa reproductible dans [0, 1) — même graine, même tirage. */
function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15; h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/* ── Cartes de l'année (Quête de soi) ─────────────────────────────────────── */

/* L'id d'une carte porte son horodatage de naissance (cf. `categoryTimeProgress`) :
   des cartes posées début janvier se jugent sur l'année entière. */
const CAT_TRADING = `cat_${new Date(YEAR, 0, 4, 10).getTime()}`;
const CAT_FORME = `cat_${new Date(YEAR, 0, 4, 10, 5).getTime()}`;
const CAT_SAVOIR = `cat_${new Date(YEAR, 0, 6, 21).getTime()}`;

const step = (id: string, label: string, due: string, doneOffset: number | null) => ({
  id, label, due,
  done: doneOffset !== null,
  doneAt: doneOffset !== null ? at(doneOffset, 19).toISOString() : null,
  pos: null,
});

const rpgState = {
  categories: [
    {
      id: CAT_TRADING, label: "Trading", color: PALETTE.green, icon: "trending",
      outcome: "Passer funded et encaisser trois payouts d'affilée",
      deadline: `${YEAR}-12-31`, year: YEAR,
      roleModel: "Mark Douglas",
      roleModelWhy: "Penser en probabilités : un trade n'est qu'un trade parmi mille.",
      stepsEnabled: true, stepsOpen: true,
      steps: [
        step("step_demo_t1", "Valider l'évaluation 50K", `${YEAR}-03-31`, -240),
        step("step_demo_t2", "Premier payout", `${YEAR}-06-30`, -160),
        step("step_demo_t3", "Deuxième payout", `${YEAR}-09-30`, -55),
        step("step_demo_t4", "Troisième payout", `${YEAR}-12-31`, null),
      ],
    },
    {
      id: CAT_FORME, label: "Forme physique", color: PALETTE.orange, icon: "dumbbell",
      outcome: "Semi-marathon sous 1 h 45 et 6 kg de muscle en plus",
      deadline: `${YEAR}-12-31`, year: YEAR,
      roleModel: "Eliud Kipchoge",
      roleModelWhy: "Seuls les disciplinés sont libres.",
      stepsEnabled: true,
      steps: [
        step("step_demo_f1", "10 km sous 50 min", `${YEAR}-04-15`, -215),
        step("step_demo_f2", "Semi de Paris bouclé", `${YEAR}-03-08`, -270),
        step("step_demo_f3", "Squat à 100 kg", `${YEAR}-10-31`, -38),
        step("step_demo_f4", "Semi sous 1 h 45", iso(dayAt(19)), null),
      ],
    },
    {
      id: CAT_SAVOIR, label: "Savoir", color: PALETTE.blue, icon: "graduation",
      outcome: "Lire 15 livres et prendre la parole sans notes",
      deadline: `${YEAR}-12-31`, year: YEAR,
      roleModel: "", roleModelWhy: "",
      stepsEnabled: true,
      steps: [
        step("step_demo_s1", "Finir « Trading in the Zone » une 2ᵉ fois", `${YEAR}-02-28`, -290),
        step("step_demo_s2", "Exposé de 10 min sans notes", `${YEAR}-09-30`, -70),
        step("step_demo_s3", "15ᵉ livre refermé", `${YEAR}-12-31`, null),
      ],
    },
  ],
  rewards: [
    { id: 1, label: "Épisode de série", cost: 30 },
    { id: 2, label: "Sortie restaurant", cost: 150 },
    { id: 3, label: "Nouvelles chaussures de running", cost: 600 },
  ],
  redemptions: [
    { ts: at(-12, 21).toISOString(), label: "Épisode de série", cost: 30 },
    { ts: at(-26, 20).toISOString(), label: "Sortie restaurant", cost: 150 },
  ],
  questsMigrated: true,
  yearGoalsMigrated: true,
};

/* ── Habitudes ────────────────────────────────────────────────────────────── */

interface DemoHabit {
  id: number;
  name: string;
  description: string;
  icon: string;
  attributes: string[];
  difficulty: "easy" | "normal" | "hard";
  time?: string;
  location?: string;
}

const habits: DemoHabit[] = [
  { id: 101, name: "Réveil 6 h 30", description: "Debout sans snooze, téléphone hors de la chambre", icon: "alarm", attributes: [], difficulty: "normal", time: "06:30" },
  { id: 102, name: "Revue pré-marché", description: "Niveaux clés, calendrier éco, biais du jour sur NQ", icon: "trend", attributes: [CAT_TRADING], difficulty: "normal", time: "14:45" },
  { id: 103, name: "Journal de trading", description: "Chaque trade noté, captures comprises — même les jours sans trade", icon: "notebookpen", attributes: [CAT_TRADING], difficulty: "normal", time: "18:00" },
  { id: 104, name: "Salle de sport", description: "Séance de musculation (45-60 min)", icon: "dumbbell", attributes: [CAT_FORME], difficulty: "hard", time: "18:30", location: "Basic-Fit République" },
  { id: 105, name: "Course à pied", description: "Footing ou fractionné, au moins 6 km", icon: "footprints", attributes: [CAT_FORME], difficulty: "hard", time: "07:00", location: "Canal Saint-Martin" },
  { id: 106, name: "Lecture", description: "Lire 20 minutes", icon: "book", attributes: [CAT_SAVOIR], difficulty: "easy", time: "22:30" },
  { id: 107, name: "Méditation", description: "Méditation 10 minutes", icon: "brain", attributes: [], difficulty: "easy", time: "07:15" },
  { id: 108, name: "Pas d'écran après 23 h", description: "Téléphone en charge dans l'entrée", icon: "moon", attributes: [], difficulty: "normal" },
  { id: 109, name: "Boire 2 L d'eau", description: "Boire 2L d'eau dans la journée", icon: "droplets", attributes: [], difficulty: "easy" },
];

/**
 * Probabilité qu'une habitude soit tenue tel jour (0 = jour non prévu).
 * `dow` : 0 = dimanche … 6 = samedi, comme `getDay()`.
 */
function habitOdds(id: number, dow: number, offset: number): number {
  const weekend = dow === 0 || dow === 6;
  switch (id) {
    case 101: return weekend ? 0.45 : 0.92;
    // Le marché est fermé le week-end : la revue se fait quand même, en hebdo.
    case 102: return weekend ? 0.3 : 0.96;
    // Série récente tenue sans faute : c'est elle que la page doit montrer.
    case 103: return offset > -16 ? 1 : 0.82;
    case 104: return [1, 3, 5].includes(dow) ? 0.9 : dow === 6 ? 0.4 : 0;
    case 105: return [2, 4, 0].includes(dow) ? 0.85 : 0;
    case 106: return offset > -10 ? 1 : 0.75;
    // Habitude neuve : rien avant quatre semaines.
    case 107: return offset < -28 ? 0 : 0.78;
    case 108: return weekend ? 0.35 : 0.65;
    case 109: return 0.86;
    default: return 0;
  }
}

/* Ce qui est déjà coché AUJOURD'HUI : les gestes du matin seulement — la
   journée de la démo est en cours, pas finie. */
const DONE_TODAY = new Set([101, 107, 109]);

const habitHistory: Record<string, Record<string, true>> = {};
for (const h of habits) {
  const days: Record<string, true> = {};
  for (let off = -HISTORY_DAYS; off < 0; off++) {
    const d = dayAt(off);
    if (rand(`${h.id}|${iso(d)}`) < habitOdds(h.id, d.getDay(), off)) days[iso(d)] = true;
  }
  if (DONE_TODAY.has(h.id)) days[iso(TODAY)] = true;
  habitHistory[h.id] = days;
}

/* ── Objectifs chiffrés ───────────────────────────────────────────────────── */

const goalBase = {
  horizon: "year", level: "normal", unit: "count", customUnit: "",
  accountTypeFilter: "live", accountIdFilter: "all",
  habitIds: [] as string[], habitDays: [] as number[],
  rpgCategory: null as string | null, rpgXp: 0, rpgStep: null as string | null,
  manual: 0, deadline: "", subtasks: [] as unknown[],
};
const created = (offset: number) => {
  const d = at(offset, 9);
  return { id: d.getTime(), createdAt: d.toISOString() };
};

const goals = [
  {
    ...goalBase, ...created(-120),
    label: "P&L du mois", horizon: "month", level: "high", category: "trading",
    autoType: "pnl_month", target: 2500, rpgCategory: CAT_TRADING, rpgXp: 300,
    rpgStep: "step_demo_t4",
  },
  {
    // -119 et non -120 : l'id est l'horodatage de création, deux objectifs
    // créés le même jour se marcheraient dessus (clé React en double).
    ...goalBase, ...created(-119),
    label: "Win rate au-dessus de 55 %", horizon: "month", category: "trading",
    autoType: "winrate", target: 55, rpgCategory: CAT_TRADING, rpgXp: 150,
  },
  {
    ...goalBase, ...created(-90),
    label: "Journal tenu chaque jour", category: "trading",
    autoType: HABIT_AUTO_TYPE, habitIds: ["103"], deadline: `${YEAR}-12-31`,
    // Cible = jours entre la création et l'échéance (cf. habitGoalTargetDays).
    target: 90 + Math.round((new Date(YEAR, 11, 31).getTime() - TODAY.getTime()) / 86400000) + 1,
    rpgCategory: CAT_TRADING, rpgXp: 200,
  },
  {
    ...goalBase, ...created(-300),
    label: "Courir 800 km", level: "high", category: "sport",
    autoType: "manual", unit: "km", target: 800, manual: 694, deadline: `${YEAR}-12-31`,
    rpgCategory: CAT_FORME, rpgXp: 400,
    subtasks: [
      { ...goalBase, ...created(-60), id: created(-60).id + 1, label: "100 km en novembre", category: "sport",
        autoType: "manual", unit: "km", target: 100, manual: 100, horizon: "month", deadline: iso(dayAt(-2)) },
      { ...goalBase, ...created(-2), id: created(-2).id + 2, label: "100 km en décembre", category: "sport",
        autoType: "manual", unit: "km", target: 100, manual: 9, horizon: "month", deadline: `${YEAR}-12-31` },
    ],
  },
  {
    ...goalBase, ...created(-75),
    label: "Séances de salle", category: "sport",
    autoType: HABIT_AUTO_TYPE, habitIds: ["104"], habitDays: [1, 3, 5], deadline: `${YEAR}-12-31`,
    target: 50, rpgCategory: CAT_FORME, rpgXp: 250,
  },
  {
    ...goalBase, ...created(-330),
    label: "Lire 15 livres", category: "reading",
    autoType: "manual", unit: "custom", customUnit: "livres", target: 15, manual: 12,
    deadline: `${YEAR}-12-31`, rpgCategory: CAT_SAVOIR, rpgXp: 300, rpgStep: "step_demo_s3",
  },
  {
    ...goalBase, ...created(-45),
    label: "Prises de parole enregistrées", level: "low", category: "communication",
    autoType: "manual", unit: "times", target: 20, manual: 13, deadline: `${YEAR}-12-31`,
    rpgCategory: CAT_SAVOIR, rpgXp: 150,
  },
  {
    ...goalBase, ...created(-200),
    label: "Épargne de précaution", level: "normal", category: "finance",
    autoType: "manual", unit: "money", target: 10000, manual: 7400, deadline: `${YEAR}-12-31`,
  },
  {
    ...goalBase, ...created(-20),
    label: "Dormir 7 h en moyenne", level: "low", category: "health",
    autoType: "manual", unit: "hours", target: 7, manual: 6.6, horizon: "month",
    deadline: iso(new Date(YEAR, TODAY.getMonth() + 1, 0)),
  },
];

/* ── Tâches d'agenda rattachées aux cartes ────────────────────────────────────
   Ids fictifs, absents de Google : cocher l'une d'elles écrit l'état local et
   la synchro démo échoue en silence, comme une panne réseau. Les terminées des
   jours passés ne s'affichent plus mais versent toujours leur XP. */
const taskRpg: Record<string, unknown> = {};
const taskTimes: Record<string, unknown> = {};
const addTask = (id: string, title: string, cat: string, offset: number, done: boolean, startTime?: string) => {
  taskRpg[id] = {
    categories: [cat], title,
    completedAt: done ? at(offset, 18).toISOString() : null,
    createdAt: at(offset - 1, 20).toISOString(),
  };
  taskTimes[id] = { day: iso(dayAt(offset)), ...(startTime ? { startTime } : {}) };
};
addTask("demo-rpg-task-1", "Relire les trades perdants de novembre", CAT_TRADING, 0, false, "19:00");
addTask("demo-rpg-task-2", "Fractionné 6 × 1000 m", CAT_FORME, 0, false, "07:00");
addTask("demo-rpg-task-3", "Finir le chapitre 8 de « Atomic Habits »", CAT_SAVOIR, 1, false);
addTask("demo-rpg-task-4", "Mettre à jour le plan de trading", CAT_TRADING, -3, true);
addTask("demo-rpg-task-5", "Sortie longue 16 km", CAT_FORME, -4, true);
addTask("demo-rpg-task-6", "Enregistrer un pitch de 3 min", CAT_SAVOIR, -6, true);

/* ── Focus ────────────────────────────────────────────────────────────────── */

const MIN = 60_000;

/** Une session close, aux champs de `SessionLog`. */
function session(
  offset: number, h: number, m: number, name: string, plannedMin: number, mode: FocusMode,
  blocklistIds: string[], opts: { focusedMin?: number; breaks?: number; attempts?: string[]; endedBy?: SessionLog["endedBy"] } = {},
): SessionLog | null {
  const start = at(offset, h, m);
  const focusedMin = opts.focusedMin ?? plannedMin;
  const breakMin = (opts.breaks || 0) * 5;
  const end = new Date(start.getTime() + (focusedMin + breakMin) * MIN);
  // Une session d'aujourd'hui pas encore finie à l'heure qu'il est n'existe pas.
  if (end.getTime() > NOW.getTime()) return null;
  const attempts: FocusAttempt[] = (opts.attempts || []).map((target, i) => ({
    target, kind: "site",
    at: new Date(start.getTime() + ((i + 1) * focusedMin * MIN) / ((opts.attempts?.length || 0) + 1)).toISOString(),
  }));
  const completed = focusedMin >= plannedMin;
  return {
    id: `demo-log-${offset}-${h}${pad(m)}`,
    name, startedAt: start.toISOString(), endedAt: end.toISOString(),
    plannedMs: plannedMin * MIN, focusedMs: focusedMin * MIN, mode, blocklistIds,
    breaks: opts.breaks || 0, attempts, completed,
    endedBy: opts.endedBy ?? (completed ? "completed" : "abandoned"),
  };
}

const DEEP = ["bl-social", "bl-video", "bl-msg", "bl-noise"];
const TRADE = ["bl-social", "bl-video", "bl-msg"];
const POMO = ["bl-social", "bl-video"];
const DISTRACTIONS = ["instagram", "x", "youtube", "reddit", "whatsapp", "lemonde"];

const focusLog: SessionLog[] = [];
for (let off = -42; off <= 0; off++) {
  const d = dayAt(off);
  const dow = d.getDay();
  const weekend = dow === 0 || dow === 6;
  const r = (k: string) => rand(`focus|${k}|${iso(d)}`);
  // Les dix derniers jours tiennent l'objectif quotidien : la série en cours.
  const strong = off > -10;
  const push = (s: SessionLog | null) => { if (s) focusLog.push(s); };

  if (weekend) {
    if (r("we") < (strong ? 1 : 0.5)) {
      push(session(off, 10, 0, "Revue de la semaine", 90, "deep", DEEP, { breaks: 1 }));
      push(session(off, 15, 30, "Pomodoro", 25, "normal", POMO));
      if (strong) push(session(off, 16, 0, "Pomodoro", 25, "normal", POMO));
    }
    continue;
  }

  // Matinée profonde : parfois écourtée, parfois avec une tentative bloquée.
  const morningCut = !strong && r("cut") < 0.18;
  const tries = r("try") < 0.35 ? [DISTRACTIONS[Math.floor(r("which") * DISTRACTIONS.length)]] : [];
  push(session(off, 9, 0, "Deep work", 90, "deep", DEEP, {
    focusedMin: morningCut ? 35 + Math.round(r("len") * 30) : 90,
    breaks: r("brk") < 0.4 ? 1 : 0,
    attempts: tries,
  }));
  if (r("pomo") < 0.7) push(session(off, 11, 15, "Pomodoro", 25, "normal", POMO, { attempts: r("pt") < 0.2 ? ["instagram"] : [] }));
  // La séance US : verrouillée les jours où l'on se sait fragile.
  const locked = r("lock") < 0.25;
  push(session(off, 15, 25, "Séance de marché", 60, locked ? "locked" : "deep", TRADE, {
    attempts: !locked && r("tt") < 0.3 ? ["x"] : [],
  }));
}
// Une sortie de secours, une seule, il y a deux semaines : le bilan doit la montrer.
const emergency = session(-15, 20, 30, "Coupure du soir", 120, "locked",
  ["bl-social", "bl-video", "bl-msg", "bl-noise", "bl-market"], { focusedMin: 48, attempts: ["youtube", "instagram"], endedBy: "emergency" });
if (emergency) focusLog.push(emergency);
focusLog.sort((a, b) => a.startedAt.localeCompare(b.startedAt));

const focusBase = emptyStore();
const focusStore = {
  ...focusBase,
  /* Les programmes partent de VRAIS presets du magasin de départ. Le soir
     verrouillé reste éteint : allumé, il couperait l'app à 23 h à qui ouvre la
     démo tard, sans l'avoir demandé. */
  schedules: [
    { id: "s-demo-morning", name: "Matinée profonde", presetId: "p-deep", days: [0, 1, 2, 3, 4], startMin: 9 * 60, durationMin: 90, enabled: true, blocklistIds: [], mode: "deep", lastFired: iso(TODAY) },
    { id: "s-demo-us", name: "Ouverture US", presetId: "p-trade", days: [0, 1, 2, 3, 4], startMin: 15 * 60 + 25, durationMin: 60, enabled: true, blocklistIds: [], mode: "deep", lastFired: null },
    { id: "s-demo-night", name: "Coupure du soir", presetId: "p-night", days: [0, 1, 2, 3, 4, 5, 6], startMin: 23 * 60, durationMin: 120, enabled: false, blocklistIds: [], mode: "locked", lastFired: null },
  ],
  running: null,
  log: focusLog,
  settings: { ...focusBase.settings, dailyGoalMin: 120 },
};

export const lifeSeeds: Record<string, unknown> = {
  [STORAGE_HABITS]: habits,
  [STORAGE_HABITS_HISTORY]: habitHistory,
  [GOALS_STORAGE_KEY]: goals,
  [RPG_STORAGE_KEY]: rpgState,
  [TASK_RPG_STORAGE_KEY]: taskRpg,
  [TASK_TIMES_STORAGE_KEY]: taskTimes,
  [FOCUS_STORAGE_KEY]: focusStore,
};
