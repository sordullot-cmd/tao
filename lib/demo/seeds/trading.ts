/**
 * Section Trading du compte démo : stratégies, recap des trades, Daily flow,
 * discipline, contrats de prop firm — cf. lib/devDemo.ts pour le mécanisme.
 *
 * Le personnage : un trader de futures (NQ/ES et leurs micros) qui travaille
 * l'ouverture US depuis Paris, sur une éval Apex 50K et un financé Topstep
 * 100K. Sa journée d'aujourd'hui est volontairement imparfaite : un bon début
 * selon le plan, une hésitation, puis un trade à 20 h 04, hors fenêtre, ni
 * relu ni noté. Une démo où tout est vert ne montre ni les badges, ni les
 * objectifs franchis, ni l'étape qui reste à faire.
 *
 * ── Les trades ne sont PAS importés ─────────────────────────────────────
 * `demoTrades()` vit dans `lib/devDemo`, qui importe ce fichier : l'appeler ici
 * lirait `DEMO_ACCOUNTS` en zone morte temporelle. On s'appuie donc sur ce que
 * le générateur garantit sans tirage : les six trades du jour sont numérotés 1
 * à 6, dans l'ordre de leurs heures d'entrée fixes, et l'historique suit (7, 8…
 * jusqu'à ~120 selon le jour). Leur symbole, leur sens et leur P&L changent
 * d'un jour à l'autre — d'où des notes qui racontent le PROCESSUS, jamais le
 * résultat : « stop touché » sur un trade gagnant ferait chercher un bug.
 * Une donnée accrochée à un id d'historique qui n'existe pas ce jour-là est
 * simplement ignorée.
 *
 * ── Clés recopiées en clair ─────────────────────────────────────────────
 * Même règle que `finance.ts` : un module qui importe `devDemo` (directement
 * ou via `propFirms`) ne peut pas fournir sa constante ici sans risquer le
 * même cycle. Seuls `tradingDay` et `tradeAnalysis`, qui n'en importent rien,
 * donnent la leur.
 *
 * ── Deux familles de clés ───────────────────────────────────────────────
 * Les magasins de `useCloudState` (Daily flow, checklist, notes sur lettre,
 * analyse, contrats, routine) sont lus sous `demo:<clé>` sans rien d'autre.
 * Les caches « bruts » (stratégies, liens trade → stratégie, notes, tags,
 * discipline, conformité) le sont par leurs hooks, adaptés pour la démo.
 * Plusieurs PAGES lisent encore ces caches directement dans localStorage
 * (Tableau de bord, Stratégies, Journal) : elles ne les verront qu'une fois
 * localStorage aiguillé vers `demo:` pendant la démo.
 */

import { TRADING_DAY_KEY } from "@/lib/tradingDay";
import { TRADE_ANALYSIS_KEY } from "@/lib/tradeAnalysis";
import type { GoalSet } from "@/lib/sessionGoals";
import { PALETTE } from "@/lib/ui/palette";

/* Recopiées faute de pouvoir les importer (cf. plus haut). */
const CONTRACTS_KEY = "tao_account_contracts";        // lib/accountContracts
const ROUTINE_RULES_KEY = "tao_routine_rules";         // lib/routineChecklist
const ROUTINE_CHECKS_PREFIX = "tao_routine_checklist_"; // lib/routineChecklist
const COMPLIANCE_RULES_KEY = "tao_compliance_rules";   // lib/hooks/useComplianceData
const COMPLIANCE_SEEDED_KEY = "tao_compliance_seeded_v1";
export const DEMO_CUSTOM_RULES_KEY = "tao_custom_discipline_rules"; // lib/hooks/useCustomDisciplineRules

/* ── Calendrier ───────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const NOW = new Date();
const TODAY = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate());
const dayAt = (offset: number) => new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() + offset);
const at = (offset: number, h: number, m = 0) => {
  const d = dayAt(offset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const TODAY_ISO = iso(TODAY);

/** Les `count` derniers jours ouvrés AVANT aujourd'hui, du plus récent au plus ancien. */
function pastWeekdays(count: number): { offset: number; date: string }[] {
  const out: { offset: number; date: string }[] = [];
  for (let off = -1; out.length < count; off--) {
    const d = dayAt(off);
    if (d.getDay() !== 0 && d.getDay() !== 6) out.push({ offset: off, date: iso(d) });
  }
  return out;
}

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

/* ── Trades et comptes (ids de lib/devDemo) ───────────────────────────────── */

const tradeId = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const ACC_APEX = "00000000-0000-4000-8000-0000000000a1";
const ACC_TOPSTEP = "00000000-0000-4000-8000-0000000000a2";
/** 15:32, 15:47, 16:05, 16:38, 17:12, 20:04 — cf. `todaySlots` de demoTrades. */
const T1 = tradeId(1), T2 = tradeId(2), T3 = tradeId(3), T4 = tradeId(4), T5 = tradeId(5);
/** Ids d'historique visés : au-delà, le jour n'en a souvent pas autant. */
const HISTORY = Array.from({ length: 104 }, (_, i) => i + 7);

/* ── Stratégies ───────────────────────────────────────────────────────────── */

/* Un préfixe propre aux stratégies démo : `useStrategies` s'en sert pour les
   écarter du cache d'un vrai compte, si jamais une page les y recopiait. */
export const DEMO_STRATEGY_PREFIX = "00000000-0000-4000-a000-";
const S_NY = `${DEMO_STRATEGY_PREFIX}000000000001`;
const S_CONT = `${DEMO_STRATEGY_PREFIX}000000000002`;
const S_REV = `${DEMO_STRATEGY_PREFIX}000000000003`;

const rule = (id: string, text: string) => ({ id, text });
const created = (daysAgo: number) => at(-daysAgo, 21, 30);

const strategies = [
  {
    id: S_NY, user_id: "00000000-0000-4000-8000-000000000000",
    name: "NY Open — Sweep + IFVG",
    description: "Le setup principal. Prise de liquidité Asie/Londres dans les quinze premières minutes, puis entrée sur l'IFVG M1 dans le sens du displacement.",
    color: PALETTE.green,
    groups: [
      { id: "g_ny_ctx", name: "Contexte", rules: [
        rule("r_ny_bias", "Biais H1 défini avant 15 h"),
        rule("r_ny_sweep", "Sweep d'un high/low Asie ou Londres"),
      ] },
      { id: "g_ny_entry", name: "Entrée", rules: [
        rule("r_ny_disp", "Displacement franc après le sweep"),
        rule("r_ny_ifvg", "Entrée sur l'IFVG M1, pas avant la clôture"),
        rule("r_ny_stop", "Stop derrière le swing qui a pris la liquidité"),
      ] },
      { id: "g_ny_mgmt", name: "Gestion", rules: [
        rule("r_ny_tp1", "TP1 à 1R, stop au BE ensuite"),
        rule("r_ny_runner", "Runner vers la liquidité opposée"),
      ] },
    ],
    created_at: created(58), updated_at: created(12),
  },
  {
    id: S_CONT, user_id: "00000000-0000-4000-8000-000000000000",
    name: "Continuation FVG M5",
    description: "Après la première impulsion, retour dans une FVG M5 non comblée. Taille réduite : le setup marche moins bien passé 16 h 30.",
    color: PALETTE.blue,
    groups: [
      { id: "g_ct_ctx", name: "Contexte", rules: [
        rule("r_ct_trend", "Structure M15 claire dans le sens du trade"),
        rule("r_ct_fvg", "FVG M5 non comblée"),
      ] },
      { id: "g_ct_entry", name: "Entrée", rules: [
        rule("r_ct_limit", "Ordre limite au milieu de la FVG"),
        rule("r_ct_size", "Demi-taille"),
      ] },
    ],
    created_at: created(41), updated_at: created(41),
  },
  {
    id: S_REV, user_id: "00000000-0000-4000-8000-000000000000",
    name: "Reversal PDH/PDL",
    description: "Rejet du plus haut ou plus bas de la veille en confluence avec un order block H1. Pris seulement avec un MSS M1.",
    color: PALETTE.purple,
    groups: [
      { id: "g_rv_ctx", name: "Contexte", rules: [
        rule("r_rv_level", "PDH/PDL touché dans la fenêtre"),
        rule("r_rv_ob", "Order block H1 en confluence"),
      ] },
      { id: "g_rv_entry", name: "Entrée", rules: [
        rule("r_rv_mss", "MSS M1 confirmé"),
        rule("r_rv_rr", "RR mini 2 avant d'entrer"),
      ] },
    ],
    created_at: created(30), updated_at: created(9),
  },
];

/* ── Recap des trades ─────────────────────────────────────────────────────── */

/* Le trade 6 (20 h 04) ne reçoit RIEN : c'est lui qui reste « à relire » dans
   le Daily flow, et que la règle de fenêtre horaire signale. */
const todayNotes: Record<string, string> = {
  [T1]: "Ouverture NY. Sweep du high de Londres dans les deux premières minutes, displacement net, entrée sur l'IFVG M1 à la clôture. TP1 à 1R, stop au BE, runner laissé vers la liquidité opposée. Exactement le setup du plan.",
  [T2]: "Ré-entrée sur le retest de la même zone. Demi-taille, conviction moyenne : le prix a mis du temps à repartir. Sorti à la clôture M5 contre moi sans attendre le stop — défendable, mais ce n'était pas le plan.",
  [T3]: "Continuation après la pause de 16 h. FVG M5 propre, mais j'ai hésité trente secondes et je suis entré six ticks plus loin que prévu. Quand le prix est dans la zone, j'appuie.",
  [T4]: "Rejet du PDH en confluence avec l'OB H1. Entrée sur le MSS M1, stop serré, géré mécaniquement. Rien à redire.",
  [T5]: "Dernier trade de la fenêtre. Setup moyen, pris parce que la journée se passait bien — ce n'est pas une raison. Sortie au BE ajusté.",
};

const NOTE_POOL = [
  "Setup A, exécution propre. Rien à changer.",
  "Entrée un peu tôt, avant la clôture de la bougie. Le stop a tenu, mais c'était de la chance.",
  "Pas de sweep net, j'ai forcé le setup. À ne pas reprendre.",
  "Bonne lecture du biais H1, j'ai laissé courir le runner jusqu'à la liquidité.",
  "Sortie anticipée par peur de rendre le gain. Le TP a été touché dix minutes après.",
  "News à 16 h : j'aurais dû attendre la publication.",
  "Trade de vengeance après le stop précédent. Taille doublée. À bannir.",
  "Patience récompensée : j'ai attendu le retest au lieu de courir après le prix.",
  "Stop trop serré, sorti sur une mèche avant le vrai mouvement.",
  "Confluence SMT NQ/ES, très propre.",
  "Range toute la session, j'aurais dû rester à plat.",
  "Gestion parfaite : TP1, BE, runner. Le plan fait le travail.",
];

const EMOTION_POOL = [["calm", "followed"], ["followed"], ["hesitation"], ["fomo"], ["calm"], ["earlyexit"], ["revenge"], ["overconfident"], ["boredom"], ["followed"]];
const ERROR_POOL = [["poorentry"], ["poorexit"], ["badtiming"], ["nosltp"], ["overleveraged"], ["wronganalysis"]];
const GRADE_POOL = ["A", "B", "B", "C", "A", "D", "B", "C"];

const tradeNotes: Record<string, string> = { ...todayNotes };
const emotionTags: Record<string, string[]> = {
  [T1]: ["calm", "followed"],
  [T2]: ["earlyexit"],
  [T3]: ["hesitation"],
  [T4]: ["calm", "followed"],
  [T5]: ["overconfident"],
};
const errorTags: Record<string, string[]> = {
  [T2]: ["poorexit"],
  [T3]: ["badtiming"],
  [T5]: ["wronganalysis"],
};
const tradeStrategies: Record<string, string[]> = {
  [T1]: [S_NY], [T2]: [S_NY], [T3]: [S_CONT], [T4]: [S_REV], [T5]: [S_CONT],
};
const ratings: Record<string, string> = { [T1]: "A", [T2]: "B", [T3]: "C", [T4]: "A", [T5]: "C" };
const yes = "yes", no = "no";
const checklist: Record<string, Record<string, string>> = {
  [T1]: { plan: yes, signal: yes, sltp: yes, exitplan: yes, rr2: no },
  [T2]: { plan: yes, signal: yes, sltp: yes, exitplan: no },
  [T3]: { plan: yes, signal: yes, sltp: yes, exitplan: yes },
  [T4]: { plan: yes, signal: yes, sltp: yes, exitplan: yes, rr2: yes },
  [T5]: { plan: no, signal: no, sltp: yes, exitplan: yes },
};
const analysisByTrade: Record<string, Record<string, string[]>> = {
  [T1]: { confluences: ["sweep", "ifvg"], confirmation: ["ifvg"], bonus: ["displacement", "smt"] },
  [T2]: { confluences: ["ifvg"], confirmation: ["rejection"] },
  [T3]: { confluences: ["fvg"], confirmation: ["close"] },
  [T4]: { confluences: ["ob", "sweep"], confirmation: ["mss"], bonus: ["cisd"] },
  [T5]: { confluences: ["fvg"] },
};

/* L'historique : la plupart des trades portent une stratégie (sinon la page
   Stratégies n'aurait rien à compter), une partie seulement une note — c'est
   la réalité d'un journal tenu, pas d'un journal idéal. */
for (const n of HISTORY) {
  const id = tradeId(n);
  const r = rand(`trade:${n}`);
  if (r < 0.85) tradeStrategies[id] = [r < 0.55 ? S_NY : r < 0.72 ? S_CONT : S_REV];
  if (n % 3 === 0) tradeNotes[id] = NOTE_POOL[Math.floor(rand(`note:${n}`) * NOTE_POOL.length)];
  if (n % 2 === 0) emotionTags[id] = EMOTION_POOL[Math.floor(rand(`emo:${n}`) * EMOTION_POOL.length)];
  if (rand(`err:${n}`) < 0.18) errorTags[id] = ERROR_POOL[Math.floor(rand(`errk:${n}`) * ERROR_POOL.length)];
  if (n % 4 !== 0) ratings[id] = GRADE_POOL[Math.floor(rand(`grade:${n}`) * GRADE_POOL.length)];
  if (n % 5 !== 0) checklist[id] = { plan: rand(`plan:${n}`) < 0.8 ? yes : no, signal: yes, sltp: rand(`sl:${n}`) < 0.9 ? yes : no };
  if (n % 3 !== 1) analysisByTrade[id] = { confluences: [rand(`cf:${n}`) < 0.5 ? "fvg" : "sweep"], confirmation: [rand(`cm:${n}`) < 0.5 ? "mss" : "ifvg"] };
}

/* ── Daily flow ───────────────────────────────────────────────────────────── */

const PREMARKET = [
  { id: "pm_calendar", label: "Calendrier économique vérifié" },
  { id: "pm_levels", label: "Niveaux clés tracés" },
  { id: "pm_bias", label: "Biais H1/H4 noté" },
  { id: "pm_sleep", label: "Plus de 7 h de sommeil" },
];

const goalSets: GoalSet[] = [
  {
    id: "gs_demo_prop", name: "Prop firm — Apex 50K",
    goals: [
      { id: "g_demo_loss", type: "max_loss", value: 600 },
      { id: "g_demo_trades", type: "max_trades", value: 6 },
      { id: "g_demo_streak", type: "max_consecutive_losses", value: 2 },
      { id: "g_demo_window", type: "latest_entry", value: 17 * 60 + 30 },
    ],
  },
  {
    id: "gs_demo_ny", name: "Scalp NY",
    goals: [
      { id: "g_demo_first", type: "earliest_entry", value: 15 * 60 + 30 },
      { id: "g_demo_wr", type: "min_win_rate", value: 50 },
      { id: "g_demo_target", type: "profit_target", value: 500, period: "week" },
    ],
  },
];

const MOOD_POOL = ["focused", "confident", "calm", "neutral", "tired", "focused", "anxious", "calm"];
const SIGNOFF_LINES = [
  "Plan suivi, rien à ajouter.",
  "Bonne patience sur l'ouverture.",
  "Un trade de trop. Fermer la plateforme à 17 h 30.",
  "Journée blanche, et c'était le bon choix.",
  "Trop pressé à l'entrée, gestion correcte.",
  "",
];
const days: Record<string, unknown> = {
  /* Aujourd'hui : pré-market fait, humeur posée, mais ni note ni clôture —
     l'étape « Bilan » reste à faire, comme à 20 h un jour de semaine. */
  [TODAY_ISO]: {
    mood: "focused", grade: null, signedOff: null,
    premarket: { pm_calendar: true, pm_levels: true, pm_bias: true, pm_sleep: false },
  },
};
for (const { offset, date } of pastWeekdays(30)) {
  const r = rand(`day:${date}`);
  days[date] = {
    mood: MOOD_POOL[Math.floor(r * MOOD_POOL.length)],
    grade: GRADE_POOL[Math.floor(rand(`dgrade:${date}`) * GRADE_POOL.length)],
    premarket: { pm_calendar: true, pm_levels: r > 0.1, pm_bias: r > 0.25, pm_sleep: r > 0.4 },
    /* Une journée sur six n'a jamais été clôturée : c'est ce qui arrive. */
    signedOff: r < 0.17 ? null : { at: at(offset, 17, 45 + Math.floor(r * 40)), line: SIGNOFF_LINES[Math.floor(rand(`so:${date}`) * SIGNOFF_LINES.length)] },
  };
}

const tradingDayStore = {
  premarketItems: PREMARKET,
  goalSets,
  appliedSetIds: ["gs_demo_prop"],
  appliedTaskListIds: null,
  closedTaskListIds: [],
  days,
};

/* ── Routine (listes de tâches du Daily flow et de la page Discipline) ────── */

const routineStore = {
  activeId: "l_demo_ny",
  lists: [
    {
      id: "l_demo_ny", name: "Ouverture NY", strategyId: S_NY,
      items: [
        { id: "r_demo_bias", label: "Biais H1 défini avant 15 h" },
        { id: "r_demo_levels", label: "Highs/lows Asie et Londres tracés" },
        { id: "r_demo_news", label: "Calendrier éco vérifié (CPI, FOMC, NFP)" },
        { id: "r_demo_risk", label: "Risque max du jour noté : 600 $" },
        { id: "r_demo_close", label: "Plateforme fermée à 17 h 30" },
      ],
    },
    {
      id: "l_demo_prop", name: "Règles prop firm", strategyId: null,
      items: [
        { id: "r_demo_consist", label: "Meilleur jour < 50 % du profit (consistance Apex)" },
        { id: "r_demo_size", label: "Pas plus de 4 MNQ ou 1 NQ" },
        { id: "r_demo_newsflat", label: "À plat deux minutes avant une news rouge" },
      ],
    },
  ],
};

/* Aujourd'hui, tout sauf la dernière case — celle que le trade de 20 h 04 a
   démentie. Les jours passés nourrissent la heatmap de la page Discipline. */
const routineChecks: Record<string, Record<string, boolean>> = {
  [TODAY_ISO]: { r_demo_bias: true, r_demo_levels: true, r_demo_news: true, r_demo_risk: true, r_demo_close: false },
};
for (const { date } of pastWeekdays(35)) {
  const r = rand(`routine:${date}`);
  routineChecks[date] = {
    r_demo_bias: r > 0.08,
    r_demo_levels: r > 0.15,
    r_demo_news: true,
    r_demo_risk: r > 0.3,
    r_demo_close: r > 0.45,
  };
}

/* ── Discipline quotidienne (useDisciplineTracking) ───────────────────────── */

const disciplineDays: Record<string, Record<string, boolean>> = {
  [TODAY_ISO]: { premarket: true, biais: true, news: true, followall: false, journal: true },
};
for (const { date } of pastWeekdays(45)) {
  const r = rand(`disc:${date}`);
  disciplineDays[date] = {
    premarket: r > 0.07,
    biais: r > 0.12,
    news: r > 0.05,
    followall: r > 0.4,
    journal: r > 0.22,
  };
}

const customRules = [
  { id: "demo_cr_1", rule_id: "rule_demo_cutoff", type: "horaire", text: "Horaire: 17:30", time: "17:30", amount: "" },
  { id: "demo_cr_2", rule_id: "rule_demo_dll", type: "argent", text: "Argent: $600", time: "", amount: "600" },
  { id: "demo_cr_3", rule_id: "rule_demo_walk", type: "texte", text: "Dix minutes loin de l'écran après un stop" },
];

/* ── Notes de séance (Journal, Daily flow) ────────────────────────────────── */

const SESSION_POOL = [
  "Ouverture propre, deux trades selon le plan. Arrêté à 16 h 30, rien d'autre à prendre.",
  "Marché en range toute la session. Un seul trade, stop. Bonne décision de couper ensuite.",
  "CPI à 14 h 30 : attendu la stabilisation, entrée sur le retest. Patience payante.",
  "Trop de trades après 16 h. La fatigue se voit dans les entrées. Plafonner à trois.",
  "Journée sans setup A. Je n'ai rien forcé — c'est déjà une victoire.",
  "Bon biais, mauvaise exécution : entrées anticipées deux fois sur trois.",
  "Sweep de Londres parfait, runner tenu jusqu'au PDH. Le genre de journée qui paie la semaine.",
  "Stop sur le premier trade, vengeance sur le deuxième. Je connais ce schéma. Pause obligatoire après un stop.",
];
const dailyNotes: Record<string, string> = {
  [TODAY_ISO]: "Bonne première heure, plan suivi sur les deux premiers trades. Hésitation sur la continuation de 16 h 05 — entrée en retard. Le trade de 20 h 04 est hors fenêtre : revenu devant l'écran après le dîner, sans plan. Fermer la plateforme à 17 h 30, sans exception.",
};
for (const { date } of pastWeekdays(25)) {
  if (rand(`sess:${date}`) < 0.65) dailyNotes[date] = SESSION_POOL[Math.floor(rand(`sessk:${date}`) * SESSION_POOL.length)];
}

/* ── Règles de conformité (page Discipline) ───────────────────────────────── */

/* Posées il y a deux mois : bien au-delà du verrou de 24 h, elles comptent sur
   tout l'historique. La fenêtre 15:30–17:30 attrape le trade de 20 h 04. */
const complianceRule = (id: string, type: string, params: Record<string, unknown>, label?: string) => ({
  id, type, active: true,
  created_at: at(-60, 20), effective_at: at(-59, 20),
  params, ...(label ? { label } : null),
});
const complianceRules = [
  complianceRule("cr_demo_window", "time_window", { minTime: "15:30", maxTime: "17:30" }, "Fenêtre NY 15:30 – 17:30"),
  complianceRule("cr_demo_trades", "max_trades_per_day", { max: 5 }),
  complianceRule("cr_demo_dll", "max_daily_loss", { max: 600 }),
  complianceRule("cr_demo_size", "position_limit", { max: 4 }),
  complianceRule("cr_demo_only", "instrument_only", { symbols: ["NQ", "MNQ", "ES", "MES"] }),
  complianceRule("cr_demo_reentry", "no_reentry_after_loss", { minutes: 10 }),
  complianceRule("cr_demo_journal", "journaling", {}),
];

/* ── Contrats de prop firm (pages Comptes et détail d'un compte) ──────────── */

/* L'éval Apex suit sa grille de catalogue ; le Topstep est financé depuis six
   semaines, avec un retrait versé et un autre en attente. Rien n'y est saisi
   à la main : les objectifs viennent du programme, comme chez un utilisateur
   qui a choisi sa formule à la création du compte. */
const contracts = {
  [ACC_APEX]: { program: "apex:eod" },
  [ACC_TOPSTEP]: {
    program: "topstep:combine",
    fundedAt: iso(dayAt(-42)),
    payouts: [
      { id: "demo_po_1", date: iso(dayAt(-21)), amount: 1500, note: "Premier retrait" },
      { id: "demo_po_2", date: iso(dayAt(-3)), amount: 1000, pending: true },
    ],
  },
};

/* ── Export ───────────────────────────────────────────────────────────────── */

export const tradingSeeds: Record<string, unknown> = {
  // useCloudState
  [TRADING_DAY_KEY]: tradingDayStore,
  [ROUTINE_RULES_KEY]: routineStore,
  [TRADE_ANALYSIS_KEY]: { byTrade: analysisByTrade },
  tao_trade_checklist: checklist,
  tao_trade_rating: ratings,
  [CONTRACTS_KEY]: contracts,
  // Caches lus par les hooks de trading (cf. leur branche `isDemoMode()`)
  tao_strategies: strategies,
  tao_trade_strategies: tradeStrategies,
  tao_trade_notes: tradeNotes,
  tao_emotion_tags: emotionTags,
  tao_error_tags: errorTags,
  tao_daily_notes: dailyNotes,
  [DEMO_CUSTOM_RULES_KEY]: customRules,
  [COMPLIANCE_RULES_KEY]: complianceRules,
  [COMPLIANCE_SEEDED_KEY]: "1",
  ...Object.fromEntries(Object.entries(routineChecks).map(([d, v]) => [ROUTINE_CHECKS_PREFIX + d, v])),
  ...Object.fromEntries(Object.entries(disciplineDays).map(([d, v]) => [`tao_checked_rules_${d}`, v])),
};
