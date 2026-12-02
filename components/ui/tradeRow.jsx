"use client";

/* ============================================================================
   Une ligne de trade « à deux étages » — celle de la carte « Trades récents »
   du tableau de bord, sortie ici pour que la page d'un compte affiche ses
   trades de la même façon : deux dessins d'un même trade finissent toujours
   par diverger.

   Deux étages plutôt qu'une ligne de colonnes : dans une carte étroite, cinq
   colonnes (symbole, sens, date, R, P&L) tronquaient chacune la sienne. Le
   symbole et le P&L — ce qu'on vient lire — tiennent la ligne du haut ; sens,
   contrats, heure et durée descendent en sous-ligne grisée, un cran sous
   le symbole : à taille égale, la carte étroite lisait comme un tableau plein.
   ========================================================================== */

import React from "react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE } from "@/lib/ui/type";
import { t } from "@/lib/i18n";
import { fmt, fmtDay } from "@/lib/ui/format";
import { CARD, SymbolCell } from "@/components/ui/da";
import { getLocalDateString } from "@/lib/dateUtils";
import { fmtTime, qtyOf } from "@/components/ui/tradesList";
import { directionOf } from "@/lib/tradeInsights";

/** Durée « HH:MM:SS », tirée des heures d'entrée et de sortie. */
export function hmsOf(tr) {
  const sec = (v) => {
    const m = String(v ?? "").match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) : null;
  };
  const a = sec(tr?.entryTime || tr?.entry_time);
  const b = sec(tr?.exitTime || tr?.exit_time);
  if (a == null || b == null) return null;
  let d = b - a;
  if (d < 0) d += 24 * 3600;
  return [Math.floor(d / 3600), Math.floor((d % 3600) / 60), d % 60].map(n => String(n).padStart(2, "0")).join(":");
}

/**
 * @param {{ trade: object, onOpen: () => void, showDate?: boolean }} props
 * `showDate` : le tableau de bord n'en a pas besoin (sa liste ne remonte que
 * quelques heures, le jour se lit dans le calendrier voisin) ; l'historique
 * d'un compte couvre des mois, et l'heure seule n'y situe plus rien.
 */
export default function TradeRow({ trade, onOpen, showDate = false }) {
  const pnl = Number(trade.pnl) || 0;
  const qty = qtyOf(trade);
  const time = fmtTime(trade.entryTime || trade.entry_time);
  const dir = directionOf(trade);
  const day = String(trade?.date || "").split("T")[0];
  const meta = [
    // Sens inconnu : on le tait plutôt que d'écrire « Long » par défaut.
    dir === "short" ? t("common.short") : dir === "long" ? t("common.long") : null,
    qty != null ? `${qty} ${qty > 1 ? t("dash.contracts") : t("dash.contract")}` : null,
    showDate && day ? fmtDay(day) : null,
    time !== "—" ? time.slice(0, 5) : null,
  ].filter(Boolean).join(" · ");
  const duration = hmsOf(trade);
  return (
    <div
      role="button"
      tabIndex={0}
      data-no-press
      /* La ligne passe son trade : la fiche d'un compte s'en sert pour
         ouvrir la page Trades directement dessus. Les autres appelants
         ignorent l'argument. */
      onClick={() => onOpen?.(trade)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(trade); } }}
      style={{display:"flex",flexDirection:"column",gap:4,padding:"9px 8px",margin:"0 -8px",borderRadius:10,borderBottom:`1px solid ${T.border}`,cursor:"pointer",transition:"background 120ms ease"}}
      onMouseEnter={e => { e.currentTarget.style.background = T.rowHighlight; }}
      onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
    >
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,minWidth:0}}>
        <SymbolCell symbol={trade.symbol} size={16} gap={8} nameSize={13} framed />
        <span style={{...TYPE.body,fontWeight:500,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap",color: pnl > 0 ? T.pnlPos : pnl < 0 ? T.pnlNeg : T.textSub}}>
          {pnl > 0 ? "+" : ""}{fmt(pnl, false)}
        </span>
      </div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,minWidth:0}}>
        <span style={{...TYPE.caption,fontWeight:400,color:T.textSub,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{meta}</span>
        {duration && <span style={{...TYPE.caption,fontWeight:400,color:T.textSub,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{duration}</span>}
      </div>
    </div>
  );
}

/**
 * Carte « Trades récents » d'une fiche de compte : les derniers trades, un
 * lien vers la page entière, et le bilan du jour en pied — la liste dit les
 * derniers trades, pas forcément ceux d'aujourd'hui, et sans ce pied une
 * liste pleine un jour sans trade laissait croire qu'on avait déjà tradé.
 *
 * @param {{ trades: object[], onOpen: () => void, onMore?: () => void,
 *   count?: number, style?: React.CSSProperties }} props
 * `trades` déjà triés du plus récent au plus ancien.
 */
export function RecentTradesCard({ trades = [], onOpen, onMore, count = 7, style }) {
  const list = trades.slice(0, count);
  const today = getLocalDateString(new Date());
  const todays = trades.filter(tr => String(tr?.date || "").slice(0, 10) === today);
  const todayPnl = todays.reduce((s, tr) => s + (Number(tr.pnl) || 0), 0);
  /* La date n'apparaît que si la liste déborde d'aujourd'hui : sur un compte
     qui n'a pas tradé depuis une semaine, l'heure seule ne situerait plus rien. */
  const showDate = list.some(tr => String(tr?.date || "").slice(0, 10) !== today);
  return (
    <div style={{ ...CARD, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 14, minWidth: 0, boxSizing: "border-box", ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 32 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.callout, color: T.text }}>
          {t("dash.recentTrades")}
        </span>
        {onMore && (
          <button
            type="button"
            onClick={onMore}
            style={{
              ...TYPE.caption, height: 27, padding: "0 9px", borderRadius: 5, border: "none",
              background: FIELD_BG, color: T.text, cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Tout voir
          </button>
        )}
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflowY: "auto" }}>
        {list.length === 0
          ? <div style={{ ...TYPE.label, color: T.textMut, padding: "12px 0" }}>{t("dash.noRecentTrades")}</div>
          : list.map((tr, i) => <TradeRow key={tr.id || i} trade={tr} onOpen={onOpen} showDate={showDate} />)}
      </div>
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
        paddingTop: 12, borderTop: `1px solid ${HAIRLINE}`, ...TYPE.caption, color: T.textSub,
      }}>
        <span>{t("dash.closedToday").replace("{n}", String(todays.length))}</span>
        <span style={{ fontVariantNumeric: "tabular-nums", color: todays.length === 0 ? T.textMut : todayPnl > 0 ? T.pnlPos : todayPnl < 0 ? T.pnlNeg : T.textSub }}>
          {todays.length === 0 ? "—" : `${todayPnl > 0 ? "+" : ""}${fmt(todayPnl, false)}`}
        </span>
      </div>
    </div>
  );
}
