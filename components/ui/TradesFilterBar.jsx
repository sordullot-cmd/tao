"use client";

import React from "react";
import { Plus } from "lucide-react";
import { T } from "@/lib/ui/tokens";
import { t } from "@/lib/i18n";
import { PERIODS, OUTCOMES, NO_STRATEGY } from "@/lib/tradeFilters";
import { TableFilter } from "@/components/ui/da";

/* ---------------------------------------------------------------------------
   Haut de la page Trades : les filtres et l'import.

   Les filtres sont les `TableFilter` de la maquette : des versions maison —
   pastilles, tuiles — détonnaient avec le reste de l'app.
   ------------------------------------------------------------------------- */

/* La rangée est en retrait de 28 px — 16 px de carte + 12 px de cellule —, à
   l'aplomb du contenu des lignes du tableau. L'import garde le bord droit,
   d'où son retrait négatif. */
const INSET = 28;

export const SORTS = ["date:desc", "date:asc", "pnl:desc", "pnl:asc", "rating:desc", "rating:asc"];

export default function TradesFilterBar({
  filters, onChange, accountOptions = [], strategyOptions = [],
  sort, onSort, onImport,
}) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const opts = (ids, prefix) => ids.map(id => ({ id, label: t(`${prefix}.${id}`) }));
  const stratOptions = strategyOptions.length
    ? [...strategyOptions, { id: NO_STRATEGY, label: t("trades.noStrategy") }]
    : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Plus de rangée de chiffres (trades, P&L, win rate…) : ils doublaient
          le tableau juste en dessous, qui se lit désormais comme les listes de
          trades du reste de l'app. L'import rejoint donc la rangée des filtres. */}
      <div style={{ display: "flex", alignItems: "center", gap: 26, flexWrap: "wrap", padding: `0 ${INSET}px` }}>
        <TableFilter label={t("trades.filterPeriod")} options={opts(PERIODS, "trades.period")} value={filters.period} onChange={(period) => set({ period })} />
        <TableFilter label={t("trades.filterOutcome")} options={opts(OUTCOMES, "trades.outcome")} value={filters.outcome} onChange={(outcome) => set({ outcome })} />
        <TableFilter label={t("trades.filterSide")} options={[{ id: "long", label: "Long" }, { id: "short", label: "Short" }]} value={filters.side} onChange={(side) => set({ side })} />
        {accountOptions.length > 1 && (
          <TableFilter label={t("addTrade.account")} options={accountOptions} value={filters.account} onChange={(account) => set({ account })} />
        )}
        {stratOptions.length > 0 && (
          <TableFilter multi label={t("trades.filterStrategy")} options={stratOptions} value={filters.strategies} onChange={(strategies) => set({ strategies })} />
        )}
        <TableFilter
          neutral
          label={t("trades.sortLabel")}
          options={SORTS.map(id => ({ id, label: t(`trades.sort.${id.replace(":", "_")}`) }))}
          value={sort}
          onChange={(id) => onSort(id || "date:desc")}
        />
        {onImport && (
          <button
            type="button"
            onClick={onImport}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              marginLeft: "auto", marginRight: -INSET, flexShrink: 0,
              padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none",
              background: T.text, color: T.textInverted, fontSize: 13, fontWeight: 500,
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            <Plus size={14} strokeWidth={1.75} /> {t("trades.importBtn")}
          </button>
        )}
      </div>
    </div>
  );
}
