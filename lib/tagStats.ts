/* ---------------------------------------------------------------------------
   Résultats par étiquette : pour chaque confluence, confirmation, bonus ou
   émotion, combien de trades la portent, à quel taux de réussite et pour quel
   P&L.

   On compte des TRADES, pas des exécutions : un ordre fractionné en trois
   sorties est un seul trade, et le compter trois fois gonflerait les
   étiquettes qu'on pose sur les trades fractionnés. Les lignes arrivent donc
   fusionnées (`mergeExecutions`) et une ligne porte une étiquette dès que
   l'une de ses exécutions la porte — le formulaire coche toutes les
   exécutions d'un coup, mais un ancien recap n'en a parfois touché qu'une.
   ------------------------------------------------------------------------- */

import { executionIds, mergeExecutions, type TradeLike } from "@/lib/tradingDay";

export interface TagOption { id: string; label: string }

export interface TagStat {
  id: string;
  label: string;
  count: number;
  wins: number;
  /** En pourcentage, `null` sans trade. */
  winRate: number | null;
  net: number;
  avg: number;
}

export interface TagStatsResult {
  rows: TagStat[];
  /** Trades portant au moins une étiquette de la liste. */
  tagged: number;
  total: number;
}

export function tagStats(
  trades: TradeLike[],
  options: readonly TagOption[],
  tagsOfExecution: (id: string) => readonly string[],
): TagStatsResult {
  const merged = mergeExecutions(trades);
  const known = new Set(options.map((o) => o.id));
  const acc = new Map<string, { count: number; wins: number; net: number }>();
  let tagged = 0;

  for (const tr of merged) {
    const tags = new Set<string>();
    for (const id of executionIds(tr)) {
      for (const tag of tagsOfExecution(id)) if (known.has(tag)) tags.add(tag);
    }
    if (!tags.size) continue;
    tagged += 1;
    const pnl = Number(tr.pnl) || 0;
    for (const tag of tags) {
      const cur = acc.get(tag) || { count: 0, wins: 0, net: 0 };
      cur.count += 1;
      if (pnl > 0) cur.wins += 1;
      cur.net += pnl;
      acc.set(tag, cur);
    }
  }

  /* Les étiquettes jamais posées restent dans la liste, à zéro : c'est aussi
     une lecture (« je ne prends jamais de SMT »), et une liste qui change de
     longueur d'un jour à l'autre se relit mal. Elles passent en dernier. */
  const rows = options.map((o) => {
    const a = acc.get(o.id) || { count: 0, wins: 0, net: 0 };
    return {
      id: o.id,
      label: o.label,
      count: a.count,
      wins: a.wins,
      winRate: a.count ? (a.wins / a.count) * 100 : null,
      net: a.net,
      avg: a.count ? a.net / a.count : 0,
    };
  }).sort((x, y) => y.count - x.count || y.net - x.net);

  return { rows, tagged, total: merged.length };
}
