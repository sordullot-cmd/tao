"use client";

/**
 * LifeRpgPage — « Objectifs » dans la navigation (anciennement « Quête de soi »,
 * nom conservé dans les clés de stockage `tao_life_rpg*` et le nom du fichier).
 *
 * TROIS OBJECTIFS DE L'ANNÉE, pas un de plus. La page ne présente plus une
 * dizaine de catégories de vie mais exactement trois cartes : les trois combats
 * majeurs de l'année civile en cours. La grille affiche toujours trois
 * emplacements — définis, ou vides et invitant à les définir.
 *
 * Chaque carte porte :
 *  - le résultat visé (`outcome`) et son échéance (`deadline`, 31 déc. par défaut) ;
 *  - son avancement, comparé au temps écoulé dans l'année (en avance / en retard) ;
 *  - un modèle inspirant, et ce qu'on admire chez lui ;
 *  - ses objectifs chiffrés (page Objectifs), ses tâches (Agenda) et ses habitudes.
 *
 * Le socle de jeu reste identique : cocher une habitude, terminer une tâche
 * liée ou respecter une règle de discipline fait gagner de l'XP, monter de
 * niveau et progresser l'objectif de l'année auquel c'est rattaché.
 *
 * Modèle de données :
 *  - XP, niveaux, streaks et nombre de complétions sont DÉRIVÉS de
 *    `habits_history` (chaque jour coché = la récompense de la difficulté de
 *    l'habitude). Aucune valeur de progression n'est persistée → jamais de
 *    double comptage, synchronisation parfaite.
 *  - La méta « RPG » de chaque habitude (cartes rattachées + `difficulty`) vit
 *    sur l'objet habitude (clé `habits`) : une seule source de vérité.
 *  - Les trois cartes vivent dans `life_rpg.categories` — clé historique
 *    conservée pour que les rattachements existants (habitudes, tâches d'agenda,
 *    `rpgCategory` des objectifs) continuent de fonctionner à l'identique.
 *  - Migration unique `yearGoalsMigrated` : les comptes qui avaient plus de
 *    trois catégories gardent les trois plus avancées ; les autres sont
 *    archivées dans `life_rpg.archivedCategories` (rien n'est perdu) et
 *    détachées des habitudes, tâches et objectifs.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, X, Trash2, Pencil, Target, UserRound, Check,
  CalendarClock, ChevronRight, Flag,
} from "lucide-react";
import { useCloudState } from "@/lib/hooks/useCloudState";
import {
  EVENT_CHECKLISTS_KEY, EVENT_CHECKLISTS_CLOUD_KEY, checkedStepsFor,
} from "@/lib/agendaChecklists";
import { useFirstLoad } from "@/lib/hooks/useFirstLoad";
import { SkeletonScreen, SkeletonCard, SkeletonList, SkeletonStats, Skeleton } from "@/components/ui/Skeleton";
import { useGoogleCalendar } from "@/lib/hooks/useGoogleCalendar";

import MiniCalendar from "@/components/ui/MiniCalendar";
import Popover from "@/components/ui/Popover";
import { XpBar } from "@/components/ui/XpBar";
import { TimeField } from "@/components/pages/AgendaDateFields";
import { useApp } from "@/lib/contexts/AppContext";
import { useUndo } from "@/lib/contexts/UndoContext";
import { useTrades, useTradingAccounts } from "@/lib/hooks/useTradeData";
import { getLocalDateString } from "@/lib/dateUtils";
import { nearestGcalColorId } from "@/lib/gcalColors";
import { t, useLang } from "@/lib/i18n";
import {
  STORAGE_HABITS, STORAGE_HABITS_HISTORY, CLOUD_HABITS, CLOUD_HABITS_HISTORY,
  defaultHabits, autoDescription,
} from "@/components/pages/DailyPlannerPage";
import GoalsPage, {
  GOALS_STORAGE_KEY, GOALS_CLOUD_KEY, computeGoalProgress, goalCategoryOf, goalReadsAsPct,
  goalUnitOf, fmtGoalVal,
} from "@/components/pages/GoalsPage";
import {
  addStep, cardProgress, goalPctsOf, groupGoalPctsByStep, isStepDone, readSteps, readStepsRaw,
  stepsEnabledOf, stepsOpenOf, moveStep,
  removeStep, sortSteps, stepCompletion, stepStatus, stepsProgress,
  toggleStep, updateStep, yearMarkers, STEP_XP,
} from "@/lib/lifeRpgSteps";
import {
  RPG_STORAGE_KEY as STORAGE_KEY, RPG_CLOUD_KEY as CLOUD_KEY,
  CATEGORY_ICON_KEYS as ICON_KEYS, CatIcon,
  /* Sans alias : `PALETTE` tout court désigne la palette de MARQUE dans tout le
     reste du code (`lib/ui/palette`), que ce fichier importe aussi plus bas. Le
     raccourci d'ici masquait l'une par l'autre — deux choses différentes, une
     liste de teintes pour les catégories contre un jeu de couleurs nommées. */
  CATEGORY_PALETTE, DEFAULT_CATEGORIES, habitCategoryIds,
  TASK_RPG_STORAGE_KEY, TASK_RPG_CLOUD_KEY, TASK_XP,
  EVENT_RPG_STORAGE_KEY, EVENT_RPG_CLOUD_KEY, EVENT_STEP_XP,
  TASK_TIMES_STORAGE_KEY, TASK_TIMES_CLOUD_KEY,
  DISCIPLINE_RULE_XP, resolveTradingCatId,
  MAX_YEAR_GOALS, YEAR_GOAL_TEMPLATES, pickTopYearGoals,
  currentYear, yearDeadline, yearProgress, categoryTimeProgress, daysUntil,
} from "@/lib/lifeRpgCategories";
import { useDisciplineTracking } from "@/lib/hooks/useDisciplineTracking";

import { CARD, CELL_TITLE, SPLIT, SPLIT_CELL } from "@/components/ui/da";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { T as BaseT, HAIRLINE, FIELD_BG as DA_FIELD_BG } from "@/lib/ui/tokens";
import { deepen, dotRing, vignette as vignetteStyle } from "@/lib/ui/color";
import { PALETTE, GREY } from "@/lib/ui/palette";
import { Field as DAField, FieldGroup as DAFieldGroup, Modal as DAModal, FIELD as DA_FIELD, FIELD_AREA as DA_FIELD_AREA, PreviewLine, PreviewRule } from "@/components/ui/form";
// `bg` local (#F5F5F5) = fond subtil : mappé sur la var de survol pour suivre le
// thème sombre (BaseT.bg vaut #FFFFFF, ce qui ferait perdre le gris léger).
const T = { ...BaseT, bg: "var(--color-hover-bg, #F5F5F5)" };

// Difficulté → récompense. Plus c'est dur, plus ça rapporte d'XP et de pièces.
const DIFFICULTIES = [
  { id: "easy",   label: "Facile",    xp: 10, coins: 5,  color: GREY.grey700 },
  { id: "normal", label: "Normale",   xp: 25, coins: 12, color: PALETTE.blue },
  { id: "hard",   label: "Difficile", xp: 50, coins: 25, color: PALETTE.orange },
];
const DIFF_BY_ID = Object.fromEntries(DIFFICULTIES.map(d => [d.id, d]));
const DEFAULT_DIFF = DIFF_BY_ID.normal;

/* ---------- Helpers habitudes / temps ---------- */
// Jour précédent (clé "YYYY-MM-DD") sans dépendre du fuseau via Date(iso).
function dayBefore(key) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateString(dt);
}
// Série en cours : jours consécutifs cochés en terminant aujourd'hui (ou hier
// si pas encore coché aujourd'hui — la série n'est pas « cassée » avant le soir).
function currentStreak(set) {
  const today = getLocalDateString();
  let cursor = set.has(today) ? today : (set.has(dayBefore(today)) ? dayBefore(today) : null);
  if (!cursor) return 0;
  let s = 0;
  while (set.has(cursor)) { s++; cursor = dayBefore(cursor); }
  return s;
}
// Plus longue série de jours consécutifs (clés triées en ordre croissant).
function bestStreakOf(sortedKeys) {
  let best = 0, run = 0, prev = null;
  for (const k of sortedKeys) {
    run = (prev && dayBefore(k) === prev) ? run + 1 : 1;
    if (run > best) best = run;
    prev = k;
  }
  return best;
}
// Jour suivant (clé "YYYY-MM-DD").
function dayAfter(key) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + 1);
  return getLocalDateString(dt);
}

/* ---------- Multiplicateur de série & pénalité ---------- */
// Multiplicateur progressif plafonné : +10 % par jour de série, max ×3.
// Série 1 → ×1, série 11 → ×2, série 21+ → ×3.
const STREAK_MULT_STEP = 0.1;
const STREAK_MULT_MAX = 3;
function streakMultiplier(streak) {
  return Math.min(STREAK_MULT_MAX, 1 + STREAK_MULT_STEP * Math.max(0, streak - 1));
}
// Pénalité À LA RUPTURE d'une série (une seule fois quand on casse une série),
// proportionnelle à la série perdue et plafonnée : `diff.xp × min(série, cap)`.
// Une pause longue ne coûte donc qu'UNE pénalité, pas une par jour.
const STREAK_PENALTY_CAP = 5;
function streakBreakPenalty(streak, baseXp) {
  return streak > 0 ? baseXp * Math.min(streak, STREAK_PENALTY_CAP) : 0;
}
/* ---------- Courbe de niveau ---------- */
// XP nécessaire pour passer du niveau L au niveau L+1 : 100 + (L-1)*50.
function xpForLevel(level) { return 100 + (level - 1) * 50; }
function levelInfo(totalXp) {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  while (remaining >= xpForLevel(level)) {
    remaining -= xpForLevel(level);
    level += 1;
  }
  const needed = xpForLevel(level);
  return { level, intoLevel: remaining, neededForNext: needed, pct: Math.round((remaining / needed) * 100) };
}

// Niveau d'une catégorie DÉRIVÉ de son XP (habitudes + objectifs liés). Non
// plafonné : courbe générique progressive (facile au début, de plus en plus dur).
function categoryLevel(xp) {
  const info = levelInfo(Math.max(0, xp || 0));
  return { level: info.level, intoLevel: info.intoLevel, neededForNext: info.neededForNext, levelPct: info.pct };
}

function computeProgress(habits, history, goals = [], trades = [], accounts = [], taskRpg = {}, disciplineData = {}, categories = [], eventSteps = []) {
  const attributes = {};
  // Catégorie « Trading » réelle (par libellé/id) — l'XP de discipline y est
  // créditée plutôt qu'à un id figé, pour ne pas la disperser sur un doublon.
  const tradingCatId = resolveTradingCatId(categories);
  let totalXp = 0, coinsEarned = 0, totalCompletions = 0, bestStreak = 0;
  const perHabit = {};
  const activityLog = [];
  for (const h of habits) {
    const diff = DIFF_BY_ID[h.difficulty] || DEFAULT_DIFF;
    const map = history[h.id] || {};
    const done = new Set(Object.keys(map).filter(k => map[k]));
    const keys = [...done].sort();
    const completions = keys.length;
    const catIds = habitCategoryIds(h);
    totalCompletions += completions;
    coinsEarned += completions * diff.coins;
    const cur = currentStreak(done);
    const bst = bestStreakOf(keys);
    if (bst > bestStreak) bestStreak = bst;
    perHabit[h.id] = { completions, streak: cur, best: bst };
    // Parcourt chaque jour de la 1re complétion à aujourd'hui :
    //  - jour coché → diff.xp × multiplicateur(série en cours) → pousse aux séries ;
    //  - jour raté (passé, hors aujourd'hui) → perte de diff.xp + série remise à 0.
    if (completions > 0) {
      const today = getLocalDateString();
      let streak = 0, day = keys[0], guard = 0;
      while (guard++ < 100000) {
        if (done.has(day)) {
          streak += 1;
          const gain = Math.round(diff.xp * streakMultiplier(streak));
          totalXp += gain;
          for (const cid of catIds) attributes[cid] = (attributes[cid] || 0) + gain;
          activityLog.push({ ts: `${day}T12:00:00`, label: h.name, xp: gain, attribute: catIds[0] || null });
        } else if (day !== today) {
          // Rupture de série : une seule pénalité (proportionnelle, plafonnée).
          const pen = streakBreakPenalty(streak, diff.xp);
          if (pen > 0) {
            totalXp -= pen;
            for (const cid of catIds) attributes[cid] = (attributes[cid] || 0) - pen;
          }
          streak = 0;
        }
        if (day === today) break;
        day = dayAfter(day);
      }
    }
  }
  // XP des objectifs liés : prorata de l'avancement (pct) × `rpgXp`.
  for (const g of flattenGoals(goals)) {
    const xpFull = Math.max(0, parseInt(g.rpgXp, 10) || 0);
    if (!g.rpgCategory || xpFull <= 0) continue;
    const { pct } = computeGoalProgress(g, trades, accounts, history);
    const gained = Math.round((pct / 100) * xpFull);
    if (gained <= 0) continue;
    totalXp += gained;
    attributes[g.rpgCategory] = (attributes[g.rpgCategory] || 0) + gained;
  }
  // XP des tâches d'agenda terminées et liées à des cartes : `TASK_XP` fixe par
  // tâche, crédité à chaque carte liée (comme une complétion d'habitude). Source
  // indépendante des habitudes et objectifs → pas de double comptage.
  for (const taskId in (taskRpg || {})) {
    const entry = taskRpg[taskId];
    if (!entry || !entry.completedAt) continue;
    const cats = Array.isArray(entry.categories) ? entry.categories.filter(Boolean) : [];
    if (!cats.length) continue;
    totalXp += TASK_XP;
    for (const cid of cats) attributes[cid] = (attributes[cid] || 0) + TASK_XP;
    activityLog.push({ ts: entry.completedAt, label: entry.title || "Tâche", xp: TASK_XP, attribute: cats[0] || null });
  }
  /* XP des ÉTAPES D'UN CRÉNEAU : `EVENT_STEP_XP` par case cochée dans un
     évènement d'agenda rattaché à des cartes, crédité à chacune d'elles. Une
     case n'appartient qu'à un évènement et n'est cochée qu'une fois → source
     indépendante des tâches, habitudes, objectifs et discipline, donc aucun
     double comptage. */
  for (const step of (eventSteps || [])) {
    const cats = (step.categories || []).filter(Boolean);
    if (!cats.length) continue;
    totalXp += EVENT_STEP_XP;
    for (const cid of cats) attributes[cid] = (attributes[cid] || 0) + EVENT_STEP_XP;
    // Sans date de coche (étape cochée avant qu'on les date), l'XP compte mais
    // la ligne n'entre pas au journal : elle s'y rangerait n'importe où.
    if (step.ts) activityLog.push({ ts: step.ts, label: step.label, xp: EVENT_STEP_XP, attribute: cats[0] });
  }
  // XP des ÉTAPES franchies : `STEP_XP` par jalon coché, crédité à l'objectif
  // de l'année qui le porte. Une étape n'est cochée qu'une fois et n'est
  // rattachée qu'à une carte → source indépendante des habitudes, tâches,
  // objectifs et discipline, donc aucun double comptage.
  // Une étape dont les objectifs rattachés sont tous atteints est franchie sans
  // avoir été cochée : elle doit rapporter le même XP, sinon le rattachement des
  // objectifs à une étape coûterait des points à qui s'en sert.
  const goalPctsByStep = stepGoalPctsOf(categories, goals, trades, accounts, history);
  for (const cat of (categories || [])) {
    for (const step of readSteps(cat)) {
      if (!isStepDone(step, goalPctsOf(goalPctsByStep, step.id))) continue;
      totalXp += STEP_XP;
      attributes[cat.id] = (attributes[cat.id] || 0) + STEP_XP;
      // Sans date connue (ni de complétion, ni d'échéance), l'étape crédite
      // quand même son XP mais n'entre pas au journal : une ligne sans horaire
      // s'y rangerait n'importe où.
      const ts = step.doneAt || (step.due ? `${step.due}T12:00:00` : null);
      if (ts) activityLog.push({ ts, label: `Étape · ${step.label}`, xp: STEP_XP, attribute: cat.id });
    }
  }
  // XP de la DISCIPLINE : chaque règle respectée (cochée) un jour donné crédite
  // `DISCIPLINE_RULE_XP` à la catégorie « Trading ». On agrège par jour pour le
  // journal d'activité (une ligne par jour = nombre de règles × XP).
  for (const date in (disciplineData || {})) {
    const rules = disciplineData[date] || {};
    const n = Object.values(rules).filter(Boolean).length;
    if (n <= 0) continue;
    const gain = n * DISCIPLINE_RULE_XP;
    totalXp += gain;
    attributes[tradingCatId] = (attributes[tradingCatId] || 0) + gain;
    activityLog.push({ ts: `${date}T09:00:00`, label: `Discipline (${n} règle${n > 1 ? "s" : ""})`, xp: gain, attribute: tradingCatId });
  }
  // Les pénalités peuvent rendre une valeur négative : on borne à 0.
  for (const k in attributes) attributes[k] = Math.max(0, attributes[k]);
  activityLog.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  return { attributes, totalXp: Math.max(0, totalXp), coinsEarned, totalCompletions, bestStreak, perHabit, activityLog };
}
/* Avancement des objectifs chiffrés rattachés à une étape, indexé par étape et
   toutes cartes confondues (les ids d'étape sont uniques).

   Un objectif ne compte QUE sur une étape de sa propre carte : après un
   changement de catégorie, son `rpgStep` pointe vers un jalon qui ne le concerne
   plus, et le laisser peser sur cette étape-là créerait un avancement venu de
   nulle part. Il redevient alors un objectif libre de sa nouvelle carte. */
function stepGoalPctsOf(categories, goals, trades, accounts, habitHistory = {}) {
  const out = {};
  const flat = flattenGoals(goals);
  for (const cat of (categories || [])) {
    const ids = readSteps(cat).map(s => s.id);
    if (ids.length === 0) continue;
    const mine = flat.filter(g => g.rpgCategory === cat.id && g.rpgStep);
    Object.assign(out, groupGoalPctsByStep(
      mine.map(g => ({ rpgStep: g.rpgStep, pct: computeGoalProgress(g, trades, accounts, habitHistory).pct })),
      ids,
    ));
  }
  return out;
}

// Aplatit l'arbre des objectifs (top-level + sous-objectifs imbriqués).
function flattenGoals(goals) {
  const out = [];
  const walk = (arr) => {
    for (const g of arr || []) {
      out.push(g);
      if (Array.isArray(g.subtasks) && g.subtasks.length) walk(g.subtasks);
    }
  };
  walk(goals);
  return out;
}
// Sous-objectifs « ++ » d'un objectif : ses descendants qui sont eux-mêmes de
// vrais objectifs (`autoType`), aplatis. On IGNORE les sous-tâches simples
// (checklist, sans autoType) et on s'arrête à tout descendant qui possède son
// propre `rpgCategory` — celui-ci a déjà sa propre entrée dans une carte.
function collectSubGoals(goal) {
  const out = [];
  const walk = (arr) => {
    for (const s of arr || []) {
      if (!s.autoType) continue;   // sous-tâche simple → pas un sous-objectif
      if (s.rpgCategory) continue; // rattaché ailleurs → entrée à part entière
      out.push(s);
      if (Array.isArray(s.subtasks) && s.subtasks.length) walk(s.subtasks);
    }
  };
  walk(goal.subtasks);
  return out;
}
// Détache (récursivement) les objectifs rattachés à une carte qui n'existe plus.
// Utilisé par la migration vers les 3 objectifs de l'année : un objectif orphelin
// redevient un objectif libre, sa progression est intacte côté page Objectifs.
function detachGoalsNotIn(goals, keptIds) {
  return (Array.isArray(goals) ? goals : []).map(g => {
    const sub = Array.isArray(g.subtasks) && g.subtasks.length ? detachGoalsNotIn(g.subtasks, keptIds) : g.subtasks;
    const orphan = g.rpgCategory && !keptIds.has(g.rpgCategory);
    if (!orphan && sub === g.subtasks) return g;
    return { ...g, subtasks: sub, ...(orphan ? { rpgCategory: null, rpgXp: 0, rpgStep: null } : {}) };
  });
}

// Applique `patch` à l'objectif d'id `id` (récursif sur les sous-objectifs).
function patchGoal(goals, id, patch) {
  return (Array.isArray(goals) ? goals : []).map(g => {
    if (g.id === id) return { ...g, ...patch };
    if (Array.isArray(g.subtasks) && g.subtasks.length) return { ...g, subtasks: patchGoal(g.subtasks, id, patch) };
    return g;
  });
}

/* ---------- État par défaut ---------- */
function defaultState() {
  return {
    categories: DEFAULT_CATEGORIES,   // trois objectifs de l'année, à définir
    rewards: [
      { id: 1, label: "Épisode de série",  cost: 30 },
      { id: 2, label: "Sortie restaurant", cost: 150 },
    ],
    redemptions: [],      // { ts, label, cost }
    questsMigrated: true, // les nouveaux comptes n'ont pas d'anciennes quêtes
  };
}

// Anciennes quêtes par défaut — pour migrer les comptes existants qui n'avaient
// jamais personnalisé leurs quêtes (état hérité sans champ `quests`).
const LEGACY_DEFAULT_QUESTS = [
  { id: 1, label: "Séance de sport",   attribute: "force",      difficulty: "hard" },
  { id: 2, label: "Lire 20 pages",     attribute: "intellect",  difficulty: "normal" },
  { id: 3, label: "Appeler un proche", attribute: "social",     difficulty: "easy" },
  { id: 4, label: "Méditer 10 min",    attribute: "discipline", difficulty: "easy" },
];

/* ---------- Page ---------- */
export default function LifeRpgPage() {
  useLang();
  const { setPage } = useApp();
  const [state, setState, stateReady] = useCloudState(STORAGE_KEY, CLOUD_KEY, defaultState());
  // Habitudes partagées avec la page « Habitudes » (même source de vérité).
  const [habits, setHabits, habitsReady] = useCloudState(STORAGE_HABITS, CLOUD_HABITS, defaultHabits());
  const [habitHistory, setHabitHistory, historyReady] = useCloudState(STORAGE_HABITS_HISTORY, CLOUD_HABITS_HISTORY, {});
  // Objectifs partagés avec la page « Objectifs » : ceux rattachés à une carte
  // (rpgCategory) alimentent son XP au prorata de leur avancement.
  const [goals, setGoals, goalsReady] = useCloudState(GOALS_STORAGE_KEY, GOALS_CLOUD_KEY, []);
  // Liaison « tâche d'agenda → cartes » partagée avec la page Agenda : les tâches
  // terminées et liées créditent de l'XP. On peut désormais en créer ici (une
  // tâche rattachée à une carte), d'où l'accès en écriture.
  const [taskRpg, setTaskRpg] = useCloudState(TASK_RPG_STORAGE_KEY, TASK_RPG_CLOUD_KEY, {});
  /* Les deux magasins que l'agenda écrit pour les créneaux : les étapes et les
     objectifs qu'ils font avancer. Lus ici, jamais écrits — la Vie RPG compte,
     l'agenda décide. */
  const [checklistStore] = useCloudState(EVENT_CHECKLISTS_KEY, EVENT_CHECKLISTS_CLOUD_KEY, {});
  const [eventRpg] = useCloudState(EVENT_RPG_STORAGE_KEY, EVENT_RPG_CLOUD_KEY, {});
  const eventSteps = useMemo(() => checkedStepsFor(checklistStore, eventRpg), [checklistStore, eventRpg]);
  // Jour de planification des tâches (écrit aussi par l'Agenda) : une tâche créée
  // ici avec une date y est posée pour apparaître dans le calendrier ; on le lit
  // aussi pour afficher la date des tâches sur les cartes.
  const [taskTimes, setTaskTimes] = useCloudState(TASK_TIMES_STORAGE_KEY, TASK_TIMES_CLOUD_KEY, {});
  // Accès à Google Tasks : une tâche de carte est une VRAIE Google Task, visible
  // et cochable depuis l'Agenda (où sa complétion créditera l'XP de la carte).
  const gcal = useGoogleCalendar();
  const tradesHook = useTrades();
  const trades = useMemo(() => tradesHook?.trades || [], [tradesHook?.trades]);
  const accountsHook = useTradingAccounts();
  const accounts = useMemo(() => accountsHook?.accounts || [], [accountsHook?.accounts]);
  // Discipline quotidienne (page Discipline) : chaque règle respectée crédite
  // la catégorie « Trading » en XP. Source Supabase (90 derniers jours).
  const { disciplineData } = useDisciplineTracking();
  const { pushUndo } = useUndo();

  // Migration : les anciennes sauvegardes n'avaient pas de `categories`.
  useEffect(() => {
    if (!Array.isArray(state.categories)) {
      setState(prev => ({ ...prev, categories: DEFAULT_CATEGORIES }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Migration unique : convertit les anciennes quêtes du RPG en habitudes.
  const migratedRef = useRef(false);
  useEffect(() => {
    if (migratedRef.current) return;
    migratedRef.current = true;
    if (state.questsMigrated) return;

    // Comptes existants : on lit les quêtes persistées ; à défaut (état hérité
    // sans champ `quests`) on prend les anciennes quêtes par défaut.
    const quests = Array.isArray(state.quests) && state.quests.length > 0
      ? state.quests
      : (state.quests === undefined ? LEGACY_DEFAULT_QUESTS : []);

    if (quests.length === 0) {
      setState(prev => ({ ...prev, questsMigrated: true, quests: undefined }));
      return;
    }

    const existing = new Set(habits.map(h => (h.name || "").trim().toLowerCase()));
    const base = Date.now();
    const additions = [];
    quests.forEach((q, i) => {
      const nm = (q.label || "").trim();
      if (!nm || existing.has(nm.toLowerCase())) return;
      existing.add(nm.toLowerCase());
      additions.push({
        id: base + i,
        name: nm,
        description: autoDescription(nm),
        icon: "",
        attributes: q.attribute ? [q.attribute] : [],
        difficulty: q.difficulty,
        completedAt: q.completedAt,
      });
    });

    if (additions.length) {
      setHabits(prev => [...prev, ...additions.map(a => ({
        id: a.id, name: a.name, description: a.description, icon: a.icon,
        attributes: a.attributes, difficulty: a.difficulty,
      }))]);
      setHabitHistory(prev => {
        const next = { ...prev };
        for (const a of additions) {
          if (!a.completedAt) continue;
          const dt = new Date(a.completedAt);
          if (isNaN(dt.getTime())) continue;
          const k = getLocalDateString(dt);
          next[a.id] = { ...(next[a.id] || {}), [k]: true };
        }
        return next;
      });
    }
    setState(prev => ({ ...prev, questsMigrated: true, quests: undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = Array.isArray(state.categories) ? state.categories : DEFAULT_CATEGORIES;
  // Jour de référence des étapes (retard, « aujourd'hui »). Une seule lecture
  // pour toute la page : deux appels à des instants différents pourraient
  // tomber de part et d'autre de minuit et se contredire d'une carte à l'autre.
  const todayKey = getLocalDateString();
  const habitsList = useMemo(() => (Array.isArray(habits) ? habits : []), [habits]);
  const goalsList = useMemo(() => (Array.isArray(goals) ? goals : []), [goals]);

  const progress = useMemo(() => computeProgress(habitsList, habitHistory, goalsList, trades, accounts, taskRpg, disciplineData, categories, eventSteps), [habitsList, habitHistory, goalsList, trades, accounts, taskRpg, disciplineData, categories, eventSteps]);
  // Objectifs liés, regroupés par catégorie, avec leur avancement (pour les cartes).
  const goalsByCat = useMemo(() => {
    const map = {};
    const toEntry = (g) => {
      const { current, target, pct, rawPct } = computeGoalProgress(g, trades, accounts, habitHistory);
      const xpFull = Math.max(0, parseInt(g.rpgXp, 10) || 0);
      return {
        id: g.id, label: g.label, pct, rawPct: rawPct != null ? rawPct : pct, current, target, unit: goalUnitOf(g),
        /* Une valeur qui se lit déjà en pourcentage (win rate, habitudes) ne
           s'écrit pas à côté d'une barre qui porte son propre pourcentage :
           deux pourcentages voisins font doublon. `pctOnly` remplace alors la
           valeur par ce pourcentage là où il n'y en a pas déjà un (jalons,
           sous-objectifs), et l'efface là où il y en a un (carte). */
        pctOnly: goalReadsAsPct(g),
        // Couleur de la catégorie de l'objectif (Trading, Sport…), pas celle de
        // la carte : deux objectifs de domaines différents rangés sous le même
        // combat de l'année se distinguent d'un coup d'œil.
        color: goalCategoryOf(g).color,
        xpGained: Math.round((pct / 100) * xpFull), xpFull,
        // Étape porteuse, s'il y en a une : la carte range alors cet objectif
        // sous son jalon plutôt que dans la liste des objectifs libres.
        rpgStep: g.rpgStep || null,
        /* Échéance de l'objectif — c'est elle qui DATE le jalon depuis que la
           modale ne propose plus de dater une étape à la main. Sans elle, un
           chemin mesuré par des chiffres ne disait plus quand il se termine. */
        deadline: g.deadline || null,
      };
    };
    for (const g of flattenGoals(goalsList)) {
      if (!g.rpgCategory) continue;
      const entry = toEntry(g);
      // Sous-objectifs ++ (déposés dans cet objectif) affichés sous lui.
      entry.subGoals = collectSubGoals(g).map(toEntry);
      (map[g.rpgCategory] = map[g.rpgCategory] || []).push(entry);
    }
    return map;
  }, [goalsList, trades, accounts, habitHistory]);
  // Avancement des objectifs rattachés à une étape — la frise de l'année en a
  // besoin pour montrer franchis les jalons que leurs chiffres ont acquis.
  const stepGoalPcts = useMemo(
    () => stepGoalPctsOf(categories, goalsList, trades, accounts, habitHistory),
    [categories, goalsList, trades, accounts, habitHistory],
  );
  // Tâches liées, regroupées par catégorie (pour les afficher sur les cartes).
  // Dérivées de `taskRpg` (titre + état terminé) + `taskTimes` (jour planifié).
  const tasksByCat = useMemo(() => {
    const map = {};
    const today = getLocalDateString();
    for (const taskId in (taskRpg || {})) {
      const e = taskRpg[taskId];
      const cats = Array.isArray(e?.categories) ? e.categories.filter(Boolean) : [];
      if (!cats.length) continue;
      const tt = taskTimes?.[taskId] || {};
      const day = tt.day || null;
      // Masquage VISUEL propre à cette page (les vraies tâches ne sont pas
      // touchées) : une tâche disparaît des cartes une fois sa date passée.
      //  - date planifiée (deadline) → masquée dès le lendemain de ce jour ;
      //  - sans date → masquée 1 jour après sa création ;
      //  - aucun repère de date connu (ancienne tâche) → conservée.
      const refDay = day || (e.createdAt ? getLocalDateString(new Date(e.createdAt)) : null);
      if (refDay && refDay < today) continue;
      const item = { id: taskId, title: e.title || "Tâche", done: !!e.completedAt, day, startTime: tt.startTime || null, endTime: tt.endTime || null };
      for (const cid of cats) (map[cid] = map[cid] || []).push(item);
    }
    // Non terminées d'abord, puis par date croissante.
    for (const cid in map) map[cid].sort((a, b) => (Number(a.done) - Number(b.done)) || String(a.day || "").localeCompare(String(b.day || "")));
    return map;
  }, [taskRpg, taskTimes]);
  const lvl = useMemo(() => levelInfo(progress.totalXp), [progress.totalXp]);

  /* --- Année en cours : le cadre temporel de la page. --- */
  const YEAR = currentYear();
  const yp = useMemo(() => yearProgress(YEAR), [YEAR]);

  /* --- Migration UNIQUE vers les 3 objectifs de l'année ---
     Les comptes existants avaient jusqu'à neuf catégories. On garde les TROIS
     PLUS AVANCÉES (XP, puis nombre d'objectifs rattachés, puis ordre d'origine) ;
     les autres sont archivées dans `archivedCategories` — rien n'est effacé — et
     détachées des habitudes, des tâches d'agenda et des objectifs.
     Elle n'a lieu qu'une fois les vraies données chargées (`*Ready`) : la lancer
     sur les valeurs par défaut supprimerait les mauvaises cartes. */
  const yearGoalsMigRef = useRef(false);
  useEffect(() => {
    if (yearGoalsMigRef.current) return;
    if (!stateReady || !habitsReady || !historyReady || !goalsReady) return;
    yearGoalsMigRef.current = true;
    if (state.yearGoalsMigrated) return;

    const cats = Array.isArray(state.categories) ? state.categories : [];
    if (cats.length <= MAX_YEAR_GOALS) {
      setState(prev => ({ ...prev, yearGoalsMigrated: true }));
      return;
    }
    const goalCounts = {};
    for (const id in goalsByCat) goalCounts[id] = (goalsByCat[id] || []).length;
    const keptIds = new Set(pickTopYearGoals(cats, progress.attributes, goalCounts).map(c => c.id));
    const archived = cats.filter(c => !keptIds.has(c.id));

    // Habitudes : on retire les cartes archivées de leurs rattachements (la
    // liste des liens supprimés est conservée pour pouvoir les rétablir).
    const removedLinks = {};
    for (const h of habitsList) {
      const drop = habitCategoryIds(h).filter(id => !keptIds.has(id));
      if (drop.length) removedLinks[h.id] = drop;
    }
    if (Object.keys(removedLinks).length) {
      setHabits(prev => (Array.isArray(prev) ? prev : []).map(h => {
        const ids = habitCategoryIds(h);
        if (!ids.some(id => !keptIds.has(id))) return h;
        return { ...h, attributes: ids.filter(id => keptIds.has(id)), attribute: undefined };
      }));
    }
    // Objectifs : ceux rattachés à une carte archivée redeviennent libres.
    if (flattenGoals(goalsList).some(g => g.rpgCategory && !keptIds.has(g.rpgCategory))) {
      setGoals(prev => detachGoalsNotIn(prev, keptIds));
    }
    // Tâches d'agenda : idem ; le lien disparaît s'il ne reste plus de carte.
    setTaskRpg(prev => {
      const next = {};
      let changed = false;
      for (const id in (prev || {})) {
        const e = prev[id];
        const cs = Array.isArray(e?.categories) ? e.categories.filter(c => keptIds.has(c)) : [];
        if (cs.length === (e?.categories?.length || 0)) { next[id] = e; continue; }
        changed = true;
        if (cs.length) next[id] = { ...e, categories: cs };
      }
      return changed ? next : prev;
    });

    setState(prev => ({
      ...prev,
      categories: (Array.isArray(prev.categories) ? prev.categories : []).filter(c => keptIds.has(c.id)),
      archivedCategories: [...(prev.archivedCategories || []), ...archived],
      archivedHabitLinks: { ...(prev.archivedHabitLinks || {}), ...removedLinks },
      yearGoalsMigrated: true,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateReady, habitsReady, historyReady, goalsReady]);

  // Coche / décoche une tâche de carte : met à jour l'horodatage de complétion
  // (source de vérité locale qui pilote l'affichage ET l'XP), puis synchronise la
  // vraie Google Task en arrière-plan. On NE revient PAS en arrière si Google
  // échoue : l'état local prime, sinon un hoquet réseau décocherait la tâche
  // ~1 s après le clic. La tâche cochée reste « finie » puis quitte la carte le
  // lendemain de sa date (masquage géré dans `tasksByCat`).
  const toggleTaskDone = async (taskId) => {
    const entry = taskRpg[taskId];
    if (!entry) return;
    const nowDone = !(entry.completedAt || null);
    setTaskRpg(prev => {
      const e = prev[taskId];
      if (!e) return prev;
      return { ...prev, [taskId]: { ...e, completedAt: nowDone ? new Date().toISOString() : null } };
    });
    // Synchro Google en best-effort : on laisse l'état local tel quel en cas
    // d'échec (l'utilisateur reverra son action, l'XP est créditée).
    try {
      await gcal.toggleTask(taskId, nowDone);
    } catch (e) {
      console.warn("[LifeRpg] synchro Google de la complétion échouée:", e?.message || e);
    }
  };

  // Supprime une tâche de carte : efface la vraie Google Task et ses liens
  // locaux (MAJ optimiste, restaurés en cas d'échec réseau).
  const deleteTaskFromCard = async (taskId) => {
    const prevRpg = taskRpg[taskId];
    const prevTime = taskTimes[taskId];
    setTaskRpg(prev => { if (!prev[taskId]) return prev; const n = { ...prev }; delete n[taskId]; return n; });
    setTaskTimes(prev => { if (!prev[taskId]) return prev; const n = { ...prev }; delete n[taskId]; return n; });
    try {
      await gcal.deleteTask(taskId);
    } catch {
      if (prevRpg) setTaskRpg(prev => ({ ...prev, [taskId]: prevRpg }));
      if (prevTime) setTaskTimes(prev => ({ ...prev, [taskId]: prevTime }));
    }
  };

  // Création RAPIDE d'une tâche depuis une carte : à partir d'un simple titre
  // (saisie inline dans la carte, sans modale ni date). Crée la vraie Google
  // Task et la rattache à la catégorie. Renvoie/propage une erreur lisible pour
  // que la ligne d'édition inline puisse l'afficher et rester ouverte.
  const createTaskInline = async (cat, rawTitle) => {
    const name = (rawTitle || "").trim();
    if (!name) return;
    const today = getLocalDateString();
    try {
      // Date limite par défaut = aujourd'hui (planifiée comme dans la modale).
      const r = await gcal.createTask({ title: name, notes: "", due: `${today}T00:00:00.000Z` });
      const taskId = r?.task?.id;
      if (!taskId) throw new Error("La tâche n'a pas pu être créée.");
      setTaskRpg(prev => ({ ...prev, [taskId]: { categories: [cat.id], title: name, completedAt: null, createdAt: new Date().toISOString() } }));
      // Couleur de la tâche = couleur de la catégorie (colorId Google le plus proche).
      setTaskTimes(prev => ({ ...prev, [taskId]: { day: today, colorId: nearestGcalColorId(cat.color) } }));
    } catch (e) {
      const msg = e?.message;
      if (msg === "insufficient_scope") throw new Error("Autorisation Google Tasks manquante (reconnecte Google depuis l'Agenda).");
      if (msg === "not_connected") throw new Error("Connecte Google Agenda depuis la page Agenda.");
      if (msg === "refresh_unavailable") throw new Error("Connexion à Google indisponible, réessaie.");
      throw new Error(msg || "Erreur d'enregistrement.");
    }
  };

  /* --- Actions : objectifs de l'année --- */
  // Sauvegarde automatique d'un objectif (création ou édition), sans fermer le
  // formulaire : appelée à chaque modification de champ. Upsert par id ; on ne
  // crée un nouvel objectif qu'une fois qu'il a un nom, et jamais au-delà de
  // trois (la contrainte est le cœur du système).
  const upsertCategory = (form) => {
    setState(prev => {
      const cats = Array.isArray(prev.categories) ? prev.categories : [];
      const fields = {
        label: (form.label || "").trim(), color: form.color, icon: form.icon,
        outcome: (form.outcome || "").trim(),
        deadline: form.deadline || yearDeadline(YEAR),
        year: form.year || YEAR,
        roleModel: (form.roleModel || "").trim(),
        roleModelWhy: (form.roleModelWhy || "").trim(),
        stepsEnabled: form.stepsEnabled !== false,
      };
      const exists = cats.some(c => c.id === form.id);
      if (exists) {
        return { ...prev, categories: cats.map(c => c.id === form.id ? { ...c, ...fields } : c) };
      }
      if (!fields.label) return prev;              // pas de création sans nom
      if (cats.length >= MAX_YEAR_GOALS) return prev; // trois objectifs, pas plus
      return { ...prev, categories: [...cats, { id: form.id, ...fields }] };
    });
  };


  /* --- Actions : étapes d'un objectif de l'année ---
     Les étapes vivent SUR la carte (`categories[].steps`), pas dans un store à
     part : elles n'ont de sens que rattachées à leur objectif, et une clé de
     plus se serait désynchronisée à la première suppression de carte. Toutes
     les écritures passent par les helpers purs de `lib/lifeRpgSteps`. */
  const patchSteps = (catId, fn) => {
    setState(prev => ({
      ...prev,
      categories: (prev.categories || []).map(c =>
        c.id === catId ? { ...c, steps: fn(readStepsRaw(c)) } : c),
    }));
  };
  /* Le pli du bloc « Étapes » vit sur la carte, à côté des étapes : c'est un
     état qu'on veut retrouver, pas un détail d'affichage. */
  const setStepsOpenOf = (catId, open) => setState(prev => ({
    ...prev,
    categories: (prev.categories || []).map(c => (c.id === catId ? { ...c, stepsOpen: open } : c)),
  }));

  const addStepTo = (catId, label) => patchSteps(catId, steps => addStep(steps, { label }));
  /* Ranger les jalons à la main. Passe par le même `patchSteps` que le reste :
     le déplacement est une écriture comme une autre, pas un état d'affichage —
     un ordre qui ne survivrait pas à la navigation ne se range qu'une fois. */
  const moveStepOf = (catId, sourceId, targetId, mode) =>
    patchSteps(catId, steps => moveStep(steps, sourceId, targetId, mode));
  const toggleStepOf = (catId, stepId) => patchSteps(catId, steps => toggleStep(steps, stepId));
  const renameStepOf = (catId, stepId, label) => patchSteps(catId, steps => updateStep(steps, stepId, { label }));
  // Suppression annulable, comme celle d'un objectif de l'année : une étape
  // effacée d'un clic emporte une intention qu'on a mis du temps à formuler.
  const deleteStepOf = (catId, stepId) => {
    const cat = (state.categories || []).find(c => c.id === catId);
    const snapshot = readStepsRaw(cat);
    patchSteps(catId, steps => removeStep(steps, stepId));
    pushUndo({
      label: "Suppression de l'étape",
      undo: async () => patchSteps(catId, () => snapshot),
      redo: async () => patchSteps(catId, steps => removeStep(steps, stepId)),
    });
  };

  const removeCategory = (id) => {
    const snapCats = state.categories;
    const snapHabits = habits;
    // On retire l'objectif supprimé de la liste des cartes de chaque habitude.
    const dropCat = (prev) => prev.map(h => habitCategoryIds(h).includes(id)
      ? { ...h, attributes: habitCategoryIds(h).filter(x => x !== id), attribute: undefined }
      : h);
    setState(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
    setHabits(dropCat);
    pushUndo({
      label: "Suppression de l'objectif de l'année",
      undo: async () => { setState(prev => ({ ...prev, categories: snapCats })); setHabits(snapHabits); },
      redo: async () => {
        setState(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
        setHabits(dropCat);
      },
    });
  };

  /* --- Modales & vue --- */
  const [categoryModal, setCategoryModal] = useState(null);
  // Modale « + Tâche » d'une carte : porte l'objectif ciblé (la tâche créée
  // lui sera rattachée). null = fermée.
  const [taskModal, setTaskModal] = useState(null);

  const isFull = categories.length >= MAX_YEAR_GOALS;
  // Ouvre le formulaire d'un nouvel objectif de l'année, éventuellement
  // pré-rempli par un modèle cliqué depuis un emplacement vide.
  const openNewCategory = (tpl = null) => {
    if (isFull) return;
    setCategoryModal({
      id: `cat_${Date.now()}`, isNew: true,
      label: tpl?.label || "", color: tpl?.color || CATEGORY_PALETTE[0], icon: tpl?.icon || "target",
      outcome: tpl?.outcome || "", deadline: yearDeadline(YEAR), year: YEAR,
      roleModel: "", roleModelWhy: "",
      // Une carte neuve n'a pas de jalons : on n'allume pas un bloc vide.
      stepsEnabled: false,
    });
  };
  const editCategory = (c) => setCategoryModal({
    id: c.id, isNew: false, label: c.label, color: c.color, icon: c.icon,
    outcome: c.outcome || "", deadline: c.deadline || yearDeadline(c.year || YEAR), year: c.year || YEAR,
    roleModel: c.roleModel || "", roleModelWhy: c.roleModelWhy || "",
    stepsEnabled: stepsEnabledOf(c),
  });

  // Fermeture du formulaire : nettoie un objectif tout juste créé mais resté
  // sans nom (cas « ouvert puis abandonné »).
  const closeCategory = () => {
    const cur = categoryModal;
    if (cur && cur.isNew && cur.id) {
      setState(prev => {
        const cats = prev.categories || [];
        const c = cats.find(x => x.id === cur.id);
        if (c && !(c.label || "").trim()) {
          return { ...prev, categories: cats.filter(x => x.id !== cur.id) };
        }
        return prev;
      });
    }
    setCategoryModal(null);
  };

  /* --- Rattachement / détachement d'objectifs depuis le menu déroulant d'une
         carte. Cocher = rattacher (XP par défaut), décocher = détacher.
         Pour créer un nouvel objectif, on va sur la page Objectifs. --- */
  const DEFAULT_RPG_XP = 500;
  const toggleObjectiveLink = (catId, goalId) => {
    setGoals(prev => {
      const cur = flattenGoals(prev).find(g => g.id === goalId);
      const linkedHere = cur && cur.rpgCategory === catId;
      return patchGoal(prev, goalId, linkedHere
        ? { rpgCategory: null, rpgXp: 0, rpgStep: null }
        : { rpgCategory: catId, rpgXp: DEFAULT_RPG_XP });
    });
  };
  /* Rattachement d'un objectif chiffré à une ÉTAPE de la carte : c'est ce qui
     donne à un jalon sa mesure (« à 63 % de la certification ») au lieu d'une
     case à cocher. Cocher rattache aussi l'objectif à la carte si besoin — on ne
     va pas demander deux gestes pour une seule intention. Décocher ne le rend
     qu'à la carte : l'objectif reste piloté, il n'est plus rangé sous ce jalon. */
  const toggleStepObjective = (catId, stepId, goalId) => {
    setGoals(prev => {
      const cur = flattenGoals(prev).find(g => g.id === goalId);
      if (cur && cur.rpgStep === stepId) return patchGoal(prev, goalId, { rpgStep: null });
      return patchGoal(prev, goalId, {
        rpgCategory: catId,
        rpgXp: cur && cur.rpgCategory === catId ? cur.rpgXp : DEFAULT_RPG_XP,
        rpgStep: stepId,
      });
    });
  };
  // Détache un objectif (utilisé par le « × » sur la barre de progression).
  const detachObjective = (goalId) => setGoals(prev => patchGoal(prev, goalId, { rpgCategory: null, rpgXp: 0, rpgStep: null }));

  /* Création d'un objectif : la liste des objectifs vit désormais DANS cette
     page (GoalsPage en mode intégré), qui nous confie l'ouverture de son
     formulaire. Les boutons « Nouvel objectif » de l'en-tête et des cartes
     passent donc par là, au lieu de renvoyer vers une autre page. */
  const createGoalRef = useRef(null);
  const openGoalForm = () => createGoalRef.current?.();

  if (useFirstLoad(stateReady, STORAGE_KEY)) {
    return (
      <SkeletonScreen label={t("nav.lifeRpg")} gap={28}>
        {/* Les actions seules sur leur ligne, à droite, puis le bandeau de
            l'année — la même géométrie que la vraie tête de page. */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <Skeleton width={132} height={34} radius={999} />
          <Skeleton width={220} height={34} radius={999} />
        </div>
        <SkeletonCard>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
              <Skeleton width={160} height={10} />
              <Skeleton width={72} height={24} radius={8} />
            </div>
            <Skeleton width={240} height={12} radius={999} />
          </div>
        </SkeletonCard>
        <SkeletonStats count={3} />
        <SkeletonCard><SkeletonList rows={5} /></SkeletonCard>
      </SkeletonScreen>
    );
  }

  return (
    /* 14 px de retrait haut ; blocs à 28 px (les autres pages sont à 36, mais
       celle-ci en empile davantage et respirait trop). */
    <div style={{ display: "flex", flexDirection: "column", gap: 28, fontFamily: "var(--font-sans)" }} className="anim-1">

      {/* ─── Actions de la page ───
          Seules sur leur ligne, calées à droite : c'est ce qui pose le bouton
          au même pixel que sur les pages déjà portées au bandeau, au lieu de
          le faire dépendre de la hauteur d'un bloc de tête à sa gauche. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
        {/* À ne pas confondre avec les trois objectifs de l'année : ceci crée
            un objectif MESURÉ, celui de la liste plus bas, qui chiffre
            l'avancement de l'un d'eux. En noir, pas en accent : l'accent est
            pris par « Définir un objectif de l'année », qui est l'action
            structurante de la page — deux verts côte à côte ne diraient plus
            laquelle des deux passe en premier. */}
        <button type="button" onClick={() => createGoalRef.current?.()} style={btnDark()}>
          <Plus size={13} strokeWidth={1.75} /> Nouvel objectif
        </button>
        {!isFull && (
          <button type="button" onClick={() => openNewCategory()} style={btnPrimary()}>
            <Flag size={13} strokeWidth={1.75} /> {"Définir un objectif de l'année"}
          </button>
        )}
      </div>

      {/* ─── Bandeau de l'année, comme celui de la fiche d'un compte ───
          Le cadre de la page n'est pas le niveau mais l'année en cours : ce
          qu'il en reste, et ce qu'on en a fait. Première bande : le millésime
          en grand et, en face, le niveau global (barre d'XP, « +N XP » et pop
          de montée de niveau). Seconde bande, pleine largeur : la frise. Une
          seule carte coupée d'un filet, plutôt qu'un titre flottant au-dessus
          d'un rail nu. */}
      <div style={SPLIT}>
        <div style={{ ...SPLIT_CELL, flex: "1 1 100%", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
            <span style={{ ...CELL_TITLE, paddingBottom: 10 }}>{`Mes ${MAX_YEAR_GOALS} objectifs de l'année`}</span>
            <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{YEAR}</span>
          </div>
          <XpBar
            level={lvl.level}
            pct={lvl.pct}
            intoLevel={lvl.intoLevel}
            neededForNext={lvl.neededForNext}
            totalXp={progress.totalXp}
            fillColor={T.brand}
            trackColor={T.accentBg}
            textColor={T.text}
            mutedColor={T.textMut}
            width={180}
          />
        </div>

        {/* ─── Frise de l'année ───
            Le rail montrait le temps qui passe ; il montre maintenant AUSSI les
            jalons des trois objectifs, à leur place dans l'année. C'est là que
            « où on va » se lit d'un coup d'œil : ce qui est franchi derrière le
            curseur du jour, ce qui arrive devant, et les grappes de fin d'année
            qu'on ne tiendra pas. */}
        <div style={{ ...SPLIT_CELL, flex: "1 1 100%", paddingBottom: 12 }}>
          <YearTimeline year={YEAR} yearPct={yp.pct} daysLeft={yp.daysLeft}
            markers={yearMarkers(categories, YEAR, stepGoalPcts)} today={todayKey} />
        </div>
      </div>

      {/* ─── Les trois objectifs de l'année ───
          Toujours trois emplacements : ceux qui sont définis, puis autant de
          cartes vides qu'il en manque. L'ordre est celui de création (pas de tri
          par XP) pour que chaque objectif garde sa place dans la page. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <SectionHead>Mes {MAX_YEAR_GOALS} objectifs {YEAR}</SectionHead>
        <div className="tao-rpg-grid" style={{ display: "grid", gridTemplateColumns: `repeat(${MAX_YEAR_GOALS}, minmax(0, 1fr))`, gap: 12, alignItems: "start" }}>
            {categories.slice(0, MAX_YEAR_GOALS).map((cat, i) => (
              <YearGoalCard key={cat.id} cat={cat} rank={i + 1} year={YEAR}
                stepsEnabled={stepsEnabledOf(cat)}
                stepsOpen={stepsOpenOf(cat)}
                onToggleStepsOpen={(open) => setStepsOpenOf(cat.id, open)}
                onAddStep={(label) => addStepTo(cat.id, label)}
                onMoveStep={(sourceId, targetId, mode) => moveStepOf(cat.id, sourceId, targetId, mode)}
                xp={progress.attributes[cat.id] || 0}
                habits={habitsList.filter(h => habitCategoryIds(h).includes(cat.id))}
                steps={readSteps(cat)}
                today={todayKey}
                onToggleStep={(stepId) => toggleStepOf(cat.id, stepId)}
                onRenameStep={(stepId, label) => renameStepOf(cat.id, stepId, label)}
                onDeleteStep={(stepId) => deleteStepOf(cat.id, stepId)}
                linkedGoals={goalsByCat[cat.id] || []}
                allObjectives={flattenGoals(goalsList)}
                onToggleObjective={(goalId) => toggleObjectiveLink(cat.id, goalId)}
                onToggleStepObjective={(stepId, goalId) => toggleStepObjective(cat.id, stepId, goalId)}
                onCreateObjective={openGoalForm}
                onDetachObjective={detachObjective}
                tasks={tasksByCat[cat.id] || []}
                onCreateTask={(title) => createTaskInline(cat, title)}
                onToggleTask={toggleTaskDone}
                onEditTask={(tk) => setTaskModal({ cat, task: tk })}
                onDeleteTask={deleteTaskFromCard}
                onEdit={() => editCategory(cat)}
                onDelete={() => removeCategory(cat.id)} />
            ))}
            {Array.from({ length: Math.max(0, MAX_YEAR_GOALS - categories.length) }, (_, i) => (
              <EmptyGoalSlot key={`slot_${i}`} rank={categories.length + i + 1}
                onCreate={openNewCategory} />
            ))}
        </div>
      </div>

      {/* ─── Objectifs (la page Objectifs, absorbée ici) : ce sont eux qui
             mesurent l'avancement des trois objectifs de l'année. ─── */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <SectionHead>Objectifs</SectionHead>
        <GoalsPage embedded registerCreate={(fn) => { createGoalRef.current = fn; }} />
      </div>

      {categoryModal && (
        <CategoryModal initial={categoryModal} onSave={upsertCategory} onClose={closeCategory}
          onGoToObjectives={() => { closeCategory(); openGoalForm(); }}
          /* Les étapes ne vivent pas dans le formulaire (`form`) mais sur la
             catégorie enregistrée : elles se lisent et s'écrivent directement,
             sans passer par la sauvegarde débouncée du reste de la modale. */
          steps={readStepsRaw(categories.find(c => c.id === categoryModal.id))} />
      )}

      {taskModal && (
        <CreateTaskModal cat={taskModal.cat} task={taskModal.task} gcal={gcal}
          setTaskRpg={setTaskRpg} setTaskTimes={setTaskTimes}
          onClose={() => setTaskModal(null)}
          onGoToAgenda={() => { setTaskModal(null); setPage("agenda"); }} />
      )}

      {/* Repli mobile / tablette : les trois cartes sont denses, elles passent
          à deux colonnes puis à une seule plutôt que de se comprimer.
          Et la croix qui retire un objectif de sa carte : révélée au survol de
          l'objectif concerné (ou au focus clavier, sinon elle serait
          inatteignable sans souris). Le pointeur fin n'a pas de survol : là,
          elle reste visible.

          Même traitement pour le ✎ et la corbeille d'une carte : ce sont des
          actions rares — l'une ouvre une modale, l'autre détruit un objectif de
          l'année — et elles se tenaient en permanence à côté du titre, à demi
          effacées mais toujours là. Elles ne se montrent plus qu'une fois la
          carte survolée. Le `:focus-within` est ce qui les garde atteignables
          au clavier : sans lui, tabuler dessus déplacerait le focus sur un
          bouton invisible. */}
      <style>{`
        @media (max-width: 1180px) { .tao-rpg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
        @media (max-width: 760px)  { .tao-rpg-grid { grid-template-columns: 1fr !important; } }
        .tao-linked-goal-x { opacity: 0; transition: opacity var(--dur-fast, .12s) var(--ease-out, ease); }
        .tao-linked-goal:hover .tao-linked-goal-x,
        .tao-linked-goal-x:focus-visible { opacity: 1; }
        @media (hover: none) { .tao-linked-goal-x { opacity: 1; } }
        .tao-year-goal-actions { opacity: 0; transition: opacity var(--dur-fast, .12s) var(--ease-out, ease); }
        .tao-year-goal:hover .tao-year-goal-actions,
        .tao-year-goal-actions:focus-within { opacity: 1; }
        @media (hover: none) { .tao-year-goal-actions { opacity: 1; } }
      `}</style>
    </div>
  );
}

/* ---------- Briques de mise en page ----------
   Titre de section hors carte, et état d'une carte : la grammaire du bandeau
   de la fiche d'un compte, posée ici plutôt que dans `components/ui/da.jsx`,
   dont le `SectionTitle` sert encore des pages qui n'ont pas été portées. */

/** Titre de section en petites capitales grises. Un `h2`, comme le titre gras
 *  qu'il remplace : le plan de la page reste le même au lecteur d'écran. */
function SectionHead({ children }) {
  return <h2 style={{ ...CELL_TITLE, margin: 0 }}>{children}</h2>;
}

/** Un état, pas une pastille : un point de 6 px et son libellé gris. Le texte
 *  coloré qu'il remplace (« En retard » en rouge gras) criait plus fort que
 *  le pourcentage qu'il qualifie. Pas de couleur, pas de point : « Dans les
 *  temps » n'a rien à signaler. */
function StateBadge({ color, children }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.caption, color: T.textSub, whiteSpace: "nowrap" }}>
      {color && <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />}
      {children}
    </span>
  );
}

/* ---------- Carte d'un objectif de l'année ---------- */
// Une carte = l'un des trois combats de l'année. Elle répond à trois questions
// dans cet ordre : où j'en suis (avancement confronté au temps écoulé), ce que
// je vise (résultat + échéance, identité, modèle) et ce que je fais pour y
// arriver (objectifs chiffrés, tâches, habitudes).
/* Une bande de carte d'objectif de l'année : pleine largeur, le retrait de
   24 px des cellules de la fiche d'un compte, un filet au-dessus. Un filet en
   bordure et non en ombre (`SPLIT_CELL`) : la carte garde `overflow: visible`
   pour ses menus, et une ombre débordante dessinerait un trait hors de la
   carte au-dessus de la première bande. */
const GOAL_BAND = { padding: "16px 24px", borderTop: `1px solid ${HAIRLINE}` };

function YearGoalCard({ cat, rank, year, xp, habits, steps = [], stepsEnabled = true, stepsOpen = false, onToggleStepsOpen, today, linkedGoals = [], allObjectives = [], tasks = [], onAddStep, onMoveStep, onToggleStep, onRenameStep, onDeleteStep, onToggleObjective, onToggleStepObjective, onCreateObjective, onDetachObjective, onCreateTask, onToggleTask, onEditTask, onDeleteTask, onEdit, onDelete }) {
  const cl = categoryLevel(xp);
  /* Répartition des objectifs chiffrés de la carte : ceux rangés sous une étape
     (ils la mesurent) et les autres, qui restent des objectifs de la carte.
     Un objectif dont l'étape a été supprimée revient parmi les seconds plutôt
     que de disparaître avec elle. */
  const { goalsByStep, freeGoals, stepPcts } = useMemo(() => {
    const ids = new Set(steps.map(s => s.id));
    const byStep = {};
    const free = [];
    for (const g of linkedGoals) {
      if (g.rpgStep && ids.has(g.rpgStep)) (byStep[g.rpgStep] = byStep[g.rpgStep] || []).push(g);
      else free.push(g);
    }
    return {
      goalsByStep: byStep,
      freeGoals: free,
      stepPcts: groupGoalPctsByStep(linkedGoals.map(g => ({ rpgStep: g.rpgStep, pct: g.pct })), ids),
    };
  }, [linkedGoals, steps]);
  /* Avancement affiché : les deux mesures honnêtes de la carte, moyennées —
     les objectifs chiffrés rattachés ET les étapes franchies (cf.
     `cardProgress`). N'en compter qu'une affichait 0 % à quelqu'un qui pilote
     son année par jalons plutôt que par chiffres. Sans ni l'un ni l'autre, on
     retombe sur la progression de niveau (habitudes, tâches, discipline). */
  const progress = cardProgress({
    goalPcts: freeGoals.map(g => g.pct),
    steps,
    byStep: stepPcts,
    levelPct: cl.levelPct,
    today,
  });
  const measured = progress.source === "measured";
  const pct = progress.pct;
  const stepProg = stepsProgress(steps, today, stepPcts);
  const deadline = cat.deadline || yearDeadline(cat.year || year);
  const dLeft = daysUntil(deadline);
  /* Comparaison au calendrier — mais au calendrier DE CETTE CARTE : de sa
     création à son échéance, jamais depuis le 1er janvier. Un objectif défini
     en septembre était sinon comparé aux 70 % d'année déjà écoulés, donc
     « en retard » avant d'avoir commencé. Une carte héritée, dont l'id ne
     porte pas de date de naissance, repart du 1er janvier comme avant. */
  const catTime = categoryTimeProgress(cat, cat.year || year);
  const timePct = catTime.pct;
  const delta = pct - timePct;
  const status = pct >= 100
    ? { label: "Atteint", color: T.green }
    : delta >= 5 ? { label: "En avance", color: T.green }
    : delta <= -10 ? { label: "En retard", color: T.red }
    : { label: "Dans les temps", color: null };
  const [taskAddHov, setTaskAddHov] = useState(false);
  // Survol des blocs d'exécution : chaque bloc ne révèle son bouton d'ajout que
  // lorsque la souris est SUR LUI (de son titre à sa dernière ligne), et non au
  // survol de la carte entière — trois boutons visibles en permanence par carte
  // pesaient plus que les objectifs eux-mêmes.
  // Ajout de tâche INLINE : le bouton fait apparaître une ligne éditable vide
  // dans la carte (pas de modale). Enter/clic ailleurs → crée ; vide → annule.
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [taskErr, setTaskErr] = useState(null);
  const submittedRef = useRef(false);
  const openAdd = () => { submittedRef.current = false; setTaskErr(null); setNewTitle(""); setAdding(true); };
  const closeAdd = () => { setAdding(false); setNewTitle(""); setSavingTask(false); };
  const submitNewTask = async () => {
    if (submittedRef.current) return;          // évite le double-appel Enter + blur
    const name = newTitle.trim();
    if (!name) { closeAdd(); return; }
    submittedRef.current = true;
    setSavingTask(true); setTaskErr(null);
    try {
      await onCreateTask(name);
      closeAdd();
    } catch (e) {
      submittedRef.current = false;            // laisse réessayer
      setTaskErr(e?.message || "La tâche n'a pas pu être créée.");
      setSavingTask(false);
    }
  };
  return (
    <div className="tao-year-goal"
      /* `overflow: visible` contre le réglage par défaut de CARD : le menu
         « Ajouter un objectif » s'ouvre en position absolue sous son
         déclencheur et serait sinon coupé par le bord de la carte. */
      /* La carte est découpée en BANDES pleine largeur séparées d'un filet —
         la grammaire des cartes de la fiche d'un compte et du Daily flow :
         en-tête, avancement, modèle, étapes, objectifs, tâches, habitudes.
         Un simple écart de 16 px entre sept blocs ne disait pas où finissait
         l'un et où commençait l'autre ; le filet le dit sans ajouter de cadre.
         Les bandes portent le padding, la carte n'en a plus. */
      style={{ ...CARD, overflow: "visible", padding: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ ...GOAL_BAND, borderTop: "none", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {/* Vignette ronde : voile de la couleur de la carte sur le disque,
            glyphe dans cette même couleur — celle des pages Focus et Sport,
            tenue par `vignette` (lib/ui/color). */}
        <div style={{ width: 34, height: 34, borderRadius: "50%", ...vignetteStyle(cat.color), display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          {/* Aucune couleur passée ici : le glyphe hérite du `color` de la
              vignette (`currentColor`), donc une seule source de vérité. */}
          <CatIcon name={cat.icon} size={17} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Rang de l'objectif : il y en a trois, et celui-ci est le n°X. */}
          {/* Rang en titre de cellule, gris : la vignette porte déjà la
              couleur de la carte, la répéter ici en faisait deux signaux. */}
          <div style={CELL_TITLE}>Objectif {rank} · {year}</div>
          <div style={{ ...TYPE.callout, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>{cat.label}</div>
        </div>
        {/* Boutons modifier / supprimer : masqués, révélés au survol de la
            carte (règles dans le <style> de la page, comme la croix qui retire
            un objectif — le focus clavier et le tactile les rouvrent). */}
        <div className="tao-year-goal-actions" style={{ display: "flex", gap: 2, flexShrink: 0 }}>
          <button onClick={onEdit} title="Modifier" aria-label={`Modifier ${cat.label}`} style={iconBtnSm()}><Pencil size={14} strokeWidth={1.75} /></button>
          {onDelete && <button onClick={onDelete} title="Supprimer" aria-label={`Supprimer ${cat.label}`} style={iconBtnSm()}><Trash2 size={14} strokeWidth={1.75} /></button>}
        </div>
      </div>

      {/* Résultat visé : la phrase qui dit à quoi ressemble la victoire. */}
      {cat.outcome && (
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8, ...TYPE.body, lineHeight: 1.45, color: T.text }}>
          <Flag size={14} strokeWidth={1.9} color={cat.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{cat.outcome}</span>
        </div>
      )}
      </div>

      {/* Avancement de l'objectif, confronté au temps écoulé dans l'année.
          Le repère vertical sur la barre marque où l'on « devrait » en être. */}
      <div style={GOAL_BAND}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
          <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{pct}%</span>
          <StateBadge color={status.color}>{status.label}</StateBadge>
          <span style={{ marginLeft: "auto", ...TYPE.caption, ...TABULAR, color: T.textMut, flexShrink: 0 }}>
            {dLeft == null ? "" : dLeft >= 0 ? `J-${dLeft}` : `${-dLeft} j de retard`}
          </span>
        </div>
        <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
          aria-label={`${cat.label} : ${pct} % — ${status.label}`}
          style={{ position: "relative", height: 8, borderRadius: 999, background: T.accentBg, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: "100%", background: cat.color, borderRadius: 999, transition: "width var(--dur-slow) var(--ease-out)" }} />
          {/* Repère du calendrier : position du jour dans l'année. */}
          <div title={`${Math.round(timePct)} % du temps écoulé pour cet objectif`}
            style={{ position: "absolute", top: -1, bottom: -1, left: `${Math.min(100, Math.max(0, timePct))}%`, width: 2, background: T.text, opacity: 0.35, borderRadius: 999 }} />
        </div>
        {/* Ce qui compose le pourcentage, dit explicitement : sans cette ligne,
            un même chiffre pourrait venir des chiffres, des jalons ou du seul
            niveau, et ne voudrait plus rien dire. */}
        <div style={{ display: "flex", justifyContent: "space-between", ...TYPE.caption, color: T.textMut, marginTop: 6 }}>
          <span>
            {measured
              ? [
                  progress.hasGoals ? `${freeGoals.length} objectif${freeGoals.length > 1 ? "s" : ""}` : null,
                  progress.hasSteps ? `${stepProg.done}/${stepProg.total} étape${stepProg.total > 1 ? "s" : ""}` : null,
                ].filter(Boolean).join(" · ")
              : `Vers le niveau ${cl.level + 1}`}
          </span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>Niveau {cl.level} · {xp} XP</span>
        </div>
      </div>

      {/* Personne à qui je veux ressembler (modèle) — moins visible que
          l'objectif. Un filet au-dessus plutôt qu'un encart teinté et bordé :
          c'était une carte dans la carte, un cadre de plus pour une ligne. */}
      {cat.roleModel && (
        <div style={{ ...GOAL_BAND, display: "flex", alignItems: "flex-start", gap: 11 }}>
          <div style={{ width: 30, height: 30, borderRadius: 999, background: `color-mix(in srgb, ${cat.color} 8%, transparent)`, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <UserRound size={15} strokeWidth={1.75} color={cat.color} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ ...CELL_TITLE, marginBottom: 4 }}>Mon modèle</div>
            <div style={{ ...TYPE.body, fontWeight: 600, color: T.text }}>{cat.roleModel}</div>
            {cat.roleModelWhy && <div style={{ ...TYPE.caption, color: T.textSub, marginTop: 3, lineHeight: 1.45 }}>{cat.roleModelWhy}</div>}
          </div>
        </div>
      )}

      {/* Étapes — le chemin. Placées en tête des blocs d'EXÉCUTION (étapes,
          objectifs, tâches, habitudes), après ceux qui disent l'intention :
          c'est par où l'on passe qu'on répond à « où on va », avant de savoir
          ce qu'on mesure et ce qu'on fait aujourd'hui. Le bloc ne se montre
          qu'une fois des étapes posées (dans la modale ✎), et replié. */}
      {onToggleStep && (
        <div style={GOAL_BAND}>
        <StepsBlock cat={cat} steps={steps} enabled={stepsEnabled}
          open={stepsOpen} onOpenChange={onToggleStepsOpen} onAdd={onAddStep}
          onMove={onMoveStep} today={today}
          goalsByStep={goalsByStep} stepPcts={stepPcts}
          allObjectives={allObjectives} onToggleObjective={onToggleStepObjective}
          onCreateObjective={onCreateObjective}
          onToggle={onToggleStep} onRename={onRenameStep}
          onDelete={onDeleteStep} />
        </div>
      )}

      {/* Objectifs liés depuis la page « Objectifs » (rpgCategory). La progression
          se gère sur la page Objectifs ; ici elle donne l'XP au prorata. On peut
          créer un objectif directement (il devient un vrai objectif rattaché).
          Ceux qu'on a rangés sous une étape ne réapparaissent pas ici : ils sont
          affichés sur leur jalon, et les lister deux fois laisserait croire à
          deux objectifs distincts. */}
      <div style={GOAL_BAND}>
        <div style={{ ...CELL_TITLE, marginBottom: 10 }}>Objectifs</div>
        {freeGoals.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {freeGoals.map(g => {
              const reached = g.pct >= 100;
              const negative = g.rawPct < 0;
              return (
                <div key={g.id} className="tao-linked-goal">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.label}</span>
                    {!g.pctOnly && (
                      <span style={{ fontSize: 11, fontWeight: 700, color: reached ? T.green : T.textSub, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{fmtGoalVal(g.current, g.unit)} / {fmtGoalVal(g.target, g.unit)}</span>
                    )}
                    {onDetachObjective && (
                      /* Retrait : la croix ne se montre qu'au survol de SON
                         objectif (CSS ci-dessous). Une croix par objectif,
                         affichée en permanence, faisait de la liste un
                         formulaire de suppression. */
                      <button onClick={() => onDetachObjective(g.id)} title="Retirer de cette catégorie" aria-label={`Retirer « ${g.label} » de cette catégorie`}
                        className="tao-linked-goal-x"
                        style={{ ...iconBtnSm(), width: 18, height: 18, pointerEvents: "auto" }}>
                        <X size={12} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }} title={`+${g.xpGained} / ${g.xpFull} XP`}>
                    <div role="progressbar" aria-valuenow={Math.round(g.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.label} : ${Math.round(g.rawPct)}%`}
                      style={{ flex: 1, height: 6, borderRadius: 999, background: T.accentBg, overflow: "hidden" }}>
                      <div style={{ width: `${g.pct}%`, height: "100%", background: g.color || cat.color, borderRadius: 999, transition: "width var(--dur-slow) var(--ease-out)" }} />
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: negative ? T.red : reached ? T.green : T.textMut, fontVariantNumeric: "tabular-nums", flexShrink: 0, minWidth: 32, textAlign: "right" }}>{reached ? "100%" : `${Math.round(g.rawPct)}%`}</span>
                  </div>
                  {/* Sous-objectifs ++ (déposés dans cet objectif) : en dessous,
                      plus petits. Label et valeurs à CÔTÉ de la barre (une ligne). */}
                  {Array.isArray(g.subGoals) && g.subGoals.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 8, paddingLeft: 12 }}>
                      {g.subGoals.map(sg => {
                        const sgReached = sg.pct >= 100;
                        const sgNegative = sg.rawPct < 0;
                        return (
                          <div key={sg.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ flexShrink: 0, maxWidth: "42%", fontSize: 11, fontWeight: 600, color: T.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sg.label}</span>
                            <div role="progressbar" aria-valuenow={Math.round(sg.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${sg.label} : ${Math.round(sg.rawPct)}%`}
                              style={{ flex: 1, minWidth: 0, height: 4, borderRadius: 999, background: T.accentBg, overflow: "hidden" }}>
                              <div style={{ width: `${sg.pct}%`, height: "100%", background: sg.color || cat.color, borderRadius: 999, opacity: 0.75, transition: "width var(--dur-slow) var(--ease-out)" }} />
                            </div>
                            <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 700, color: sgNegative ? T.red : sgReached ? T.green : T.textMut, fontVariantNumeric: "tabular-nums" }}>
                              {sg.pctOnly ? `${Math.round(sg.rawPct)}%` : <>{fmtGoalVal(sg.current, sg.unit)} / {fmtGoalVal(sg.target, sg.unit)}</>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {onToggleObjective && (
          <div style={{ marginTop: freeGoals.length > 0 ? 10 : 0 }}>
            {/* Style échangé avec celui des tâches : l'objectif chiffré est ce
                qui MESURE la carte, il porte donc l'invitation pleine largeur ;
                la tâche du quotidien se contente d'un « + Ajouter » discret. */}
            <ObjectiveMultiSelect objectives={allObjectives} color={cat.color}
              onToggle={onToggleObjective} onCreate={onCreateObjective} />
          </div>
        )}
      </div>


      {/* Tâches liées au calendrier : créées ici, ce sont de vraies tâches de
          l'Agenda dont la complétion crédite l'XP de la carte. Cochables ici.
          Le titre reste affiché même sans tâche : c'est lui qui donne au bloc
          une zone à survoler pour faire apparaître son bouton d'ajout. */}
      {onCreateTask && (
        <div style={GOAL_BAND}>
          <div style={{ ...CELL_TITLE, marginBottom: 10 }}>Tâches</div>
          {(tasks.length > 0 || adding) && (
            <>
              <div style={{ display: "flex", flexDirection: "column", marginBottom: 10 }}>
                {tasks.map((tk) => (
                  <TaskRow key={tk.id} tk={tk} cat={cat}
                    onToggle={() => onToggleTask && onToggleTask(tk.id)}
                    onEdit={onEditTask ? () => onEditTask(tk) : null}
                    onDelete={onDeleteTask ? () => onDeleteTask(tk.id) : null} />
                ))}
                {/* Ligne d'ajout inline : petite tâche vide, cochage désactivé
                    tant qu'elle n'existe pas ; champ de titre auto-focus. */}
                {adding && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
                    <span style={{ width: 15, height: 15, borderRadius: "var(--radius-field)", flexShrink: 0, border: `1.5px solid ${T.border}`, background: T.white }} />
                    <input autoFocus value={newTitle} disabled={savingTask}
                      onChange={e => setNewTitle(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === "Enter") submitNewTask();
                        else if (e.key === "Escape") { submittedRef.current = true; closeAdd(); setTaskErr(null); }
                      }}
                      onBlur={submitNewTask}
                      placeholder="Nouvelle tâche…"
                      style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 12, color: T.text, fontFamily: "inherit", padding: 0 }} />
                  </div>
                )}
              </div>
            </>
          )}
          {taskErr && <div style={{ fontSize: 11, color: T.red, marginBottom: 8, lineHeight: 1.4 }}>{taskErr}</div>}
          {/* Lien discret « + Ajouter » dans tous les cas (le bouton pleine
              largeur est passé aux objectifs), masqué pendant la seule saisie
              inline. Il ne se montrait qu'au survol du bloc : une action qu'il
              faut survoler pour découvrir n'existe pas pour qui ne sait pas
              déjà qu'elle est là — et pas du tout au doigt. Le survol ne fait
              plus que l'appuyer (gris atténué → gris de texte). */}
          {!adding && (
            <button type="button" onClick={openAdd}
              onMouseEnter={() => setTaskAddHov(true)} onMouseLeave={() => setTaskAddHov(false)}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 4px", border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", fontSize:12, fontWeight: 500, color: taskAddHov ? T.textSub : T.textMut, opacity: taskAddHov ? 1 : 0.65, transition: "color .15s ease, opacity .15s ease" }}>
              <Plus size={13} strokeWidth={2} style={{ flexShrink: 0 }} />
              Ajouter
            </button>
          )}
        </div>
      )}

      {/* Habitudes rattachées */}
      <div style={GOAL_BAND}>
        <div style={{ ...CELL_TITLE, marginBottom: 8 }}>{habits.length} habitude{habits.length > 1 ? "s" : ""} rattachée{habits.length > 1 ? "s" : ""}</div>
        {habits.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {habits.slice(0, 6).map(h => (
              <span key={h.id} style={{ ...TYPE.caption, padding: "3px 9px", borderRadius: 999, background: DA_FIELD_BG, color: T.textSub, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.name}</span>
            ))}
            {habits.length > 6 && <span style={{ fontSize: 11, color: T.textMut, alignSelf: "center" }}>+{habits.length - 6}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Emplacement libre ---------- */
// Les trois places existent toujours : une place vide n'est pas un trou, c'est
// une invitation. On y propose quelques modèles pour démarrer en un clic.
function EmptyGoalSlot({ rank, onCreate }) {
  const [hover, setHover] = useState(false);
  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{ ...CARD, boxShadow: "none", background: "transparent", border: `1px dashed ${hover ? T.textMut : T.border}`, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 14, alignItems: "center", justifyContent: "center", textAlign: "center", minHeight: 220, transition: "border-color .15s ease" }}>
      <div style={{ width: 34, height: 34, borderRadius: "50%", background: T.accentBg, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
        <Flag size={16} strokeWidth={1.75} color={T.textMut} />
      </div>
      <div>
        <div style={{ ...TYPE.callout, fontWeight: 600, color: T.text }}>Objectif {rank}</div>
        <div style={{ ...TYPE.label, color: T.textMut, marginTop: 4, lineHeight: 1.45, maxWidth: 240 }}>
          {"Quel est le combat que tu veux gagner cette année ?"}
        </div>
      </div>
      <button type="button" onClick={() => onCreate()} style={{ ...btnPrimary(), padding: "8px 16px" }}>
        <Plus size={13} strokeWidth={1.75} /> Le définir
      </button>
      {/* Démarrage rapide : un modèle pose le nom, la couleur et l'intention. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "center" }}>
        {YEAR_GOAL_TEMPLATES.slice(0, 4).map(tpl => (
          <button key={tpl.label} type="button" onClick={() => onCreate(tpl)}
            style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, padding: "8px 16px", minHeight: 34, borderRadius: 999, background: T.white, border: `1px solid ${T.border}`, color: T.textSub, cursor: "pointer", fontFamily: "inherit" }}>
            <CatIcon name={tpl.icon} size={11} strokeWidth={1.9} color={tpl.color} />
            {tpl.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// Formate un jour "YYYY-MM-DD" en libellé court « 5 juil. » (fuseau local).
function fmtDayShort(day) {
  const [y, m, d] = String(day).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// Idem en libellé long « sam. 5 juillet » (déclencheur du sélecteur de date).
function fmtDayLong(day) {
  const [y, m, d] = String(day).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long" });
}

/* ---------- Frise de l'année ----------
   Les douze mois, le curseur du jour, et les jalons des trois objectifs à leur
   date. Un mois d'écart se lit ici en 8 % de largeur : la frise ne sert pas à
   pointer une date précise (les cartes le font), mais à voir la RÉPARTITION —
   trois jalons en janvier et douze en décembre, c'est une année qu'on ne tiendra
   pas, et c'est le genre de chose qu'aucun pourcentage ne dit.
   ------------------------------------------------------------------------ */
const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function YearTimeline({ year, yearPct, daysLeft, markers, today }) {
  const [hover, setHover] = useState(null);
  const late = markers.filter(m => !m.done && m.step.due < today).length;
  const done = markers.filter(m => m.done).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, ...TYPE.label, color: T.textSub }}>
        <span>
          {`${Math.round(yearPct)} % de l'année écoulée`}
          {markers.length > 0 && (
            <span style={{ color: T.textMut }}>
              {` · ${done}/${markers.length} étape${markers.length > 1 ? "s" : ""} franchie${done > 1 ? "s" : ""}`}
              {late > 0 && <span style={{ color: T.red, fontWeight: 600 }}>{` · ${late} en retard`}</span>}
            </span>
          )}
        </span>
        <span style={{ ...TABULAR, color: T.textMut }}>{daysLeft} jours restants</span>
      </div>

      {/* La piste : hauteur suffisante pour porter les pastilles sans les
          rogner, la barre de progression restant fine au centre. */}
      <div style={{ position: "relative", height: 18 }}
        onMouseLeave={() => setHover(null)}>
        <div role="progressbar" aria-valuenow={Math.round(yearPct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Année ${year} écoulée`}
          style={{ position: "absolute", top: 7, left: 0, right: 0, height: 4, borderRadius: 999, background: T.accentBg, overflow: "hidden" }}>
          <div style={{ width: `${yearPct}%`, height: "100%", background: T.brand, borderRadius: 999 }} />
        </div>

        {/* Séparateurs de mois, discrets : ils donnent l'échelle sans meubler. */}
        {Array.from({ length: 11 }, (_, i) => (
          <div key={`m${i}`} aria-hidden="true"
            style={{ position: "absolute", top: 6, height: 6, width: 1, left: `${((i + 1) / 12) * 100}%`, background: T.border }} />
        ))}

        {/* Un jalon = une pastille à sa date. Le survol nomme l'étape et son
            objectif : douze pastilles sur un rail ne se distinguent pas
            autrement, et un libellé permanent serait illisible. */}
        {markers.map(({ step, cat, left, done: stepDone }) => {
          const isLate = !stepDone && step.due < today;
          return (
            <button key={`${cat.id}_${step.id}`} type="button"
              onMouseEnter={() => setHover({ step, cat, left })}
              onFocus={() => setHover({ step, cat, left })}
              onBlur={() => setHover(null)}
              title={`${cat.label} — ${step.label} · ${fmtDayShort(step.due)}`}
              aria-label={`${cat.label} — ${step.label}, ${fmtDayShort(step.due)}${stepDone ? ", franchie" : isLate ? ", en retard" : ""}`}
              style={{
                position: "absolute", top: 4, left: `${left}%`, transform: "translateX(-50%)",
                width: 10, height: 10, borderRadius: "50%", padding: 0, cursor: "pointer",
                border: `1.5px solid ${isLate ? T.red : cat.color}`,
                background: stepDone ? cat.color : T.white,
                boxShadow: `0 0 0 2px ${T.white}`,
              }} />
          );
        })}
      </div>

      {/* Étiquettes des mois, sous la piste. */}
      <div aria-hidden="true" style={{ position: "relative", height: 12 }}>
        {MONTH_INITIALS.map((mi, i) => (
          <span key={`lbl${i}`}
            style={{ position: "absolute", left: `${((i + 0.5) / 12) * 100}%`, transform: "translateX(-50%)", ...TYPE.caption2, color: T.textMut }}>
            {mi}
          </span>
        ))}
      </div>

      {/* Détail du jalon survolé, à hauteur fixe pour que la page ne saute pas
          quand on parcourt la frise. */}
      <div style={{ minHeight: 16, ...TYPE.caption, color: T.textSub }}>
        {hover && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: hover.cat.color, boxShadow: dotRing(hover.cat.color), flexShrink: 0 }} />
            <span style={{ fontWeight: 600, color: T.text }}>{hover.step.label}</span>
            <span style={{ color: T.textMut }}>{hover.cat.label} · {fmtDayShort(hover.step.due)}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------- Étapes : la frise d'un objectif de l'année ----------
   Une étape est un JALON : daté, franchi ou non. Elle ne mesure rien (c'est le
   rôle des objectifs chiffrés) et ne vit pas à la journée (c'est celui des
   tâches) — elle dit par où l'on passe, et à quel moment de l'année.

   L'affichage est une frise verticale : une pastille par étape reliée par un
   trait, dans l'ordre chronologique. Les étapes franchies gardent leur place
   dans le temps plutôt que de descendre en bas de liste : c'est ce qui donne à
   voir le chemin parcouru en même temps que celui qui reste.
   ------------------------------------------------------------------------ */

/**
 * Le rail entre deux nœuds d'étape — ce qui dit qu'on lit une CHAÎNE.
 *
 * Sans lui, des tuiles séparées par du vide se lisent comme une liste de choses
 * indépendantes, alors qu'un jalon n'a de sens que par sa place dans un
 * parcours. C'était le seul avantage de l'ancienne frise verticale ; il revient
 * ici, sans le coût qui l'avait fait retirer — le trait ne traverse plus chaque
 * ligne, il occupe juste l'écart entre deux.
 *
 * Aligné sur la pastille : 12 px de marge intérieure de tuile, plus la moitié
 * d'une pastille de 13 px, moins la moitié de son épaisseur. Un raccord décalé
 * d'un pixel se voit sur une colonne de cinq.
 *
 * Il porte la couleur de la carte quand l'étape du DESSUS est franchie — la même
 * règle que le rail, pour que les deux racontent la même histoire : c'est le
 * chemin parcouru qui se colore, pas celui qui reste.
 */
/* Diamètre d'un nœud de la timeline des étapes, retrait vertical d'une
   ligne, et le trait du rail — centré sous le nœud (6 px de retrait gauche
   + la moitié d'un nœud − la moitié du trait). */
const STEP_NODE = 18;
const STEP_PAD_Y = 8;
const RAIL = { position: "absolute", left: 6 + 18 / 2 - 1, width: 2, borderRadius: 999, pointerEvents: "none" };

function StepLink({ done, color }) {
  return (
    <div aria-hidden="true" style={{
      /* Centré sous le nœud (6 px de retrait + la moitié d'un nœud − la
         moitié du trait) et assez long pour relier un nœud au suivant par-
         dessus les marges des deux lignes : un rail CONTINU, pas des tirets. */
      width: 1.5, height: 0, marginLeft: 6 + STEP_NODE / 2 - 0.75,
      borderRadius: 999,
      background: done ? color : T.border,
      opacity: done ? 0.55 : 1,
    }} />
  );
}

/* Exportée pour ses tests, comme le rail : c'est la pièce que l'on regarde
   le plus longtemps sur une carte, et son état ne se déduit d'aucune donnée
   nue — il naît de la combinaison mesure / franchi / retard. */
export function StepRow({ step, cat, status, today = "", goals = [], allObjectives = [], onToggleObjective, onCreateObjective, onToggle, onRename, onDelete, canDrag = false, dragging = false, offsetY = 0, overMode = null, onGrab, onNudge, railAbove = null, railBelow = null }) {
  const [hov, setHov] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(step.label);
  /* Une étape mesurée par des objectifs ne se coche plus à la main : elle vaut
     leur avancement, et se franchit quand ils sont tous atteints. Laisser la
     case cliquable permettrait de déclarer franchi un jalon que ses propres
     chiffres contredisent — et le clic suivant sur l'objectif l'annulerait. */
  const pcts = goals.map(g => g.pct);
  const measured = goals.length > 0;
  const done = isStepDone(step, pcts);
  const completion = Math.round(stepCompletion(step, pcts));
  /* Échéance affichée : la sienne s'il en porte une (cartes héritées), sinon
     celle de ses objectifs — la PLUS TARDIVE, puisque le jalon ne se franchit
     qu'une fois tous atteints. Prendre la plus proche daterait le jalon d'un
     jour où il reste du chemin. Depuis que la modale ne propose plus de dater
     une étape, c'est la seule date qu'un jalon mesuré puisse montrer, et un
     chemin sans date ne se pilote pas. */
  const goalDue = useMemo(() => {
    const dues = goals.map(g => g.deadline).filter(Boolean).sort();
    return dues.length > 0 ? dues[dues.length - 1] : null;
  }, [goals]);
  const due = step.due || goalDue;
  /* Le retard se recalcule ici : `status` ne connaît que `step.due`, et une
     échéance héritée des objectifs passerait donc pour à venir. */
  const dueLate = !done && Boolean(due) && Boolean(today) && due < today;

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== step.label) onRename(next);
    else setDraft(step.label);
  };

  /* Ranger les jalons à la main : le geste est PILOTÉ par le bloc, seul à
     connaître la position des tuiles voisines. La tuile ne fait qu'annoncer
     l'endroit où on l'attrape, et porter le décalage qu'on lui rend.

     Le glissé natif (`draggable`) a servi ici le temps d'une version, et c'est
     lui qui a été retiré : son image fantôme suit le curseur dans les DEUX
     directions, si bien qu'un jalon partait en diagonale hors de sa carte
     pendant qu'on cherchait sa place dans une liste qui, elle, n'a qu'un axe.
     Un déplacement en pointeur se contraint, lui, à la verticale. */
  const handleLabelKey = (e) => {
    /* Le même déplacement au clavier : le pointeur ne répond ni au clavier ni
       au doigt (le tactile garde le défilement de la page), et un ordre qu'on
       ne peut poser qu'à la souris n'est pas un ordre pour tout le monde.
       `Alt` parce que les flèches nues appartiennent au défilement. */
    if (!onNudge || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    onNudge(e.key === "ArrowUp" ? -1 : 1);
  };

  /* Ce que dit la ligne sous le nom : l'avancement d'un jalon mesuré, puis sa
     date — la sienne ou celle de ses objectifs. */
  const nodeBorder = done ? "none" : `2px solid ${dueLate || status === "late" ? T.red : measured && completion > 0 ? cat.color : T.border}`;
  const nodeBg = done
    ? cat.color
    : measured && completion > 0
      ? `conic-gradient(${cat.color} ${Math.min(100, completion)}%, ${T.white} 0)`
      : T.white;

  return (
    /* Une ÉTAPE DE TIMELINE et non plus une tuile : un nœud sur le rail à
       gauche, le texte à côté, sans cadre ni aplat. Les tuiles — encadrées
       puis pleines — faisaient une pile de rectangles là où l'on veut lire un
       chemin ; ici c'est le rail, continu d'un nœud à l'autre, qui porte la
       lecture. Seul le survol dessine un fond, le temps du geste. */
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      data-step-id={step.id}
      /* En édition, plus de prise : le geste emporterait le curseur avant qu'il
         ait pu se poser dans le mot qu'on vient corriger. */
      onPointerDown={canDrag && !editing ? onGrab : undefined}
      style={{
        position: "relative",
        borderRadius: 10,
        /* Franchie, l'étape passe à l'encre atténuée : elle reste lisible mais
           cède le premier plan à celles qui restent. */
        color: done ? T.textMut : T.text,
        /* Le trait de dépôt se pose en haut ou en bas de l'étape visée, selon
           la moitié survolée : il dit une place entre deux jalons. */
        boxShadow: overMode === "before" ? `inset 0 2px 0 0 ${T.blue}`
                 : overMode === "after" ? `inset 0 -2px 0 0 ${T.blue}`
                 : dragging ? `inset 0 0 0 1px ${HAIRLINE}, var(--elev-hover, 0 4px 12px rgba(0,0,0,.14))`
                 : "none",
        /* SEUL l'axe vertical : une liste de jalons n'a qu'une dimension. Le
           décalage est borné par le bloc aux deux bouts de la liste. */
        transform: dragging ? `translateY(${offsetY}px)` : "none",
        zIndex: dragging ? 2 : 0,
        background: dragging ? T.white : hov ? T.rowHighlight : "transparent",
        cursor: canDrag ? (dragging ? "grabbing" : "grab") : "default",
        transition: dragging ? "none" : "background .15s ease, box-shadow .15s ease",
      }}>
      {/* Le rail, dessiné PAR la ligne et non entre deux lignes : du haut de
          la ligne jusqu'au nœud (`railAbove`), puis du nœud jusqu'en bas
          (`railBelow`). Une ligne s'allonge quand elle porte une barre ou ses
          objectifs dépliés ; un raccord de hauteur fixe posé entre deux lignes
          se retrouvait alors coupé net sous le nœud. Ici le trait suit la
          hauteur réelle de chaque ligne — il est continu d'un bout à l'autre. */}
      {railAbove && !dragging && (
        <span aria-hidden style={{ ...RAIL, top: 0, height: STEP_PAD_Y + 2, background: railAbove }} />
      )}
      {railBelow && !dragging && (
        <span aria-hidden style={{ ...RAIL, top: STEP_PAD_Y + STEP_NODE - 2, bottom: 0, background: railBelow }} />
      )}
      <div style={{ position: "relative", display: "flex", alignItems: "flex-start", gap: 12, padding: `${STEP_PAD_Y}px 8px ${STEP_PAD_Y}px 6px` }}>
        {/* Le nœud du rail. Mesuré : il se remplit en camembert à
            l'avancement de ses objectifs et ne se coche pas à la main. Nu :
            c'est la case qu'on coche. */}
        {measured ? (
          <span role="img"
            aria-label={`${step.label} — ${done ? "franchie" : `${completion} %`}`}
            title={done
              ? "Franchie : tous ses objectifs sont atteints"
              : `${completion} % — se franchira quand ses objectifs seront atteints`}
            style={{
              position: "relative", zIndex: 1,
              width: STEP_NODE, height: STEP_NODE, borderRadius: "50%", flexShrink: 0, boxSizing: "border-box",
              border: nodeBorder, background: nodeBg, color: T.onSolid,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
            }}>
            {done && <Check size={11} strokeWidth={3.5} />}
          </span>
        ) : (
          <button type="button" onClick={onToggle}
            role="checkbox" aria-checked={step.done}
            aria-label={`${step.label} — ${step.done ? "franchie" : "à franchir"}`}
            title={step.done ? "Marquer à franchir" : "Marquer franchie"}
            style={{
              position: "relative", zIndex: 1,
              width: STEP_NODE, height: STEP_NODE, borderRadius: "50%", flexShrink: 0, padding: 0, cursor: "pointer", boxSizing: "border-box",
              border: nodeBorder, background: nodeBg, color: T.onSolid,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              transition: "background .12s ease, border-color .12s ease",
            }}>
            {step.done && <Check size={11} strokeWidth={3.5} />}
          </button>
        )}

        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: STEP_NODE }}>
            {editing ? (
              <input autoFocus value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") commit();
                  else if (e.key === "Escape") { setDraft(step.label); setEditing(false); }
                }}
                onBlur={commit}
                style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", ...TYPE.body, fontWeight: 500, color: T.text, fontFamily: "inherit", padding: 0 }} />
            ) : (
              <button type="button" data-step-label
                onClick={() => { setDraft(step.label); setEditing(true); }}
                onKeyDown={handleLabelKey}
                title={onNudge ? "Renommer l'étape — Alt + ↑ / ↓ pour la déplacer" : "Renommer l'étape"}
                style={{
                  flex: 1, minWidth: 0, textAlign: "left", border: "none", background: "transparent",
                  padding: 0, cursor: "text", fontFamily: "inherit", ...TYPE.body, fontWeight: 500,
                  color: "inherit", textDecoration: done ? "line-through" : "none",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                {step.label}
              </button>
            )}

            {/* La date au bout de la ligne du nom : c'est le « pour quand » du
                jalon, il se lit avec lui. Sous le nom, elle s'empilait avec le
                pourcentage et la barre — trois informations dans le même
                coin, où l'œil ne savait plus laquelle lire. */}
            {due && (
              <span
                title={step.due
                  ? undefined
                  : "Échéance de ses objectifs — le jalon se franchit quand ils sont tous atteints"}
                style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0, ...TYPE.caption, ...TABULAR, color: dueLate ? T.red : T.textMut }}>
                {fmtDayShort(due)}
                {dueLate && " · retard"}
              </span>
            )}

            {/* Deux affordances qui s'excluent : tant qu'aucun objectif ne
                mesure l'étape, c'est le bouton d'ajout ; dès qu'il y en a,
                c'est leur compte, qui ouvre. */}
            {measured ? (
              <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
                title={open ? "Replier les objectifs" : "Voir les objectifs de cette étape"}
                aria-label={`${open ? "Replier" : "Voir"} les objectifs de l'étape ${step.label}`}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0, padding: "2px 4px",
                  border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit",
                  ...TYPE.caption, ...TABULAR, color: T.textMut, borderRadius: 6,
                }}>
                {goals.length}
                <ChevronRight size={12} strokeWidth={2.5}
                  style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform var(--dur-fast, .12s) var(--ease-out, ease)" }} />
              </button>
            ) : onToggleObjective ? (
              <ObjectiveMultiSelect objectives={allObjectives}
                color={cat.color} onToggle={onToggleObjective} onCreate={onCreateObjective}
                compact label={null} title={`Rattacher un objectif à l'étape ${step.label}`} />
            ) : null}

            {onDelete && (
              <button onClick={onDelete} title="Supprimer l'étape" aria-label={`Supprimer l'étape ${step.label}`}
                style={{ ...iconBtnSm(), width: 20, height: 20, flexShrink: 0, opacity: hov ? 1 : 0, transition: "opacity .15s ease" }}>
                <Trash2 size={12} strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* Sous le nom, une seule chose : l'avancement d'un jalon MESURÉ et
              pas encore franchi — la barre, et son pourcentage au bout. Sans
              objectif, elle n'aurait que 0 ou 100 à montrer, ce que le nœud
              dit déjà. */}
          {measured && !done && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <div style={{ flex: "0 1 180px", height: 3, borderRadius: 999, overflow: "hidden", background: `color-mix(in srgb, ${cat.color} 14%, transparent)` }}>
                <div style={{
                  width: `${Math.min(100, completion)}%`, height: "100%", background: cat.color, borderRadius: 999,
                  transition: "width var(--dur-slow) var(--ease-out)",
                }} />
              </div>
              <span style={{ flexShrink: 0, ...TYPE.caption, ...TABULAR, color: T.textSub }}>
                {completion} %
              </span>
            </div>
          )}

          {/* Objectifs chiffrés qui mesurent ce jalon : repliés — le nœud et le
              pourcentage disent déjà le total, on ouvre pour AGIR. */}
          {measured && open && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 6 }}>
              {goals.map(g => {
                const reached = g.pct >= 100;
                const negative = g.rawPct < 0;
                return (
                  <div key={g.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ flexShrink: 0, maxWidth: "40%", ...TYPE.caption, fontWeight: 500, color: T.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.label}</span>
                    <div role="progressbar" aria-valuenow={Math.round(g.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.label} : ${Math.round(g.rawPct)} %`}
                      style={{ flex: 1, minWidth: 0, height: 4, borderRadius: 999, background: DA_FIELD_BG, overflow: "hidden" }}>
                      <div style={{ width: `${g.pct}%`, height: "100%", background: g.color || cat.color, borderRadius: 999, opacity: 0.85, transition: "width var(--dur-slow) var(--ease-out)" }} />
                    </div>
                    <span style={{ flexShrink: 0, ...TYPE.caption, ...TABULAR, fontWeight: 600, color: negative ? T.red : reached ? T.green : T.textMut }}>
                      {g.pctOnly ? `${Math.round(g.rawPct)}%` : <>{fmtGoalVal(g.current, g.unit)} / {fmtGoalVal(g.target, g.unit)}</>}
                    </span>
                    {g.deadline && (
                      <span title={`Échéance : ${fmtDayLong(g.deadline)}`}
                        style={{ flexShrink: 0, ...TYPE.caption, ...TABULAR, color: !reached && today && g.deadline < today ? T.red : T.textMut }}>
                        {fmtDayShort(g.deadline)}
                      </span>
                    )}
                    {onToggleObjective && (
                      <button onClick={() => onToggleObjective(g.id)}
                        title="Retirer de cette étape (l'objectif reste sur la carte)"
                        aria-label={`Retirer « ${g.label} » de l'étape ${step.label}`}
                        style={{ ...iconBtnSm(), width: 16, height: 16, flexShrink: 0 }}>
                        <X size={10} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                );
              })}
              {onToggleObjective && (
                <ObjectiveMultiSelect objectives={allObjectives}
                  color={cat.color} onToggle={onToggleObjective} onCreate={onCreateObjective}
                  compact label="Objectif" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* Diamètre d'un jalon de la frise, et le trait qui les relie. */
const FRISE_DOT = 16;
const FRISE_LINK = {
  position: "absolute", top: FRISE_DOT / 2 - 1, height: 2, borderRadius: 999,
  transition: "background var(--dur-base) var(--ease-out)",
};

/**
 * La frise des étapes : le parcours de l'objectif de l'année d'un coup d'œil,
 * de gauche à droite, toujours visible — là où la liste, repliée par défaut,
 * ne disait que « 2/4 ».
 *
 * La même grammaire que la chaîne du Daily flow sur le tableau de bord : des
 * ronds reliés par un trait qui se colore jusqu'au dernier jalon franchi.
 * C'est le chemin PARCOURU qui prend la couleur de la carte, pas celui qui
 * reste. Sous chaque rond, son nom et ce qu'il en reste — « Fait », un
 * pourcentage, une date.
 *
 * Un clic sur un rond déplie la liste détaillée en dessous : la frise sert à
 * LIRE le parcours, la liste à le modifier (renommer, ranger, rattacher).
 * Au-delà de ce que la carte peut tenir, la frise défile plutôt que de serrer
 * les noms jusqu'à l'illisible.
 */
function StepsFrise({ steps, cat, today, stepPcts = {}, goalsByStep = {}, onPick }) {
  const states = steps.map((s) => {
    const pcts = goalPctsOf(stepPcts, s.id);
    const done = isStepDone(s, pcts);
    const completion = Math.round(stepCompletion(s, pcts));
    const goals = goalsByStep[s.id] || [];
    const dues = goals.map((g) => g.deadline).filter(Boolean).sort();
    const due = s.due || (dues.length ? dues[dues.length - 1] : null);
    const late = !done && Boolean(due) && Boolean(today) && due < today;
    return { s, done, completion, measured: goals.length > 0, due, late };
  });

  return (
    /* Plusieurs rangées plutôt qu'un défilement : la barre de défilement se
       posait sur les pourcentages, et faire glisser une frise de côté pour
       lire la fin du parcours cachait justement ce qu'on venait voir. Au bout
       d'une rangée, le trait file jusqu'au bord et reprend au début de la
       suivante — le chemin continue à la ligne, comme une phrase. */
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", rowGap: 16, paddingTop: 2 }}>
        {states.map(({ s, done, completion, measured, due, late }, i) => {
          const prevDone = i > 0 && states[i - 1].done;
          const partial = !done && measured && completion > 0;
          const status = done ? "Fait" : partial ? `${completion} %` : due ? fmtDayShort(due) : "—";
          return (
            <button key={s.id} type="button" onClick={onPick}
              aria-label={`${s.label} : ${done ? "franchie" : late ? `en retard, ${status}` : status}`}
              title={s.label}
              style={{
                minWidth: 0, position: "relative",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                padding: "0 4px", border: "none", background: "transparent",
                cursor: "pointer", fontFamily: "inherit",
              }}>
              {/* Le trait est coupé en deux moitiés, une par colonne, et
                  s'arrête au bord du rond. La moitié gauche se colore si le
                  jalon d'avant est franchi, la droite si celui-ci l'est. */}
              {i > 0 && <span aria-hidden style={{ ...FRISE_LINK, left: 0, right: `calc(50% + ${FRISE_DOT / 2 + 3}px)`, background: prevDone ? cat.color : HAIRLINE }} />}
              {i < states.length - 1 && <span aria-hidden style={{ ...FRISE_LINK, left: `calc(50% + ${FRISE_DOT / 2 + 3}px)`, right: 0, background: done ? cat.color : HAIRLINE }} />}

              {/* Le rond : plein et coché une fois franchi, en camembert quand
                  ses objectifs l'ont entamé, vide sinon — cerclé de rouge en
                  retard. */}
              <span aria-hidden style={{
                width: FRISE_DOT, height: FRISE_DOT, borderRadius: "50%", flexShrink: 0, boxSizing: "border-box",
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                background: done
                  ? cat.color
                  : partial
                    ? `conic-gradient(${cat.color} ${Math.min(100, completion)}%, ${T.white} 0)`
                    : T.white,
                border: done ? "none" : `2px solid ${late ? T.red : partial ? cat.color : T.border}`,
                color: T.onSolid,
              }}>
                {done && <Check size={10} strokeWidth={3.5} />}
              </span>

              <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minWidth: 0, maxWidth: "100%" }}>
                <span style={{
                  ...TYPE.caption, fontWeight: 500, color: done ? T.textSub : T.text,
                  maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>{s.label}</span>
                <span style={{
                  ...TYPE.caption2, ...TABULAR,
                  color: late ? T.red : done ? cat.color : T.textMut,
                  display: "inline-flex", alignItems: "center", gap: 3, whiteSpace: "nowrap",
                }}>
                  {done && <Check size={10} strokeWidth={3} aria-hidden />}
                  {status}
                </span>
              </span>
            </button>
          );
        })}
    </div>
  );
}

/**
 * Bloc « Étapes » d'une carte : un en-tête, et la liste qu'on déplie.
 *
 * REPLIÉ par défaut, et pour une raison qui n'a pas bougé : trois cartes qui
 * déplient chacune leur liste repoussent hors de l'écran les objectifs chiffrés,
 * c'est-à-dire ce que la carte MESURE. L'en-tête dit l'essentiel sans ouvrir —
 * combien de jalons franchis, combien en retard.
 *
 * Un rail horizontal a résumé le parcours au-dessus de cet en-tête, le temps
 * d'une version. Il faisait double emploi avec les raccords qui relient déjà
 * les tuiles entre elles : deux dessins du même chemin, l'un miniature et
 * l'autre à l'échelle, sur une carte d'un tiers de largeur.
 *
 * Aucune saisie ici : une étape se POSE dans la modale de modification de la
 * carte (le ✎ de l'en-tête), avec le reste de ce qui définit l'objectif de
 * l'année. La carte, elle, sert à le PARCOURIR — cocher un jalon, y rattacher
 * un objectif.
 */
export function StepsBlock({ cat, steps, enabled = true, open: openProp, onOpenChange, onAdd, onMove, today, goalsByStep = {}, stepPcts = {}, allObjectives = [], onToggleObjective, onCreateObjective, onToggle, onRename, onDelete }) {
  /* Le pli est PILOTÉ quand la carte sait le retenir (`onOpenChange`), local
     sinon : le bloc se monte aussi hors de la page — tests, écrans à venir — et
     il doit s'ouvrir même quand personne n'écoute. */
  const [openLocal, setOpenLocal] = useState(false);
  const open = onOpenChange ? openProp === true : openLocal;
  const setOpen = (next) => {
    const value = typeof next === "function" ? next(open) : next;
    if (onOpenChange) onOpenChange(value);
    else setOpenLocal(value);
  };
  const [hov, setHov] = useState(false);

  /* ── Ranger les jalons à la main ─────────────────────────────────────────
     L'ordre chronologique ne décide plus de tout : les étapes ne se datent plus
     à la saisie, et une liste de jalons non datés restait figée dans l'ordre où
     on les avait tapés — impossible d'intercaler un passage oublié entre le
     deuxième et le troisième.

     Le geste vit ICI, et non dans la tuile : la tuile tirée et la tuile visée
     sont deux composants différents, et seule la liste connaît leurs positions.
     Elle les mesure UNE FOIS, au moment où l'on attrape — les voisines ne
     bougeant pas pendant le geste, remesurer à chaque mouvement ne dirait rien
     de plus et ferait travailler la mise en page à chaque pixel. */
  const listRef = useRef(null);
  const [drag, setDrag] = useState(null);
  /* Le clic qui suit le relâchement ouvrirait le renommage de la tuile qu'on
     vient de poser. On l'avale — depuis la liste elle-même et non par un
     guetteur posé sur la fenêtre : un geste terminé hors de la fenêtre ne
     produit aucun clic, et le guetteur survivait alors au démontage du bloc
     pour avaler le premier clic de la page suivante. */
  const justDragged = useRef(false);

  const grab = (stepId) => (e) => {
    justDragged.current = false;
    if (!onMove) return;
    /* Le doigt garde le défilement de la page : le retenir demanderait de
       geler le `touch-action` de chaque tuile, et l'on ne pourrait plus faire
       défiler la page en la prenant par ses jalons. Le clavier (Alt + flèches)
       reste le chemin de ceux qui n'ont pas de souris. */
    if (e.pointerType === "touch") return;
    if (typeof e.button === "number" && e.button !== 0) return;
    /* On attrape la tuile par ses zones neutres ET par son libellé — un clic
       sans déplacement continue de le renommer. Pas par la case à cocher ni la
       corbeille : on ne déplace pas un jalon en tirant sur ses commandes. */
    const ctrl = e.target.closest?.("button, input, a, select, textarea");
    if (ctrl && !ctrl.hasAttribute("data-step-label")) return;

    const host = listRef.current;
    if (!host) return;
    const rects = [...host.querySelectorAll("[data-step-id]")].map((n) => {
      const r = n.getBoundingClientRect();
      return { id: n.getAttribute("data-step-id"), top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2 };
    });
    const self = rects.find((r) => r.id === stepId);
    if (!self || rects.length < 2) return;

    const g = {
      startY: e.clientY, started: false, target: null,
      // Bornes : la tuile ne quitte pas la liste. On déplace un jalon DANS le
      // chemin, et une tuile lâchée au-dessus du titre n'aurait aucune place.
      min: rects[0].top - self.top,
      max: rects[rects.length - 1].bottom - self.bottom,
      others: rects.filter((r) => r.id !== stepId),
    };

    const move = (ev) => {
      const raw = ev.clientY - g.startY;
      // Un clic n'est pas un glissé : sous ce seuil, le libellé garde son clic.
      if (!g.started && Math.abs(raw) < 4) return;
      g.started = true;
      const dy = Math.max(g.min, Math.min(g.max, raw));
      /* La place se compte, elle ne se cherche pas : le nombre de voisines
         DÉPASSÉES EST le rang d'arrivée. Chercher la tuile survolée laissait
         des trous — entre deux tuiles, le curseur ne survole plus rien et
         l'indicateur disparaissait.

         Dépassée = sa moitié franchie par le BORD D'ATTAQUE de la tuile tenue :
         son bas quand on descend, son haut quand on remonte. Comparer les deux
         centres suffisait tant qu'on ne touchait pas les bouts — mais tiré à
         fond vers le bas, le décalage est borné pile quand les deux centres
         coïncident, et la dernière place restait inatteignable. */
      const lead = dy > 0 ? self.bottom + dy : self.top + dy;
      const passed = g.others.filter((r) => r.mid < lead).length;
      g.target = passed === 0
        ? { id: g.others[0].id, mode: "before" }
        : { id: g.others[passed - 1].id, mode: "after" };
      setDrag({ id: stepId, dy, overId: g.target.id, mode: g.target.mode });
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (g.started) {
        justDragged.current = true;
        if (g.target) onMove(stepId, g.target.id, g.target.mode);
      }
      setDrag(null);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const ordered = useMemo(() => sortSteps(steps), [steps]);
  const prog = stepsProgress(steps, today, stepPcts);

  /* Éteintes, les étapes disparaissent de la carte (l'interrupteur est dans la
     modale ✎). Allumées mais vides, le bloc s'affiche quand même : sans lui, il
     n'y aurait plus nulle part où poser le premier jalon. */
  if (!enabled) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", padding: 0, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
        <ChevronRight size={12} strokeWidth={2.5} color={T.textMut}
          style={{ flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform var(--dur-fast, .12s) var(--ease-out, ease)" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: hov ? T.textSub : T.textMut, transition: "color .15s ease" }}>Étapes</span>
        <span style={{ fontSize: 11, color: T.textMut, fontVariantNumeric: "tabular-nums" }}>
          {prog.done}/{prog.total}
        </span>
        {/* Le retard est la seule alerte de ce bloc : une étape dépassée et
            toujours ouverte est précisément ce qu'on vient chercher ici — elle
            doit donc rester lisible SANS déplier. */}
        {prog.late > 0 && (
          <span style={{ fontSize: 11, fontWeight: 600, color: T.red }}>
            {prog.late} en retard
          </span>
        )}
      </button>

      {/* Repliée, la frise résume ; dépliée, la liste détaille — les deux à
          la fois diraient deux fois chaque nom de jalon. */}
      {!open && ordered.length > 0 && (
        <StepsFrise steps={ordered} cat={cat} today={today}
          stepPcts={stepPcts} goalsByStep={goalsByStep}
          onPick={() => setOpen(true)} />
      )}

      {open && (
        /* Aucun écart entre les tuiles : c'est le RACCORD qui l'occupe, et il
           doit toucher les deux qu'il relie — un trait suspendu entre deux
           marges ne relierait rien. */
        <div ref={listRef}
          onClickCapture={(e) => {
            if (!justDragged.current) return;
            justDragged.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
          /* Sans cela, tirer une tuile surligne le texte des voisines : le
             geste part d'un libellé, et le navigateur y voit une sélection. */
          style={{ display: "flex", flexDirection: "column", gap: 0, margin: "0 -6px", userSelect: drag ? "none" : "auto" }}>
          {ordered.length === 0 && (
            <div style={{ fontSize: 11, color: T.textMut, marginBottom: 2 }}>{"Aucun jalon pour l'instant."}</div>
          )}
          {ordered.map((s, i) => (
            <React.Fragment key={s.id}>
              <StepRow step={s} cat={cat} today={today}
                status={stepStatus(s, today, goalPctsOf(stepPcts, s.id))}
                goals={goalsByStep[s.id] || []}
                allObjectives={allObjectives}
                onToggleObjective={onToggleObjective ? (goalId) => onToggleObjective(s.id, goalId) : null}
                onCreateObjective={onCreateObjective}
                onToggle={() => onToggle(s.id)}
                onRename={(label) => onRename(s.id, label)}
                onDelete={() => onDelete(s.id)}
                canDrag={Boolean(onMove)}
                dragging={drag?.id === s.id}
                offsetY={drag?.id === s.id ? drag.dy : 0}
                overMode={drag && drag.id !== s.id && drag.overId === s.id ? drag.mode : null}
                onGrab={grab(s.id)}
                /* Le rail prend la couleur de la carte sur le chemin
                   PARCOURU : au-dessus d'un nœud si le jalon d'avant est
                   franchi, en dessous s'il l'est lui-même. */
                railAbove={i > 0 ? (isStepDone(ordered[i - 1], goalPctsOf(stepPcts, ordered[i - 1].id)) ? cat.color : T.border) : null}
                railBelow={i < ordered.length - 1 ? (isStepDone(s, goalPctsOf(stepPcts, s.id)) ? cat.color : T.border) : null}
                /* Le voisin se calcule ici, où la liste ordonnée existe : une
                   tuile ne connaît ni son rang ni celui d'à côté. */
                onNudge={onMove ? (dir) => {
                  const target = ordered[i + dir];
                  if (target) onMove(s.id, target.id, dir < 0 ? "before" : "after");
                } : null} />
              {i < ordered.length - 1 && (
                <StepLink done={isStepDone(s, goalPctsOf(stepPcts, s.id))} color={cat.color} />
              )}
            </React.Fragment>
          ))}
          {/* L'ajout n'est pas un jalon : il se détache de la chaîne au lieu de
              la prolonger, sinon le raccord semblerait mener à lui. */}
          {onAdd && <div style={{ marginTop: 8 }}><StepAddRow onAdd={onAdd} color={cat.color} /></div>}
        </div>
      )}
    </div>
  );
}

// Ligne d'une tâche de carte : case à cocher (complétion → XP), titre, date, et
// actions modifier / supprimer révélées au survol de la ligne.
function TaskRow({ tk, cat, onToggle, onEdit, onDelete }) {
  const [hov, setHov] = useState(false);
  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
      <button onClick={onToggle} title={tk.done ? "Marquer à faire" : "Marquer terminée"}
        role="checkbox" aria-checked={tk.done} aria-label={`${tk.title} — ${tk.done ? "terminée" : "à faire"}`}
        style={{ width: 15, height: 15, borderRadius: "var(--radius-field)", flexShrink: 0, border: `1.5px solid ${tk.done ? deepen(cat.color) : T.border}`, background: tk.done ? deepen(cat.color) : T.white, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }}>
        {tk.done && <Check size={10} strokeWidth={3} />}
      </button>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: tk.done ? T.textMut : T.text, textDecoration: tk.done ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tk.title}</span>
      {/* Date cliquable : ouvre la modale d'édition (choix/modification de la date
          via le mini-calendrier). Sans date, un « Dater » discret apparaît au survol. */}
      {onEdit ? (
        <button type="button" onClick={onEdit} title={tk.day ? "Modifier la date" : "Ajouter une date"}
          style={{ display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", padding: "2px 5px", borderRadius: 6, fontSize:10, fontWeight: 500, fontVariantNumeric: "tabular-nums", color: tk.day ? T.textMut : T.blue, opacity: tk.day ? 1 : (hov ? 1 : 0), transition: "opacity .15s ease, background .12s ease" }}
          onMouseEnter={e => { e.currentTarget.style.background = T.accentBg; }}
          onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}>
          <CalendarClock size={11} strokeWidth={2} />
          {tk.day ? (tk.startTime ? `${fmtDayShort(tk.day)} · ${tk.startTime}` : fmtDayShort(tk.day)) : "Dater"}
        </button>
      ) : (
        tk.day && <span style={{ fontSize: 10, color: T.textMut, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{tk.startTime ? `${fmtDayShort(tk.day)} · ${tk.startTime}` : fmtDayShort(tk.day)}</span>
      )}
      {onDelete && (
        <div style={{ display: "flex", gap: 2, flexShrink: 0, opacity: hov ? 1 : 0.5, pointerEvents: "auto", transition: "opacity .15s ease" }}>
          <button onClick={onDelete} title="Supprimer" aria-label={`Supprimer la tâche ${tk.title}`} style={iconBtnSm()}><Trash2 size={12} strokeWidth={1.75} /></button>
        </div>
      )}
    </div>
  );
}

/**
 * Menu déroulant d'ajout d'objectifs à une carte ou à l'un de ses jalons.
 *
 * Il ne liste que les objectifs ENCORE LIBRES : ni rattachés à une carte, ni
 * rangés sous une étape. Un objectif ne mesure qu'une chose à la fois — le
 * proposer une deuxième fois, fût-ce en le signalant « rattaché ailleurs »,
 * invitait à le voler à la carte qui le porte, et faisait défiler une liste
 * d'entrées que rien ne permettait de choisir.
 *
 * Le détacher se fait donc là où il s'affiche : la croix de sa ligne, sur la
 * carte ou sur son jalon. Il réapparaît alors ici.
 *
 * Ferme au clic dehors. Dernière entrée : créer un objectif (page Objectifs).
 */
function ObjectiveMultiSelect({ objectives, color, onToggle, onCreate, onOpenChange, compact = false, label = "Ajouter", title }) {
  const [open, setOpen] = useState(false);
  const [hov, setHov] = useState(false);
  // Focus clavier : il révèle le déclencheur comme le survol du bloc le fait,
  // sinon un bouton masqué serait inatteignable au clavier.
  const ref = useRef(null);
  // Fermeture au clic extérieur : déléguée au Popover, dont le panneau est
  // portalisé et n'appartient donc plus à `ref`.
  const close = React.useCallback(() => setOpen(false), []);
  // Le parent peut avoir besoin de savoir que le menu est ouvert — celui d'une
  // étape ne s'affiche qu'au survol et se démonterait sous le curseur.
  useEffect(() => { if (onOpenChange) onOpenChange(open); }, [open, onOpenChange]);
  /* Deux déclencheurs, selon la place qu'occupe le sélecteur :
     • compact (sur une étape) — lien discret « + Objectif », qui ne s'illumine
       qu'au survol ou à l'ouverture. Sans `label`, il se réduit au seul « + » :
       sur la LIGNE d'un jalon, le mot « Objectif » prenait soixante pixels de
       largeur en permanence, pris à un libellé d'étape déjà coupé par
       l'ellipse — le moyen d'ajouter mangeait ce qu'on venait lire. Le sens
       passe alors par `title` / `aria-label`, jamais perdu ;
     • pleine largeur (sur la carte) — l'invitation forte, TOUJOURS visible.
       Elle ne se montrait qu'au survol de la zone des objectifs : au doigt il
       n'y a pas de survol, et à la souris il fallait deviner qu'il y avait
       quelque chose à survoler pour trouver l'action principale de la carte.
       Son aplat à la couleur de la carte est PERMANENT — survolé ou non, et
       que la carte porte déjà des objectifs ou aucun : c'est ce fond qui le
       fait lire comme un bouton sans avoir à le border. Le survol ne fait que
       l'appuyer. */
  /* `rpgCategory` = rattaché à une carte, `rpgStep` = rangé sous un jalon. Un
     objectif qui porte l'un ou l'autre est déjà pris, ici comme ailleurs. */
  const free = useMemo(() => objectives.filter(g => !g.rpgCategory && !g.rpgStep), [objectives]);
  return (
    <div ref={ref} style={{ position: "relative", fontFamily: "var(--font-sans)" }}>
      {compact ? (
        <button type="button" onClick={() => setOpen(o => !o)}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          title={title || (label ? undefined : "Rattacher un objectif")}
          aria-label={title || label || "Rattacher un objectif"}
          style={{ display: "inline-flex", alignItems: "center", flexShrink: 0, gap: label ? 5 : 0, padding: label ? "3px 4px" : 3, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", fontSize:12, fontWeight: 500, color: (open || hov) ? T.textSub : T.textMut, opacity: (open || hov) ? 1 : 0.65, transition: "color .15s ease, opacity .15s ease" }}>
          <Plus size={13} strokeWidth={2} style={{ flexShrink: 0, transform: open ? "rotate(45deg)" : "none", transition: "transform .15s ease" }} />
          {label}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(o => !o)}
          style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "1px solid transparent", background: `color-mix(in srgb, ${color} 5%, transparent)`, color, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", transition: "background .12s ease" }}
          onMouseEnter={e => { e.currentTarget.style.background = `color-mix(in srgb, ${color} 10%, transparent)`; }}
          onMouseLeave={e => { e.currentTarget.style.background = `color-mix(in srgb, ${color} 5%, transparent)`; }}>
          <Plus size={14} strokeWidth={2} style={{ flexShrink: 0, transform: open ? "rotate(45deg)" : "none", transition: "transform .15s ease" }} />
          Ajouter un objectif
        </button>
      )}
      <Popover
        anchorRef={ref}
        open={open}
        onClose={close}
        gap={4}
        matchAnchorWidth
        minWidth={220}
        maxHeight={260}
        style={{ background: T.white, border: "none", borderRadius: "var(--radius-card)", padding: 6, boxShadow: "var(--elev-overlay)" }}
      >
        <>
          {free.map(g => (
            /* Pas de case à cocher : rien n'est jamais coché dans cette liste,
               puisqu'un objectif la quitte dès qu'on le prend. La pastille dit
               en revanche de quel domaine il vient — même code couleur que sa
               barre de progression. */
            <button key={g.id} type="button" onClick={() => onToggle(g.id)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", border: "none", borderRadius: "var(--radius-card)", background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
              onMouseEnter={e => { e.currentTarget.style.background = T.bg; }}
              onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", flexShrink: 0, marginLeft: 4, marginRight: 4, background: goalCategoryOf(g).color, boxShadow: dotRing(goalCategoryOf(g).color) }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.label || "Objectif"}</span>
            </button>
          ))}
          {/* Liste vide : le menu s'ouvrirait sur le seul « Créer un objectif »,
              et on croirait n'en avoir aucun. On dit plutôt pourquoi. */}
          {free.length === 0 && (
            <div style={{ padding: "8px 10px", fontSize: 12, color: T.textMut }}>
              {objectives.length === 0 ? "Aucun objectif pour l'instant." : "Tous vos objectifs sont déjà rattachés."}
            </div>
          )}
          {onCreate && (
            <button type="button" onClick={() => { setOpen(false); onCreate(); }}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", marginTop: 4, borderTop: `1px solid ${T.border}`, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left", color: T.textSub, fontSize:12, fontWeight: 500}}>
              <Plus size={14} strokeWidth={2} /> Créer un objectif
            </button>
          )}
        </>
      </Popover>
    </div>
  );
}


/* ---------- Modales ---------- */
/* Formulaire d'un objectif de l'année (création ou édition). Enregistrement
   automatique à chaque frappe : pas de bouton « Valider », seulement « Terminé ».

   Une seule famille de formes, et c'est tout l'enjeu de cet écran : des champs
   en pilule, des disques pour les choix (couleur, icône, rang d'étape, actions
   d'icône), un aplat arrondi sans contour pour le seul panneau replié. Les
   carrés cernés, les cercles bordés et les pilules mélangés donnaient huit
   contours différents sur un écran qui pose six questions. */
function CategoryModal({ initial, onSave, onClose, onGoToObjectives, steps = [] }) {
  const [form, setForm] = useState(initial);
  // Sélecteur d'icône + couleur, déplié en cliquant sur la vignette du nom.
  const [showStyle, setShowStyle] = useState(false);
  // Sélecteur d'échéance (mini-calendrier portalisé, comme la modale de tâche).
  const [dueOpen, setDueOpen] = useState(false);
  const dueBtnRef = useRef(null);
  // Sauvegarde automatique : chaque modification est persistée (petit debounce).
  // Le tout premier rendu (valeurs initiales) est ignoré, et on « flush » la
  // dernière valeur à la fermeture pour ne rien perdre.
  const onSaveRef = useRef(onSave);
  const formRef = useRef(form);
  useEffect(() => { onSaveRef.current = onSave; formRef.current = form; });
  const skipFirst = useRef(true);
  useEffect(() => {
    if (skipFirst.current) { skipFirst.current = false; return; }
    const tid = setTimeout(() => onSaveRef.current(formRef.current), 300);
    return () => clearTimeout(tid);
  }, [form]);
  useEffect(() => () => onSaveRef.current(formRef.current), []);

  const stepsOn = form.stepsEnabled !== false;

  /* L'aperçu : la carte telle qu'elle se lira sur la page, qui suit la saisie.
     Les jours restants plutôt que la date seule — c'est la question qu'on se
     pose en fixant une échéance (« est-ce tenable ? »), et la date est déjà
     écrite dans le champ voisin. */
  const pvLabel = (form.label || "").trim();
  const pvDays = (() => {
    if (!form.deadline) return null;
    const [y, m, d] = String(form.deadline).split("-").map(Number);
    if (!y || !m || !d) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / 86400000);
  })();
  const pvDone = steps.filter(s => s.done).length;
  const preview = (
    <>
      <div style={{
        width: 48, height: 48, borderRadius: "50%", flexShrink: 0,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        ...vignetteStyle(form.color),
      }}>
        <CatIcon name={form.icon} size={20} strokeWidth={1.75} color={form.color} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{ ...TYPE.title3, color: pvLabel ? T.text : T.textMut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {pvLabel || "Nouvel objectif de l'année"}
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.label, color: T.textSub }}>
          <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: form.color, flexShrink: 0 }} />
          {"Objectif de l'année"}
        </div>
      </div>
      <PreviewRule />
      <PreviewLine label="Échéance">
        {form.deadline
          ? <span>
              <span style={{ textTransform: "capitalize" }}>{fmtDayLong(form.deadline)}</span>
              {pvDays != null && <span style={{ ...TABULAR, color: pvDays < 0 ? T.red : T.textSub }}>
                {" · "}{pvDays < 0 ? "dépassée" : pvDays === 0 ? "aujourd'hui" : `J-${pvDays}`}
              </span>}
            </span>
          : <span style={{ color: T.textMut }}>Pas encore fixée</span>}
      </PreviewLine>
      <PreviewLine label="Résultat visé">
        {(form.outcome || "").trim()
          ? <span style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{form.outcome.trim()}</span>
          : <span style={{ color: T.textMut }}>À écrire</span>}
      </PreviewLine>
      <PreviewLine label="Modèle">
        {(form.roleModel || "").trim() || <span style={{ color: T.textMut }}>{"Personne pour l'instant"}</span>}
      </PreviewLine>
      <PreviewLine label="Étapes">
        {!stepsOn
          ? <span style={{ color: T.textMut }}>Désactivées</span>
          : steps.length === 0
            ? <span style={{ color: T.textMut }}>Aucune — à poser sur la carte</span>
            : <span style={TABULAR}>{pvDone} / {steps.length} franchie{pvDone > 1 ? "s" : ""}</span>}
      </PreviewLine>
    </>
  );

  return (
    <Overlay
      title={initial.isNew ? "Objectif de l'année" : "Modifier l'objectif de l'année"}
      onClose={onClose}
      width={480}
      preview={preview}
      footer={
        <>
          <span style={{ marginRight: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: T.textMut }}>
            <Check size={13} strokeWidth={2.5} color={T.green} /> Enregistré automatiquement
          </span>
          <button onClick={onClose} style={btnPrimary()}>Terminé</button>
        </>
      }
    >
      {/* ── Identité : la vignette EST le bouton de style, et c'est un disque
          teinté posé contre un champ en pilule — au lieu du carré cerné qu'on
          y accolait. ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => setShowStyle(v => !v)}
          aria-expanded={showStyle} aria-label="Changer l'icône et la couleur"
          title="Changer l'icône et la couleur"
          style={{
            width: 44, height: 44, borderRadius: "50%", flexShrink: 0, padding: 0,
            border: "none", cursor: "pointer",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            ...vignetteStyle(form.color),
            boxShadow: showStyle ? `0 0 0 2px ${form.color}` : "none",
            transition: "box-shadow .15s ease",
          }}>
          <CatIcon name={form.icon} size={19} strokeWidth={1.75} color={form.color} />
        </button>
        <input autoFocus value={form.label} onChange={e => setForm({ ...form, label: e.target.value })}
          placeholder="ex : Trading rentable" aria-label="Nom de l'objectif"
          style={{ ...input(), fontSize: 16, fontWeight: 600 }} />
      </div>

      {showStyle && (
        <DAFieldGroup style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={objLbl}>Couleur</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {CATEGORY_PALETTE.map(c => {
                const active = form.color === c;
                return (
                  <button key={c} onClick={() => setForm({ ...form, color: c })} title={c}
                    aria-label={`Couleur ${c}`} aria-pressed={active}
                    style={{
                      width: 26, height: 26, borderRadius: "50%", background: c, border: "none",
                      cursor: "pointer", padding: 0,
                      /* Sélection par un anneau POSÉ autour du disque, jamais
                         par une bordure : une bordure mange la pastille et fait
                         changer sa taille apparente d'un clic à l'autre. */
                      boxShadow: active ? `0 0 0 2px ${T.white}, 0 0 0 4px ${c}` : "none",
                    }} />
                );
              })}
            </div>
          </div>
          <div>
            <div style={objLbl}>Icône</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, justifyItems: "center" }}>
              {ICON_KEYS.map(key => {
                const active = form.icon === key;
                return (
                  <button key={key} onClick={() => setForm({ ...form, icon: key })}
                    aria-label={`Icône ${key}`} aria-pressed={active}
                    style={{
                      width: 34, height: 34, borderRadius: "50%", border: "none", padding: 0,
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      background: active ? form.color : T.white,
                      color: active ? T.onSolid : T.textSub,
                      cursor: "pointer",
                      transition: "background .15s ease, color .15s ease",
                    }}>
                    <CatIcon name={key} size={16} strokeWidth={1.75} color={active ? T.onSolid : T.textSub} />
                  </button>
                );
              })}
            </div>
          </div>
        </DAFieldGroup>
      )}

      <ModalSection title="Le cap" />

      <DAField label="Résultat visé">
        <AutoTextarea value={form.outcome} onChange={e => setForm({ ...form, outcome: e.target.value })}
          placeholder="ex : Passer une prop firm 100 k et la tenir financée six mois."
          minRows={2} />
      </DAField>

      <DAField label="Échéance">
        <button type="button" ref={dueBtnRef} onClick={() => setDueOpen(o => !o)}
          style={{
            ...input(), cursor: "pointer", textAlign: "left",
            display: "flex", alignItems: "center", gap: 8,
            color: form.deadline ? T.text : T.textMut,
            boxShadow: dueOpen ? `0 0 0 1.5px ${T.text}` : "none",
          }}>
          <CalendarClock size={14} strokeWidth={1.75} color={T.textMut} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, textTransform: "capitalize", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {fmtDayLong(form.deadline) || "Choisir une date"}
          </span>
        </button>
        {dueOpen && (
          <MiniCalendar
            anchorRef={dueBtnRef}
            value={form.deadline ? new Date(`${form.deadline}T00:00:00`) : new Date()}
            onSelect={(d) => setForm({ ...form, deadline: getLocalDateString(d) })}
            onClose={() => setDueOpen(false)}
            align="left"
          />
        )}
      </DAField>

      <ModalSection title="L'inspiration" />

      <DAField label="La personne à qui je veux ressembler">
        <input value={form.roleModel} onChange={e => setForm({ ...form, roleModel: e.target.value })}
          placeholder="ex : un mentor, un athlète, un proche inspirant…" style={input()} />
      </DAField>

      <DAField label="Ce que j'admire chez elle (optionnel)">
        <AutoTextarea value={form.roleModelWhy} onChange={e => setForm({ ...form, roleModelWhy: e.target.value })}
          placeholder="ex : sa rigueur, sa bienveillance, sa constance au quotidien…"
          minRows={2} />
      </DAField>

      <ModalSection title="Le chemin" />

      {/* Les étapes s'ALLUMENT ici, elles ne s'écrivent plus ici : les poser
          au milieu du cadrage obligeait à rouvrir cette fenêtre pour chaque
          jalon, alors qu'on les pose et qu'on les coche sur la carte. Éteindre
          ne supprime rien — les jalons dorment et reviennent au rallumage. */}
      <StepsSwitch checked={stepsOn} count={steps.length}
        onChange={(v) => setForm({ ...form, stepsEnabled: v })} />

      <DAField label="Objectifs chiffrés">
        <button onClick={onGoToObjectives} style={{ ...btnGhost(), display: "inline-flex", alignItems: "center", gap: 6, alignSelf: "flex-start" }}>
          <Target size={14} strokeWidth={1.9} /> Gérer les objectifs
        </button>
      </DAField>
    </Overlay>
  );
}

/**
 * Interrupteur des étapes d'un objectif de l'année, dans sa modale.
 *
 * Le cadrage dit SI l'objectif se mène par jalons ; la carte dit lesquels. Poser
 * les étapes ici obligeait à rouvrir la fenêtre pour chaque ligne, loin de
 * l'endroit où on les coche.
 */
function StepsSwitch({ checked, count, onChange }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 13, color: T.text }}>Étapes</span>
        <span style={{ display: "block", fontSize: 11, color: T.textMut, marginTop: 2 }}>
          {count > 0
            ? `${count} jalon${count > 1 ? "s" : ""}${checked ? "" : " en sommeil"}`
            : (checked ? "À poser sur la carte" : "Aucun jalon")}
        </span>
      </span>
      <span role="switch" aria-checked={checked} aria-label="Activer les étapes"
        onClick={() => onChange(!checked)}
        style={{
          width: 34, height: 20, borderRadius: 999, flexShrink: 0, position: "relative",
          background: checked ? T.brand : T.border2,
          transition: "background 140ms var(--ease-out, ease)",
        }}>
        <span style={{
          position: "absolute", top: 2, left: checked ? 16 : 2, width: 16, height: 16,
          borderRadius: "50%", background: T.white,
          transition: "left 140ms var(--ease-out, ease)",
        }} />
      </span>
    </label>
  );
}

/* Ligne d'ajout d'une étape, au pied du bloc de la carte : c'est là qu'on lit
   les jalons, donc là qu'on en pose un de plus. */
/**
 * Poser un jalon : une TUILE VIDE, au bout de la chaîne.
 *
 * C'était un champ de saisie permanent doublé d'un gros bouton rond noir. Deux
 * défauts, et le second est le plus coûteux :
 *
 *  • le champ occupait la place d'une étape en permanence, alors qu'on en pose
 *    trois dans l'année. Au bas d'une liste de cinq tuiles, la boîte de saisie
 *    pesait autant que ce qu'on venait lire ;
 *  • le bouton noir plein était l'élément le plus contrasté de la carte. Il
 *    tirait l'œil au-dessus des jalons eux-mêmes — un moyen d'ajouter ne doit
 *    pas passer devant ce qu'on a déjà.
 *
 * La tuile vide dit la même chose par sa FORME : même largeur, même rayon, même
 * alignement de pastille que les jalons au-dessus, mais en pointillé — la place
 * du suivant, pas encore remplie. Elle ne devient un champ qu'au clic.
 *
 * Le champ reste ouvert après l'ajout : on pose rarement un seul jalon, et
 * refermer obligerait à recliquer entre chacun.
 */
function StepAddRow({ onAdd, color }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [hov, setHov] = useState(false);

  const submit = () => {
    const label = draft.trim();
    if (!label) return;
    onAdd(label);
    setDraft("");
  };

  /* Bordure en pointillé et non l'ombre intérieure des tuiles pleines : une
     tuile vide n'est pas un objet, c'est un emplacement. Le padding perd le
     pixel que la bordure prend, pour que la pastille reste exactement sur la
     colonne des jalons — un « + » décalé d'un pixel se voit sur une pile. */
  const shell = {
    display: "flex", alignItems: "center", gap: 8, width: "100%",
    padding: "6px 8px", borderRadius: 10,
    border: `1px dashed ${hov || editing ? color : T.border}`,
    background: "transparent", transition: "border-color .15s ease",
  };

  if (editing) {
    return (
      <div style={shell}>
        <span style={{ width: 13, height: 13, borderRadius: "50%", flexShrink: 0, border: `1.5px dashed ${color}` }} />
        <input autoFocus value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") { e.preventDefault(); submit(); }
            else if (e.key === "Escape") { setDraft(""); setEditing(false); }
          }}
          onBlur={() => { if (!draft.trim()) setEditing(false); }}
          placeholder="Nouvelle étape…"
          style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", fontSize: 12, fontWeight: 500, color: T.text, fontFamily: "inherit", padding: 0 }} />
        {/* Discret et sans fond : la touche Entrée fait le geste, ce bouton n'est
            que le rappel qu'il existe. */}
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={submit} disabled={!draft.trim()}
          title="Ajouter l'étape" aria-label="Ajouter l'étape"
          style={{ ...iconBtnSm(), width: 18, height: 18, flexShrink: 0, color, opacity: draft.trim() ? 1 : 0.3, cursor: draft.trim() ? "pointer" : "default", transition: "opacity .15s ease" }}>
          <Plus size={13} strokeWidth={2.5} />
        </button>
      </div>
    );
  }

  return (
    <button type="button" onClick={() => setEditing(true)}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      aria-label="Ajouter une étape"
      style={{ ...shell, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
      <span style={{
        width: 13, height: 13, borderRadius: "50%", flexShrink: 0,
        border: `1.5px dashed ${hov ? color : T.border}`,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        color: hov ? color : T.textMut, transition: "border-color .15s ease, color .15s ease",
      }}>
        <Plus size={9} strokeWidth={3} />
      </span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 500, color: hov ? T.textSub : T.textMut, transition: "color .15s ease" }}>
        Nouvelle étape
      </span>
    </button>
  );
}

// Modale de tâche d'une carte. En création : crée une VRAIE Google Task (visible
// et cochable depuis l'Agenda), la rattache à la carte via `taskRpg` (XP à la
// complétion) et, si une date est fournie, la pose ce jour-là via `taskTimes`.
// En édition (prop `task`) : met à jour le titre et la date de la tâche existante.
function CreateTaskModal({ cat, task, gcal, setTaskRpg, setTaskTimes, onClose, onGoToAgenda }) {
  const isEdit = !!task;
  const [title, setTitle] = useState(task?.title || "");
  const [date, setDate] = useState(isEdit ? (task.day || "") : getLocalDateString());
  // Heure de planification (facultative) : sans heure, la tâche est « toute la
  // journée » ; avec heure, elle est posée sur ce créneau dans l'Agenda.
  const [hasTime, setHasTime] = useState(!!task?.startTime);
  const [startTime, setStartTime] = useState(task?.startTime || "09:00");
  const [endTime, setEndTime] = useState(task?.endTime || "10:00");
  const [pickerOpen, setPickerOpen] = useState(false);
  // Ancre du popover. Le calendrier est portalisé pour ne pas être rogné par
  // l'`overflow` de la modale ; le placement (suivi du déclencheur, bascule vers
  // le haut, bornage à l'écran) est l'affaire du Popover — plus besoin de figer
  // un rectangle à l'ouverture, qui devenait faux dès le premier défilement.
  const dateBtnRef = useRef(null);
  const openPicker = () => setPickerOpen(o => !o);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // On n'affiche le pont « connexion » qu'une fois l'état des tokens chargé.
  const needsConnect = gcal.ready && !gcal.connected;

  const save = async () => {
    const name = title.trim();
    if (!name) { setError("Donne un titre à la tâche."); return; }
    setSaving(true);
    setError(null);
    try {
      const due = date ? `${date}T00:00:00.000Z` : null;
      // Recalcule l'entrée `taskTimes` (jour + heure) au même format que l'Agenda :
      // avec heure → { day, startTime, endTime } ; sinon tâche « toute la journée ».
      // On préserve les autres champs (couleur) déjà posés.
      const applyTimes = (prevEntry) => {
        const base = { ...(prevEntry || {}), day: date || null };
        if (date && hasTime) { base.startTime = startTime; base.endTime = endTime; }
        else { delete base.startTime; delete base.endTime; }
        return base;
      };
      if (isEdit) {
        await gcal.updateTask(task.id, { title: name, notes: "", due });
        // Met à jour le titre du lien (catégories et complétion inchangés).
        setTaskRpg(prev => { const e = prev[task.id]; if (!e) return prev; return { ...prev, [task.id]: { ...e, title: name } }; });
        // Recale le jour/l'heure planifiés ; sans date, la tâche redevient à planifier.
        setTaskTimes(prev => ({ ...prev, [task.id]: applyTimes(prev[task.id]) }));
      } else {
        const r = await gcal.createTask({ title: name, notes: "", due });
        const taskId = r?.task?.id;
        if (!taskId) throw new Error("La tâche n'a pas pu être créée.");
        // Lien carte → XP (même format que celui écrit par la page Agenda).
        setTaskRpg(prev => ({ ...prev, [taskId]: { categories: [cat.id], title: name, completedAt: null, createdAt: new Date().toISOString() } }));
        // Jour (et heure éventuelle) de planification pour l'afficher dans l'Agenda ;
        // sans date, la tâche reste non posée jusqu'à sa planification.
        if (date) setTaskTimes(prev => ({ ...prev, [taskId]: applyTimes({ colorId: nearestGcalColorId(cat.color) }) }));
      }
      onClose();
    } catch (e) {
      const msg = e?.message;
      if (msg === "insufficient_scope") setError("Autorisation Google Tasks manquante. Reconnecte Google depuis l'Agenda.");
      else if (msg === "not_connected") setError("Connecte d'abord Google Agenda depuis la page Agenda.");
      else if (msg === "refresh_unavailable") setError("Connexion à Google indisponible, réessaie dans un instant.");
      else setError(msg || "Erreur d'enregistrement.");
      setSaving(false);
    }
  };

  return (
    <Overlay onClose={onClose} title={isEdit ? "Modifier la tâche" : "Nouvelle tâche"}>
      {/* Rappel de la carte à laquelle la tâche est rattachée */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16, fontSize: 12, color: T.textSub }}>
        <span style={{ width: 24, height: 24, borderRadius: "var(--radius-card)", background: `color-mix(in srgb, ${cat.color} 10%, transparent)`, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <CatIcon name={cat.icon} size={14} strokeWidth={1.9} color={cat.color} />
        </span>
        <span>Rattachée à <strong style={{ color: cat.color }}>{cat.label}</strong></span>
      </div>

      {needsConnect ? (
        <div>
          <div style={{ fontSize: 13, color: T.textSub, lineHeight: 1.55, marginBottom: 14 }}>
            Les tâches sont synchronisées avec Google Agenda. Connecte ton compte Google (depuis la page Agenda) pour créer une tâche liée au calendrier.
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button onClick={onClose} style={btnGhost()}>Annuler</button>
            <button onClick={onGoToAgenda} style={btnPrimaryLg()}>
              <CalendarClock size={14} strokeWidth={2} /> {"Aller à l'Agenda"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <Field label="Titre de la tâche">
            <input autoFocus value={title} onChange={e => setTitle(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !saving && title.trim()) save(); }}
              placeholder="ex : Séance de sport 1h" style={input()} />
          </Field>

          <Field label="Date (optionnelle)">
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {/* Déclencheur : ouvre le mini-calendrier (même composant que l'Agenda). */}
              <button type="button" ref={dateBtnRef} onClick={openPicker}
                style={{ ...input(), flex: 1, cursor: "pointer", textAlign: "left", color: date ? T.text : T.textMut, textTransform: date ? "capitalize" : "none" }}>
                {date ? fmtDayLong(date) : "Choisir une date"}
              </button>
              {/* Retirer la date (redevient « à planifier »). */}
              {date && (
                <button type="button" onClick={() => setDate("")} title="Retirer la date" style={iconBtn()}>
                  <X size={15} strokeWidth={2} />
                </button>
              )}
            </div>
            {/* Heure (facultative) : uniquement si une date est posée. */}
            {date && (
              <div style={{ marginTop: 10 }}>
                {hasTime ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <TimeField value={startTime} onChange={setStartTime} portal
                        triggerStyle={{ ...input(), display: "inline-flex", alignItems: "center", justifyContent: "space-between", width: "100%", cursor: "pointer" }} />
                    </div>
                    <span style={{ color: T.textMut, fontSize: 13, flexShrink: 0 }}>→</span>
                    <div style={{ flex: 1 }}>
                      <TimeField value={endTime} onChange={setEndTime} portal
                        triggerStyle={{ ...input(), display: "inline-flex", alignItems: "center", justifyContent: "space-between", width: "100%", cursor: "pointer" }} />
                    </div>
                    <button type="button" onClick={() => setHasTime(false)} title="Toute la journée" style={iconBtn()}>
                      <X size={15} strokeWidth={2} />
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setHasTime(true)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 4px", border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", fontSize:12, fontWeight: 500, color: T.blue }}>
                    <CalendarClock size={13} strokeWidth={2} /> Ajouter une heure
                  </button>
                )}
              </div>
            )}
            {/* Portalisé : déborde librement au lieu d'être coupé par le
                défilement/`overflow` de la modale. */}
            {pickerOpen && (
              <MiniCalendar
                anchorRef={dateBtnRef}
                value={date ? new Date(`${date}T00:00:00`) : new Date()}
                onSelect={(d) => setDate(getLocalDateString(d))}
                onClose={() => setPickerOpen(false)}
                align="left"
              />
            )}
          </Field>

          <div style={{ fontSize: 11, color: T.textMut, marginTop: -6, marginBottom: 14, lineHeight: 1.5 }}>
            {date
              ? `Elle apparaîtra dans l'Agenda. En la cochant terminée, tu gagneras ${TASK_XP} XP en ${cat.label}.`
              : `Sans date, elle restera à planifier. Une fois cochée terminée, tu gagneras ${TASK_XP} XP en ${cat.label}.`}
          </div>

          {error && <div style={{ fontSize: 12, color: T.red, marginBottom: 12 }}>{error}</div>}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button onClick={onClose} disabled={saving} style={btnGhost()}>Annuler</button>
            <button onClick={save} disabled={saving || !title.trim()}
              style={{ ...btnPrimaryLg(), opacity: (saving || !title.trim()) ? 0.55 : 1, cursor: (saving || !title.trim()) ? "default" : "pointer" }}>
              {saving ? "Enregistrement…" : (isEdit ? "Enregistrer" : "Créer la tâche")}
            </button>
          </div>
        </>
      )}
    </Overlay>
  );
}

/* ---------- Primitifs UI ---------- */
/**
 * Coque des fenêtres de la page : délègue à la modale de la DA.
 *
 * Elle réimplémentait déjà le bon langage — voile transparent, poignée de
 * déplacement, fenêtre glissable — mais dans son coin : sa propre gestion du
 * drag, son propre bouton de fermeture, son propre portail. Tout cela vit
 * désormais dans `components/ui/form.jsx`, et le titre redescend dans le corps
 * comme partout ailleurs.
 */
function Overlay({ title, children, onClose, footer, width = 440, preview }) {
  /* `draggable={false}` : la poignée de déplacement occupait une bande pleine
     largeur en haut de chaque fenêtre pour un geste que personne ne fait — une
     modale de formulaire n'a nulle part où aller. Le chrome se réduit donc à sa
     croix de fermeture. */
  return (
    <DAModal title={title} onClose={onClose} width={width} maxHeight="90vh" footer={footer}
      draggable={false} preview={preview} bodyStyle={{ padding: "4px 20px 20px", gap: 16 }}>
      {/* En fiche (≥ 460 px), le titre est dans la colonne de gauche : le
          répéter en tête des champs le dirait deux fois. */}
      {title && width < 460 && <div style={{ fontSize: 16, fontWeight: 600, color: T.text, letterSpacing: -0.1 }}>{title}</div>}
      {children}
    </DAModal>
  );
}

/* Séparateur de section d'une modale : un filet et un titre, rien de plus.
   Un formulaire qui aligne huit champs de même poids n'a ni début ni fin ; ces
   respirations disent où l'on en est. Sans phrase d'accompagnement : elles
   doublaient le libellé des champs qu'elles annonçaient. */
function ModalSection({ title }) {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ height: 1, background: HAIRLINE, marginBottom: 14 }} />
      <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{title}</div>
    </div>
  );
}

function Field({ label, children }) {
  /* Delegue a la brique commune (components/ui/form.jsx) : le site comptait
     quatorze definitions locales de champ, chacune avec sa taille de libelle,
     sa hauteur et son rayon. Le style vit la-bas, une seule fois. */
  return <DAField label={label} style={{ marginBottom: 14 }}>{children}</DAField>;
}

// Zone de texte qui s'agrandit automatiquement avec son contenu (pas de scroll
// interne) : hauteur de départ = `minRows` lignes, puis croît ligne par ligne.
function AutoTextarea({ value, onChange, placeholder, minRows = 3, style }) {
  const ref = useRef(null);
  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  // Resynchronise la hauteur quand la valeur change (saisie, ouverture en édition).
  useEffect(() => { resize(); }, [value]);
  return (
    <textarea ref={ref} value={value} onChange={onChange} placeholder={placeholder}
      rows={minRows} onInput={resize}
      style={{ ...writing(), minHeight: 0, resize: "none", overflow: "hidden", lineHeight: 1.5, ...style }} />
  );
}


/* ---------- Styles partagés ----------
   Les pilules reprennent celles des barres d'en-tête de la nouvelle DA (pages
   Comptes et Calendrier) : 12 px, pas de bordure, l'action principale en aplat
   d'encre, les secondaires en blanc posé sur l'ombre de pilule. */
function btnPrimary() {
  return { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none", background: T.brand, color: T.onSolid, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };
}
// Bouton d'action principal d'une modale : même aplat d'accent, cible plus
// généreuse. (S'appelait `btnDark` du temps où l'action principale était noire.)
function btnPrimaryLg() {
  return { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none", background: T.brand, color: T.onSolid, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };
}
/* Action forte NEUTRE : mêmes métriques que btnPrimary, mais à l'encre au lieu
   de l'accent. C'est ce qui permet de poser deux actions pleines côte à côte
   sans qu'elles se disputent le regard — l'accent reste réservé à celle qui
   structure la page. */
function btnDark() {
  return { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none", background: T.text, color: T.textInverted, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };
}
// Bouton secondaire d'une modale.
function btnGhost() {
  return { padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none", background: T.white, boxShadow: T.elevPill, color: T.text, fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };
}
function iconBtn() {
  return { width: 32, height: 32, borderRadius: 8, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 };
}
/* Variante des cartes de catégorie. 28 px comme les actions de ligne de la page
   Comptes (RowIconButton) : l'icône reste petite, la cible reste atteignable. */
function iconBtnSm() {
  return { width: 28, height: 28, borderRadius: 8, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 };
}
// Petit libellé au-dessus des champs de la modale de catégorie.
const objLbl = { fontSize: 11, color: T.textSub, fontWeight: 500, marginBottom: 4 };
/* Delegue a la brique commune (components/ui/form.jsx) : aplat en pilule, pas de
   cadre. Le 14 px est conserve — la modale de categorie n'a que trois champs et
   ils portent des phrases, pas des valeurs. */
function input() {
  return { ...DA_FIELD, fontSize: 14 };
}
/* Zone d'ecriture : rayon de zone et aplat dilue. Une pilule de cent pixels de
   haut n'est plus une pilule, et l'aplat des champs d'une ligne se lit comme un
   pave gris sur cette hauteur. */
function writing() {
  /* Même aplat que les champs d'une ligne, et non l'aplat dilué des zones
     d'écriture : dans une modale qui alterne les deux, deux gris voisins pour
     la même fonction se lisent comme une erreur, pas comme une nuance. */
  return { ...DA_FIELD_AREA, background: DA_FIELD_BG, fontSize: 14 };
}
