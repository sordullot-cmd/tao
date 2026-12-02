"use client";

import React from "react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { CELL_TITLE } from "@/components/ui/da";
import { t, useLang } from "@/lib/i18n";
import { fmt } from "@/lib/ui/format";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { useTradeEmotionTags } from "@/lib/hooks/useTradeEmotionTags";
import {
  ANALYSIS_FIELDS, TRADE_ANALYSIS_CLOUD_KEY, TRADE_ANALYSIS_KEY, normalizeAnalysisStore, tagsOf,
} from "@/lib/tradeAnalysis";
import { EMOTION_CACHE_KEY, EMOTION_TAGS } from "@/lib/emotionTags";
import { tagStats } from "@/lib/tagStats";

/* ---------------------------------------------------------------------------
   Résultats de l'analyse et des émotions, sur le tableau de bord.

   Deux cartes côte à côte, même tableau dans chacune : l'étiquette, le nombre
   de trades qui la portent, le taux de réussite en jauge et le P&L net. On
   vient y chercher « qu'est-ce qui marche » : une confluence à 70 % sur
   trente trades, une émotion qui coûte plus qu'elle ne rapporte.

   Neutre, comme le formulaire où les étiquettes se posent : seul le P&L
   garde ses couleurs, parce que c'est lui qui porte le sens.
   ------------------------------------------------------------------------- */

const CARD = {
  background: T.white, borderRadius: 12, padding: "20px 24px",
  boxShadow: T.elevCard, overflow: "hidden", minWidth: 0,
  display: "flex", flexDirection: "column", gap: 12,
};

const pnlColor = (v) => (v > 0 ? T.pnlPos : v < 0 ? T.pnlNeg : T.textSub);
const signed = (v) => `${v > 0 ? "+" : ""}${fmt(v, false)}`;

/* Colonnes fixes à droite, l'étiquette prend le reste : les chiffres
   s'alignent d'une ligne à l'autre et d'une carte à l'autre. */
const GRID = { display: "grid", gridTemplateColumns: "minmax(0,1fr) 44px 112px 84px", alignItems: "center", columnGap: 12 };

const readEmotionCache = () => {
  try { return JSON.parse(localStorage.getItem(EMOTION_CACHE_KEY) || "{}") || {}; } catch { return {}; }
};

export default function TagInsights({ trades = [] }) {
  useLang();
  const [rawAnalysis] = useCloudState(TRADE_ANALYSIS_KEY, TRADE_ANALYSIS_CLOUD_KEY, null);
  const analysis = React.useMemo(() => normalizeAnalysisStore(rawAnalysis), [rawAnalysis]);

  /* Les émotions vivent en table. Le cache local, que la page Trades écrit à
     chaque coche, sert le premier rendu : sans lui la carte s'ouvrirait vide
     le temps de la requête, puis se remplirait d'un coup. */
  const { emotionTags: fromDb, loading } = useTradeEmotionTags();
  const [cache] = React.useState(readEmotionCache);
  const emotions = loading ? cache : fromDb;

  const [field, setField] = React.useState(ANALYSIS_FIELDS[0]);

  const analysisStats = React.useMemo(
    () => tagStats(trades, analysis.options[field], (id) => tagsOf(analysis, id, field)),
    [trades, analysis, field],
  );
  const emotionStats = React.useMemo(
    () => tagStats(trades, EMOTION_TAGS, (id) => emotions[id] || []),
    [trades, emotions],
  );

  return (
    <div className="tao-dash-main" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 20, alignItems: "stretch" }}>
      <section style={CARD} aria-label={t("trades.analysis.title")}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 28 }}>
          <h2 style={{ ...CELL_TITLE, margin: 0 }}>{t("trades.analysis.title")}</h2>
          <div role="tablist" aria-label={t("trades.analysis.title")} style={{ display: "inline-flex", gap: 2 }}>
            {ANALYSIS_FIELDS.map((f) => {
              const on = f === field;
              return (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setField(f)}
                  style={{
                    ...TYPE.label, fontWeight: on ? 600 : 500, color: on ? T.text : T.textSub,
                    height: 26, padding: "0 10px", borderRadius: 999, border: "none",
                    background: on ? FIELD_BG : "transparent", cursor: "pointer", fontFamily: "inherit",
                    transition: "background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out)",
                  }}
                >
                  {t(`trades.analysis.${f}`)}
                </button>
              );
            })}
          </div>
        </div>
        <StatsTable stats={analysisStats} />
      </section>

      <section style={CARD} aria-label={t("trades.detail.emotionTags")}>
        <div style={{ display: "flex", alignItems: "center", minHeight: 28 }}>
          <h2 style={{ ...CELL_TITLE, margin: 0 }}>{t("trades.detail.emotionTags")}</h2>
        </div>
        <StatsTable stats={emotionStats} />
      </section>
    </div>
  );
}

function StatsTable({ stats }) {
  const { rows, tagged, total } = stats;
  if (tagged === 0) {
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 4, padding: "16px 0" }}>
        <span style={{ ...TYPE.body, color: T.textSub }}>{t("dash.tags.empty")}</span>
        <span style={{ ...TYPE.label, color: T.textMut }}>{t("dash.tags.emptyHint")}</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div style={{ ...GRID, paddingBottom: 6 }}>
        {[t("dash.tags.colTag"), t("dash.tags.colTrades"), t("dash.tags.colWinRate"), t("dash.tags.colNet")].map((h, i) => (
          <span key={h} style={{ ...TYPE.caption, color: T.textMut, textAlign: i === 0 ? "left" : "right" }}>{h}</span>
        ))}
      </div>
      {rows.map((r) => {
        const empty = r.count === 0;
        return (
          <div key={r.id} style={{ ...GRID, minHeight: 36, boxShadow: `inset 0 1px 0 ${HAIRLINE}` }}>
            <span style={{ ...TYPE.body, fontWeight: 500, color: empty ? T.textMut : T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
            <span style={{ ...TYPE.body, ...TABULAR, color: empty ? T.textMut : T.textSub, textAlign: "right" }}>{r.count}</span>
            {/* Taux de réussite : la jauge se compare d'un coup d'œil d'une
                ligne à l'autre, le chiffre se lit à côté. Vide pour une
                étiquette jamais posée — un 0 % mentirait. */}
            <span style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              {r.winRate == null ? (
                <span style={{ ...TYPE.body, color: T.textMut }}>—</span>
              ) : (
                <>
                  <span aria-hidden style={{ width: 52, height: 4, borderRadius: 999, background: FIELD_BG, overflow: "hidden", flexShrink: 0 }}>
                    <span style={{ display: "block", width: `${Math.round(r.winRate)}%`, height: "100%", borderRadius: 999, background: T.text }} />
                  </span>
                  <span style={{ ...TYPE.body, ...TABULAR, color: T.text, minWidth: 34, textAlign: "right" }}>{Math.round(r.winRate)}%</span>
                </>
              )}
            </span>
            <span style={{ ...TYPE.body, ...TABULAR, fontWeight: 500, color: empty ? T.textMut : pnlColor(r.net), textAlign: "right", whiteSpace: "nowrap" }}>
              {empty ? "—" : signed(r.net)}
            </span>
          </div>
        );
      })}
      {/* La part des trades étiquetés : 70 % sur 5 trades analysés sur 200
          ne se lit pas comme 70 % sur 150. */}
      <div style={{ ...TYPE.caption, color: T.textMut, paddingTop: 10, marginTop: "auto", boxShadow: `inset 0 1px 0 ${HAIRLINE}` }}>
        {t("dash.tags.coverage").replace("{n}", String(tagged)).replace("{total}", String(total))}
      </div>
    </div>
  );
}
