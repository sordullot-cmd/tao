/**
 * Activité mesurée du compte démo — ce que la coquille de bureau aurait relevé.
 *
 * En navigateur, le moteur ne voit que tao lui-même : sans cette tranche, les
 * pages Activité n'affichent qu'une poignée de minutes « tao trade ». On la
 * présente donc comme la tranche d'un AUTRE poste (un Mac de bureau), tirée au
 * moment où le moteur irait la chercher au compte (cf. `pull` dans
 * lib/activity/engine) : la fusion des appareils, les sources affichées et le
 * reclassement par règles s'appliquent tels quels, sans chemin à part.
 *
 * Fichier séparé de `lib/demo/seeds` : il importe le classement d'activité, et
 * les graines sont lues par `devDemo`, que presque tout importe — y mettre ce
 * module alourdirait chaque page pour les deux seules qui s'en servent.
 */

import { classify } from "@/lib/activity/categories";
import type { CloudDay } from "@/lib/activity/cloud";
import type { Segment } from "@/lib/activity/engine";
import { getLocalDateString } from "@/lib/dateUtils";

const DEVICE_ID = "demo-mac";
/** Au-delà, rien : la page rapports remonte à 90 jours, la vue jour au-delà. */
const HISTORY_DAYS = 90;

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

/** Un créneau type : heure de début (min), durée (min), et ce qui est au premier plan. */
type Block = [start: number, dur: number, app: string, title: string, site?: string, odds?: number];

const H = (h: number, m = 0) => h * 60 + m;

const WEEKDAY: Block[] = [
  [H(7, 40), 15, "Spotify", "Spotify Premium"],
  [H(8, 0), 30, "Notion", "Plan de trading — semaine"],
  [H(8, 30), 20, "Google Chrome", "Forex Factory | Calendar", "www.forexfactory.com"],
  [H(8, 50), 12, "WhatsApp", "WhatsApp"],
  [H(9, 5), 85, "Code", "engine.ts — tao — Visual Studio Code"],
  [H(10, 35), 14, "Google Chrome", "Instagram", "www.instagram.com", 0.7],
  [H(10, 50), 65, "Code", "FocusPage.jsx — tao — Visual Studio Code"],
  [H(13, 0), 25, "Google Chrome", "ICT Mentorship — Fair Value Gaps - YouTube", "www.youtube.com"],
  [H(13, 30), 40, "Notion", "Backtest NQ — FVG 15 min"],
  [H(14, 15), 12, "Discord", "#nq-futures — Discord", undefined, 0.8],
  [H(14, 40), 30, "TradingView", "NQ1! 21 450 ▲ +0,4 % — TradingView"],
  [H(15, 20), 115, "TradingView", "NQ1! — ouverture US — TradingView"],
  [H(17, 25), 20, "Google Chrome", "Accueil / X", "x.com", 0.75],
  [H(17, 50), 15, "Notion", "Journal — revue de séance"],
  [H(20, 45), 55, "Netflix", "Netflix", undefined, 0.5],
  [H(21, 45), 20, "Google Chrome", "Reddit — r/Daytrading", "www.reddit.com", 0.4],
];

const WEEKEND: Block[] = [
  [H(9, 30), 25, "Spotify", "Spotify Premium", undefined, 0.7],
  [H(10, 0), 30, "Google Chrome", "How to trade the NY open - YouTube", "www.youtube.com", 0.8],
  [H(10, 40), 60, "Notion", "Revue hebdo — semaine"],
  [H(11, 45), 25, "TradingView", "NQ1! hebdo — TradingView"],
  [H(15, 0), 45, "Code", "README.md — tao — Visual Studio Code", undefined, 0.5],
  [H(16, 0), 20, "Google Chrome", "Instagram", "www.instagram.com", 0.8],
  [H(21, 0), 95, "Netflix", "Netflix", undefined, 0.8],
];

/**
 * La tranche démo d'un jour, ou `null` hors de la fenêtre (futur, trop ancien).
 * Aujourd'hui s'arrête à l'heure qu'il est : une journée mesurée jusqu'à
 * minuit à 10 h du matin trahirait le jeu factice.
 */
export function demoActivityDay(date: string, now = new Date()): CloudDay | null {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return null;
  const midnight = new Date(y, m - 1, d).getTime();
  const today = getLocalDateString(now);
  if (date > today) return null;
  if (now.getTime() - midnight > HISTORY_DAYS * 86_400_000) return null;

  const dow = new Date(y, m - 1, d).getDay();
  const plan = dow === 0 || dow === 6 ? WEEKEND : WEEKDAY;
  const limit = date === today ? now.getTime() : Infinity;

  const segments: Segment[] = [];
  let cursor = 0;
  plan.forEach(([start, dur, app, title, site, odds = 0.92], i) => {
    const r = (k: string) => rand(`${date}|${i}|${k}`);
    if (r("skip") > odds) return;
    // Un peu de jeu sur l'heure et la durée, sans jamais chevaucher le créneau
    // précédent : le moteur suppose des segments disjoints au sein d'un poste.
    const s = Math.max(cursor, midnight + (start + Math.round((r("jit") - 0.5) * 16)) * 60_000);
    const e = Math.min(limit, s + Math.round(dur * (0.7 + r("dur") * 0.5)) * 60_000);
    if (e <= s) return;
    const { category, label } = classify(app, title, [], site || "");
    segments.push({ s, e, app, label, title, ...(site ? { site } : {}), cat: category });
    cursor = e + 60_000;
  });
  if (!segments.length) return { date, devices: {} };

  return {
    date,
    devices: {
      [DEVICE_ID]: {
        label: "MacBook Pro",
        kind: "desktop",
        segments,
        // Absences en cours de journée : quelques dizaines de minutes.
        awayMs: Math.round(20 + rand(`${date}|away`) * 50) * 60_000,
        updatedAt: Math.min(limit, segments[segments.length - 1].e),
      },
    },
  };
}
