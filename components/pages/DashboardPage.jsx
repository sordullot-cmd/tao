"use client";

import React, { useState, useEffect } from "react";
import { T, HAIRLINE } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { TAG_COLORS } from "@/lib/ui/tradingColors";
import { t, useLang } from "@/lib/i18n";
import { fmt, fmtInt, fmtCompact } from "@/lib/ui/format";
import { byMostRecent } from "@/lib/tradeOrder";
import { periodRange } from "@/lib/ui/period";
import { cumulativeByTrade } from "@/lib/ui/pnlCurve";
import { Skeleton, SkeletonCard, SkeletonList, SkeletonStats, SkeletonToolbar, SkeletonScreen, showSkeleton } from "@/components/ui/Skeleton";
import { useApp } from "@/lib/contexts/AppContext";
import {
  GRID_COLUMN_STOPS, GRID_TICKS, AreaDotsDefs, areaDotsFill,
  HoverFadeDefs, hoverFadeMask, AreaDotsTail, hoverFadeStyle, HOVER_FADE, TILE_HOVER, SymbolCell, bleedLeadOf,
  CELL_TITLE,
} from "@/components/ui/da";
import TradeRow from "@/components/ui/tradeRow";
import { DayFlowSummary } from "@/components/pages/TradingDayPage";
import TagInsights from "@/components/dashboard/TagInsights";
import { directionOf } from "@/lib/tradeInsights";
import { LayoutGrid, Plus, ChevronLeft, ChevronRight } from "lucide-react";

/* ============================================================================
   Briques visuelles de la nouvelle DA (maquette Figma « Tableau de bord »).
   Toutes les couleurs passent par les tokens pour suivre le thème sombre.
   ========================================================================== */

/** Carte blanche : coins 12, ombre très douce, pas de bordure.
 *  Un liseré gris (HAIRLINE, 1 px puis 0,5 px) a été essayé ici : même au plus
 *  fin, il encadrait les blocs plus qu'il ne les détachait. */
const CARD = {
  background: T.white,
  borderRadius: 12,
  /* 20 / 24 : le retrait des cellules de la fiche d'un compte et du Daily
     flow, pour que les cartes du tableau de bord s'alignent sur le bloc de
     la journée posé juste au-dessus d'elles. */
  padding: "20px 24px",
  boxShadow: T.elevCard,
  overflow: "hidden",
};

/* En-tête DANS la carte. Les titres de 24 px posés au-dessus de chaque bloc
   faisaient deux étages par bloc — un titre qui flotte, une carte muette — et
   la page se lisait comme une suite de rubriques plutôt que comme un tableau.
   Le titre est un titre de CELLULE — petites capitales grises, celui de la
   fiche d'un compte et du Daily flow — et partage sa ligne avec ce qui le
   qualifie : la navigation du mois, un lien vers la page entière. En gras
   noir, il pesait plus lourd que le contenu qu'il annonce. */
function CardHeader({ title, aside, onMore, style }) {
  return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,minHeight:28,minWidth:0,...style}}>
      <h2 style={{...CELL_TITLE,margin:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{title}</h2>
      {aside}
      {onMore && <MoreLink onClick={onMore} />}
    </div>
  );
}

/** « Voir plus › » : gris tant qu'on ne le survole pas — il ne doit pas
    rivaliser avec le titre dont il partage la ligne. */
function MoreLink({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{display:"inline-flex",alignItems:"center",gap:2,flexShrink:0,minHeight:28,padding:"0 2px",background:"none",border:"none",cursor:"pointer",fontFamily:"inherit",...TYPE.label,color:T.textSub,transition:"color var(--dur-fast) var(--ease-out)"}}
      onMouseEnter={e => { e.currentTarget.style.color = T.text; }}
      onMouseLeave={e => { e.currentTarget.style.color = T.textSub; }}
    >
      Voir plus <ChevronRight size={13} strokeWidth={2} aria-hidden />
    </button>
  );
}

/** Flèches du mois : une cible de 28 px pour une icône de 15. */
const MONTH_NAV = {
  width:28, height:28, borderRadius:8, padding:0, border:"none", background:"none",
  cursor:"pointer", color:T.textSub, display:"inline-flex", alignItems:"center", justifyContent:"center",
};

/* La vignette du symbole, son libellé et la table des instruments vivaient ici
   ET dans components/ui/da.jsx — deux copies qui divergeaient. Source unique :
   da.jsx (SYMBOL_LOGOS / symbolLabel / SymbolBadge / SymbolCell). */

/** Montant sur deux tons : partie entière en encre pleine, décimales grisées. */
function HeroAmount({ value }) {
  const text = fmt(value, false);          // ex. "-€98.16"
  const dot = text.lastIndexOf(".");
  const head = dot === -1 ? text : text.slice(0, dot);
  const tail = dot === -1 ? "" : text.slice(dot);
  return (
    <div style={{fontSize:40,fontWeight:500,lineHeight:"31px",letterSpacing:-0.2,whiteSpace:"nowrap"}}>
      <span style={{color:T.text}}>{head}</span>
      <span style={{color:T.numMuted}}>{tail}</span>
    </div>
  );
}

/* ─── Trades récents ─────────────────────────────────────────────────────────
   La ligne elle-même vit dans components/ui/tradeRow.jsx, partagée avec la
   page d'un compte. Sans date ici : la liste ne remonte que quelques heures,
   l'heure suffit, et le jour se lit dans le calendrier juste à côté. */

const RECENT_COUNT = 7;

function RecentTrades({ trades, todayTrades, title, onMore, onOpen }) {
  const list = [...trades].sort(byMostRecent).slice(0, RECENT_COUNT);
  const todayPnl = todayTrades.reduce((s, tr) => s + (Number(tr.pnl) || 0), 0);
  return (
    <div style={{...CARD,flex:1,minHeight:0,display:"flex",flexDirection:"column",gap:4}}>
      <CardHeader title={title} onMore={onMore} />
      <div style={{flex:1,minHeight:0,display:"flex",flexDirection:"column"}}>
        {list.length === 0
          ? <div style={{...TYPE.body,color:T.textMut,padding:"12px 0"}}>{t("dash.noRecentTrades")}</div>
          : list.map((tr, i) => <TradeRow key={tr.id || i} trade={tr} onOpen={onOpen} />)}
      </div>
      {/* Bilan du jour en pied de carte : la liste dit les derniers trades,
          pas forcément ceux d'aujourd'hui — sans lui, une liste pleine un
          jour sans trade laissait croire qu'on avait déjà tradé. */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,margin:"8px -24px -20px",padding:"12px 24px",borderTop:`1px solid ${HAIRLINE}`}}>
        <span style={{...TYPE.label,color:T.textSub}}>
          {t("dash.closedToday").replace("{n}", String(todayTrades.length))}
        </span>
        <span style={{...TYPE.label,fontWeight:500,fontVariantNumeric:"tabular-nums",color: todayTrades.length === 0 ? T.textMut : todayPnl > 0 ? T.pnlPos : todayPnl < 0 ? T.pnlNeg : T.textSub}}>
          {todayTrades.length === 0 ? "—" : `${todayPnl > 0 ? "+" : ""}${fmt(todayPnl, false)}`}
        </span>
      </div>
    </div>
  );
}

export default function DashboardPage({ trades = [], pnlTrades = null, allTrades = [], strategies = [], setPage, onlyFailedTrades = false }) {
  useLang();
  // Le site n'a plus de filtre de dates : le clic sur un jour ouvre simplement
  // la page Trades, qui liste tout l'historique.
  const goToTradesForDate = () => {
    if (typeof setPage === "function") setPage("trades");
  };
  const [hoveredDayIdx, setHoveredDayIdx] = React.useState(null);
  // Mapping trades → stratégies (depuis localStorage)
  const tradeStrategiesData = React.useMemo(() => {
    if (typeof window === "undefined") return {};
    try { return JSON.parse(localStorage.getItem("tao_trade_strategies") || "{}"); }
    catch { return {}; }
  }, []);
  // État des règles cochées par trade × stratégie × règle.
  // Live-updated quand TradesPage (même onglet) émet
  // 'tao:checked-rules-changed', ou quand un autre onglet modifie le storage.
  const [checkedRules, setCheckedRules] = React.useState(() => {
    if (typeof window === "undefined") return {};
    try { return JSON.parse(localStorage.getItem("tao_checked_rules") || "{}"); }
    catch { return {}; }
  });
  React.useEffect(() => {
    const reload = () => {
      try { setCheckedRules(JSON.parse(localStorage.getItem("tao_checked_rules") || "{}")); }
      catch { setCheckedRules({}); }
    };
    const onStorage = (e) => { if (e.key === "tao_checked_rules") reload(); };
    window.addEventListener("tao:checked-rules-changed", reload);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("tao:checked-rules-changed", reload);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const [errorTags, setErrorTags] = React.useState({});
  // Tags par trade partagés avec TradesPage (miroir localStorage de useCloudState)
  const [liquidityTags, setLiquidityTags] = React.useState({});
  const [entryTags, setEntryTags] = React.useState({});
  const [timeframeTags, setTimeframeTags] = React.useState({});
  const [selectedMonth, setSelectedMonth] = React.useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = React.useState(new Date().getFullYear());
  const [selectedDay, setSelectedDay] = React.useState(null);
  const [hoveredChart, setHoveredChart] = React.useState(null);
  const [tooltipPos, setTooltipPos] = React.useState({ x: 0, y: 0 });
  // La période sélectionnée borne ensemble le P&L, ses KPI et sa courbe.
  const PERIODS = [
    { id: "1J" }, { id: "1S" }, { id: "1M" }, { id: "3M" }, { id: "6M" }, { id: "1A" }, { id: "Tout" },
  ];
  const [period, setPeriod] = React.useState("Tout");
  // Largeur réelle de la zone de graphique. La trame de points qui remplit
  // l'aire sous la courbe est un <pattern> SVG : il faut dessiner à l'échelle
  // 1:1, sinon preserveAspectRatio="none" écraserait les points en ellipses.
  const chartRef = React.useRef(null);
  const [chartWidth, setChartWidth] = React.useState(1160);
  /* Largeur passée sous la barre latérale (cf. bleedLeadOf) : la marge de
     fond perdu est portée par le parent de la zone mesurée. */
  const [chartLead, setChartLead] = React.useState(0);
  React.useEffect(() => {
    const el = chartRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(entries => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setChartWidth(w);
      setChartLead(bleedLeadOf(el.parentElement));
    });
    ro.observe(el);
    setChartLead(bleedLeadOf(el.parentElement));
    return () => ro.disconnect();
  }, []);

  const allErrorTags = [
    { id: "poorentry", label: t("errtag.poorentry"), color: TAG_COLORS.red },
    { id: "poorexit", label: t("errtag.poorexit"), color: TAG_COLORS.red },
    { id: "nosltp", label: t("errtag.nosltp"), color: TAG_COLORS.orange },
    { id: "overleveraged", label: t("errtag.overleveraged"), color: TAG_COLORS.orange },
    { id: "ignoredsignal", label: t("errtag.ignoredsignal"), color: TAG_COLORS.purple },
    { id: "badtiming", label: t("errtag.badtiming"), color: TAG_COLORS.red },
    { id: "slttoosmall", label: t("errtag.slttoosmall"), color: TAG_COLORS.orange },
    { id: "wronganalysis", label: t("errtag.wronganalysis"), color: TAG_COLORS.purple }
  ];

  // Catégories ICT/SMC + unité de temps — identiques à TradesPage (pour recouper les stats).
  const allEntryTags = [
    { id: "fvg", label: "FVG", color: TAG_COLORS.blue },
    { id: "ifvg", label: "IFVG", color: TAG_COLORS.green },
    { id: "ob", label: "OB", color: TAG_COLORS.purple },
    { id: "rejectionblock", label: "RB", color: TAG_COLORS.orange }
  ];
  const allLiquidityTags = [
    { id: "pdhpdl", label: "PDH/PDL", color: TAG_COLORS.blue },
    { id: "equalhl", label: "Equal Highs/Lows", color: TAG_COLORS.green },
    { id: "asianhl", label: "Asian H/L", color: TAG_COLORS.orange },
    { id: "sessionhl", label: "Session H/L", color: TAG_COLORS.purple },
    { id: "trendline", label: "Trendline", color: TAG_COLORS.red }
  ];
  const allTimeframeTags = [
    { id: "M1", label: "M1", color: TAG_COLORS.red },
    { id: "M5", label: "M5", color: TAG_COLORS.orange },
    { id: "M15", label: "M15", color: TAG_COLORS.green },
    { id: "H1", label: "H1", color: TAG_COLORS.blue },
    { id: "H4", label: "H4", color: TAG_COLORS.purple }
  ];

  // Load error tags from localStorage
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("tao_error_tags");
      if (saved) {
        const parsed = JSON.parse(saved);
        setErrorTags(parsed);
      }
    } catch (err) {
      console.error("Error loading error tags:", err);
    }
  }, []);

  // Load liquidity / entry / timeframe tags from localStorage (miroir useCloudState)
  React.useEffect(() => {
    const load = (key, setter) => {
      try {
        const saved = localStorage.getItem(key);
        if (saved) setter(JSON.parse(saved));
      } catch (err) {
        console.error(`Error loading ${key}:`, err);
      }
    };
    load("tao_trade_liquidity_tags", setLiquidityTags);
    load("tao_trade_entry_tags", setEntryTags);
    load("tao_trade_timeframe", setTimeframeTags);
  }, []);

  // Pendant que les trades arrivent depuis Supabase, afficher un skeleton
  // plutôt que l'état vide (évite le flash "Aucun trade" puis re-render).
  const { tradesLoading } = useApp();
  if (showSkeleton(tradesLoading && (!trades || trades.length === 0))) {
    /* La page ouvre sur une bande de 112 px qui empile libellé, montant héros et
       variation, avec les pastilles de période à droite — et la courbe se glisse
       DESSOUS, à fond perdu, sur 310 px de tracé. Les trois barres empilées qui
       tenaient lieu de squelette ici faisaient trois fois moins haut : tout le
       reste de la page remontait pendant le chargement, puis redescendait d'un
       coup. Le squelette tient maintenant la bande et le graphe à leur hauteur
       réelle.

       Ces mesures sont REDITES ici : les constantes de la bande vivent plus bas
       dans le composant, après ce garde, et les lire à cet endroit lèverait une
       ReferenceError (zone morte du `const`). Elles portent donc le même nom en
       commentaire, pour que les deux se retrouvent le jour où la maquette
       bouge. */
    const PAD_TOP = 20;                    // TOPBAR_H
    const BAND = PAD_TOP + 112;            // HEAD_BAND
    return (
      <SkeletonScreen gap={48}>
        <div style={{ position: "relative" }}>
          <div style={{
            position: "relative", zIndex: 1, height: BAND, paddingTop: PAD_TOP,
            display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16,
          }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <Skeleton width={104} height={18} />
              <Skeleton width={232} height={31} radius={8} />
              <Skeleton width={340} height={18} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              {[54, 54, 54, 54, 60].map((w, i) => <Skeleton key={i} width={w} height={34} radius={999} />)}
            </div>
          </div>
          {/* Le tracé et sa gouttière basse : 310 + 20, la mesure du vrai SVG. */}
          <Skeleton height={330} radius={12} />
        </div>
        <SkeletonStats count={4} />
        <SkeletonCard><SkeletonList rows={6} /></SkeletonCard>
      </SkeletonScreen>
    );
  }
  // Seuls des comptes en échec ont tradé : on montre des zéros, pas « importez ».
  if ((!trades || trades.length === 0) && !onlyFailedTrades) {
    return (
      <div style={{display:"flex",flexDirection:"column",gap:24,fontFamily:"var(--font-sans)"}} className="anim-1">
        <div style={{...CARD,padding:"64px 40px",textAlign:"center",minHeight:"50vh",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column"}}>
          <div style={{width:48,height:48,borderRadius:12,background:T.accentBg,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:16}}>
            <LayoutGrid size={22} strokeWidth={1.75} color={T.text}/>
          </div>
          <div style={{fontSize:20,fontWeight:500,color:T.text,marginBottom:6}}>{t("dash.noTrades")}</div>
          <div style={{fontSize:14,color:T.textSub,marginBottom:20,maxWidth:380,lineHeight:1.5}}>{t("dash.noTradesSub")}</div>
          <button onClick={()=>setPage?.("add-trade")} style={{display:"inline-flex",alignItems:"center",gap:6,minHeight: 34, padding: "8px 16px",borderRadius:999,background:T.white,color:T.text,fontSize: 13,fontWeight:500,cursor:"pointer",boxShadow:T.elevPill,border:"none",fontFamily:"var(--font-sans)"}}>
            <Plus size={14} strokeWidth={2}/> {t("trades.importBtn")}
          </button>
        </div>
      </div>
    );
  }

  // P&L par jour de la semaine (sur tous les trades, tous mois confondus).
  // Utilise plus bas par la table "Performance par jour".
  const pnlByDay = {0:[], 1:[], 2:[], 3:[], 4:[], 5:[], 6:[]};
  trades.forEach(t => {
    try {
      const d = new Date(t.date);
      if (!isNaN(d.getTime())) {
        const dayOfWeek = d.getDay();
        if (pnlByDay[dayOfWeek]) pnlByDay[dayOfWeek].push(t);
      }
    } catch (e) {}
  });

  // Trades du mois affiché dans le calendrier — servent uniquement aux cases
  // du calendrier et à leurs pourcentages.
  const pnlBase = pnlTrades || trades;
  const monthTrades = pnlBase.filter(t => {
    try {
      const d = new Date(t.date);
      if (isNaN(d.getTime())) return false;
      return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
    } catch (e) {
      return false;
    }
  });
  const monthPnL = monthTrades.reduce((s,t)=>s+t.pnl,0);

  // Les analyses gardent l'historique complet ; les KPI et la courbe ont leur
  // propre fenêtre calendaire ci-dessous.
  const filteredTrades = selectedDay !== null
    ? (pnlByDay[selectedDay] || [])
    : trades;

  const dateKeyOf = (trade) => String(trade?.date || trade?.entry_time || "").slice(0, 10);
  const latestTradeDate = [...pnlBase, ...trades]
    .map(dateKeyOf)
    .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort()
    .slice(-1)[0];
  const [lastYear, lastMonth, lastDay] = (latestTradeDate || "").split("-").map(Number);
  const periodAnchor = latestTradeDate
    ? new Date(lastYear, lastMonth - 1, lastDay)
    : new Date();
  const periodBounds = periodRange(period, 0, periodAnchor);
  const inSelectedPeriod = (trade) => {
    if (!periodBounds) return true;
    const date = dateKeyOf(trade);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const keyOf = (d) => [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
    return date >= keyOf(periodBounds.start) && date <= keyOf(periodBounds.end);
  };
  const periodStatTrades = trades.filter(inSelectedPeriod);
  const periodPnlTrades = pnlBase.filter(inSelectedPeriod);
  const curveTrades = selectedDay !== null
    ? periodPnlTrades.filter(t => {
        const date = dateKeyOf(t);
        const [year, month, day] = date.split("-").map(Number);
        return date && new Date(year, month - 1, day).getDay() === selectedDay;
      })
    : periodPnlTrades;
  const periodStatDayTrades = selectedDay !== null
    ? periodStatTrades.filter(t => {
        const date = dateKeyOf(t);
        const [year, month, day] = date.split("-").map(Number);
        return date && new Date(year, month - 1, day).getDay() === selectedDay;
      })
    : periodStatTrades;

  const totalPnL = curveTrades.reduce((s,t)=>s+t.pnl,0);
  const wins = periodStatDayTrades.filter(t=>t.pnl>0);
  const losses = periodStatDayTrades.filter(t=>t.pnl<0);
  const winCount = wins.length;
  const lossCount = losses.length;
  const winRate = ((winCount/(winCount+lossCount||1))*100).toFixed(1);
  const profitFactor = (wins.reduce((s,t)=>s+t.pnl,0)/Math.abs(losses.reduce((s,t)=>s+t.pnl,0)||1)).toFixed(2);

  // Jours tradés : dates locales distinctes, sur la même base que le winrate.
  // Clé locale et non `toISOString()` : un trade du soir basculerait sinon au
  // lendemain UTC et compterait un jour de trop.
  const tradingDays = new Set(periodStatDayTrades.map(dateKeyOf).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date))).size;

  // WR Today = winrate sur les trades d'aujourd'hui
  const todayIso = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; })();
  const todayTrades = (allTrades || []).filter(tr => (tr.date || "").slice(0,10) === todayIso);
  const todayWins = todayTrades.filter(t => t.pnl > 0).length;
  const todayLosses = todayTrades.filter(t => t.pnl < 0).length;
  const wrToday = (todayWins + todayLosses) > 0
    ? ((todayWins / (todayWins + todayLosses)) * 100).toFixed(1)
    : "0.0";
  const avgWin = wins.length ? wins.reduce((s,t)=>s+t.pnl,0)/wins.length : 0;
  const avgLoss = losses.length ? losses.reduce((s,t)=>s+t.pnl,0)/losses.length : 0;
  const maxWin = filteredTrades.length ? Math.max(...filteredTrades.map(t=>t.pnl)) : 0;
  const maxLoss = filteredTrades.length ? Math.min(...filteredTrades.map(t=>t.pnl)) : 0;

  // P&L by hour
  const pnlByHour = {};
  trades.forEach(t => {
    try {
      const d = new Date(t.date);
      if (!isNaN(d.getTime())) {
        const hour = d.getHours();
        if (!pnlByHour[hour]) pnlByHour[hour] = 0;
        pnlByHour[hour] += t.pnl;
      }
    } catch (e) {}
  });

  const dayLabels = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  // Calendar heatmap for selected month
  const year = selectedYear;
  const month = selectedMonth;
  let firstDay = new Date(year, month, 1).getDay();
  firstDay = firstDay === 0 ? 6 : firstDay - 1;  // Convertir pour calendrier commençant lundi
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const calendarDays = [];
  
  for (let i = 0; i < firstDay; i++) calendarDays.push(null);
  for (let i = 1; i <= daysInMonth; i++) calendarDays.push(i);

  const dayPnLMap = {};
  pnlBase.forEach(t => {
    try {
      const d = new Date(t.date);
      if (!isNaN(d.getTime()) && d.getMonth() === month && d.getFullYear() === year) {
        const day = d.getDate();
        if (!dayPnLMap[day]) dayPnLMap[day] = 0;
        dayPnLMap[day] += t.pnl;
      }
    } catch (e) {}
  });



  // IDs de stratégie d'un trade — trois formats de clé possibles selon l'âge
  // du rattachement. Partagé par le Tao Score et « Win rate par type de trade ».
  const strategyIdsOf = (t) => {
    if (t.id && tradeStrategiesData[t.id]) return tradeStrategiesData[t.id];
    if (t.date && t.symbol && t.entry != null) {
      const k1 = `${t.date}${t.symbol}${t.entry}`;
      const k2 = `${t.date}${t.symbol}${parseFloat(t.entry).toFixed(2)}`;
      return tradeStrategiesData[k1] || tradeStrategiesData[k2] || [];
    }
    return [];
  };


  // Courbe P&L de la période sélectionnée, cumulée à partir de zéro.
  const sortedTrades = [...curveTrades].sort((a,b)=>new Date(a.date)-new Date(b.date));
  const dailyPnL = {};
  // Nombre de trades par jour, porté par chaque point de la courbe.
  const dailyCount = {};
  sortedTrades.forEach(t=>{
    try {
      const dateKey = dateKeyOf(t);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      if (!dailyPnL[dateKey]) dailyPnL[dateKey] = 0;
      dailyPnL[dateKey] += Number(t.pnl) || 0;
      dailyCount[dateKey] = (dailyCount[dateKey] || 0) + 1;
    } catch (e) {}
  });

  const pnlCurve = [];
  let cum = 0;
  const sortedDates = Object.keys(dailyPnL).sort();
  // Point zéro au début de la période (ou à la veille du premier trade pour « Tout »).
  if (sortedDates.length > 0) {
    const first = periodBounds ? new Date(periodBounds.start) : new Date(`${sortedDates[0]}T00:00:00`);
    if (!periodBounds) first.setDate(first.getDate() - 1);
    const anchorDate = [
      first.getFullYear(),
      String(first.getMonth() + 1).padStart(2, "0"),
      String(first.getDate()).padStart(2, "0"),
    ].join("-");
    pnlCurve.push({ cum: 0, pnl: 0, count: 0, date: anchorDate });
  }
  /* Sur une journée, un point par jour n'en ferait qu'un : la séance se trace
     trade par trade, comme la courbe d'un compte. Au-delà, la maille reste le
     jour — ce graphe-là compare des séances entre elles. */
  if (period === "1J") {
    cumulativeByTrade(curveTrades).forEach(p => {
      pnlCurve.push({ cum: p.cum, pnl: p.delta, count: 1, date: p.date, label: p.label });
    });
  } else {
    sortedDates.forEach(date=>{
      cum += dailyPnL[date];
      pnlCurve.push({cum, pnl:dailyPnL[date], count:dailyCount[date] || 0, date});
    });
  }

  // Symbol stats
  const symbolStats = {};
  filteredTrades.forEach(t => {
    if (!symbolStats[t.symbol]) symbolStats[t.symbol] = {pnl:0,trades:0,wins:0};
    symbolStats[t.symbol].pnl += t.pnl;
    symbolStats[t.symbol].trades++;
    if (t.pnl > 0) symbolStats[t.symbol].wins++;
  });
  const topSymbols = Object.entries(symbolStats).sort((a,b)=>b[1].trades-a[1].trades).slice(0,5);
  
  // Prepare day labels
  const dayLabelsFull = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  const dayLabelsFr = ["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];

  // Winrate + P&L par valeur de catégorie. `getTags(trade)` renvoie la liste
  // des ids de tags du trade (valeur unique → tableau à 1 élément).
  const categoryStats = (items, getTags) =>
    items
      .map(item => {
        const matched = filteredTrades.filter(tr => getTags(tr).includes(item.id));
        const count = matched.length;
        const wins = matched.filter(tr => tr.pnl > 0).length;
        const pnl = matched.reduce((s, tr) => s + tr.pnl, 0);
        return { ...item, count, wins, pnl, winrate: count ? (wins / count) * 100 : 0 };
      })
      .filter(r => r.count > 0)
      .sort((a, b) => b.pnl - a.pnl);

  const entryStats = categoryStats(allEntryTags, tr => entryTags[tr.id] || []);
  const liquidityStats = categoryStats(allLiquidityTags, tr => liquidityTags[tr.id] || []);
  const timeframeStats = categoryStats(allTimeframeTags, tr => {
    const v = timeframeTags[tr.id];
    return v ? [v] : [];
  });


  /* ── Marge du haut, alignée sur le reste du site ───────────────────────────
     Ailleurs, le premier élément d'une page tombe sous la seule barre du haut
     (20 px) : le conteneur qui défile est à padding-top 0 et les pages ne
     posent plus de retrait à elles.

     Le tableau de bord, lui, garde sa barre du haut à hauteur NULLE pour que la
     courbe du P&L monte jusqu'au bord de la fenêtre. Il réintègre donc ces
     20 px ici, dans la bande haute : le graphique continue de coller au bord,
     mais le chiffre héros tombe exactement à la hauteur du premier élément des
     autres pages.

     Ce chiffre valait 82 px (20 + 14 de retrait + 48 d'écart de section) du
     temps où chaque page ouvrait sur une barre d'en-tête VIDE — une div à zéro
     qui consommait quand même un `gap`, et poussait tout le contenu vers le
     bas. Ces barres ont été supprimées ; il ne reste que la barre du haut. */
  const TOPBAR_H = 20;      // hauteur de la barre du haut ailleurs sur le site
  const HEAD_PAD_TOP = TOPBAR_H;

  /* Bande haute du bloc de tête : le chiffre héros l'occupe, la courbe passe
     dessous (elle ne commence à tracer qu'à `topY = HEAD_BAND`). Les deux
     valeurs sont partagées, c'est ce qui garantit qu'ils se rejoignent. */
  const HEAD_BAND = HEAD_PAD_TOP + 112;
  /* Les traits verticaux du fond ne montent pas jusqu'en haut : ils s'arrêtent
     sous le chiffre héros, qui doit se lire sur un fond nu. */
  const GRID_TOP = HEAD_BAND - 24;

  /* Plus de retrait haut : le bloc de tête (courbe + chiffre héros) doit toucher
     le bord supérieur de la zone de contenu — la barre du haut est mise à
     hauteur nulle en desktop pour cette page seule (cf. DashboardNew). */
  return (
    <div style={{display:"flex",flexDirection:"column",gap:48,fontFamily:"var(--font-sans)"}} className="anim-1">

      {/* ═══ P&L TOTAL + COURBE ═══════════════════════════════════════════════
          Le chiffre héros reste dans le FLUX de la page : sa marge est donc
          celle de tous les autres blocs, par construction — aucun calcul, donc
          aucun décalage possible. C'est la courbe qui vient se glisser dessous,
          par un retrait vertical, et qui part seule à fond perdu vers la gauche.
          Aucune carte, aucune bordure. */}
      <div style={{position:"relative"}}>

        {/* Chiffre héros + pastilles de période — bande haute du bloc. */}
        <div style={{
          position:"relative", zIndex:1, height:HEAD_BAND, paddingTop:HEAD_PAD_TOP,
          display:"flex", alignItems:"flex-start", justifyContent:"space-between",
          gap:16, flexWrap:"nowrap", pointerEvents:"none",
        }}>
          {/* Les repères de base empilés : le P&L net en héros, winrate, jours
              tradés et profit factor en une ligne discrète dessous. À côté du
              héros, en même taille, ils lui disputaient le regard. Pas de delta
              de période : sur « Tout » il redisait le P&L au centime près. */}
          <div style={{display:"flex",flexDirection:"column",gap:8,minWidth:0}}>
            <div style={CELL_TITLE}>{t("dash.kpi.netPnL")}</div>
            <HeroAmount value={totalPnL} />
            {/* Les repères en cellules de bandeau, sans carte — elles flottent
                sur la courbe : titre en petites capitales, chiffre dessous,
                un filet entre deux. La même lecture que la fiche d'un compte,
                sans l'aplat d'une carte qui masquerait le tracé. */}
            <div style={{display:"flex",alignItems:"stretch",marginTop:8,whiteSpace:"nowrap"}}>
              {[
                { label: t("dash.kpi.winRate"), value: `${winRate}%` },
                { label: t("dash.kpi.tradingDays"), value: tradingDays },
                { label: t("dash.kpi.profitFactor"), value: profitFactor },
              ].map((k, i) => (
                <span key={k.label} style={{
                  display:"inline-flex",flexDirection:"column",gap:3,
                  paddingLeft: i > 0 ? 20 : 0, paddingRight: 20,
                  borderLeft: i > 0 ? `1px solid ${HAIRLINE}` : "none",
                }}>
                  <span style={CELL_TITLE}>{k.label}</span>
                  <span style={{...TYPE.callout,...TABULAR,color:T.text,fontWeight:500}}>{k.value}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Fenêtre temporelle (maquette). Jamais de retour à la ligne : les six
              pastilles passeraient sur une 2ᵉ rangée, dans la zone de tracé. Sur
              écran étroit elles défilent horizontalement. */}
          <div className="scroll-thin" style={{display:"flex",alignItems:"center",gap:4,flexWrap:"nowrap",maxWidth:"100%",overflowX:"auto",flexShrink:0,pointerEvents:"auto"}}>
            {PERIODS.map(p => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  aria-pressed={active}
                  style={{
                    padding: "8px 16px", minHeight: 34, borderRadius:999, border:"none",
                    background: active ? T.white : "transparent",
                    boxShadow: active ? T.elevPill : "none",
                    color: T.text, opacity: active ? 1 : 0.6,
                    fontSize: 13, lineHeight:"18.6px", cursor:"pointer", fontFamily:"inherit",
                    transition:"background 140ms ease, opacity 140ms ease",
                  }}
                >
                  {p.id}
                </button>
              );
            })}
          </div>
        </div>

        {pnlCurve.length > 1 ? (
          (() => {
            /* Géométrie. La zone de tracé ne démarre qu'à `topY` : au-dessus,
               `HEAD_BAND` px passent sous le chiffre héros, que la courbe
               rejoint par un retrait vertical. On dessine à l'échelle 1:1
               (W = largeur mesurée) pour que la trame reste circulaire. */
            const plotH = 310;
            const topY = HEAD_BAND, plotBottom = HEAD_BAND + plotH, H = plotBottom + 20;
            const W = chartWidth;
            const maxCum = Math.max(...pnlCurve.map(x => x.cum));
            const minCum = Math.min(...pnlCurve.map(x => x.cum));
            const span = (maxCum - minCum) || 1;
            /* Le premier vrai point démarre après la barre latérale : posé au
               bord, il tombait dessous, hors de portée du survol. La courbe y
               arrive à plat, en simple départ visuel. */
            const lead = Math.min(chartLead, Math.max(0, W - 240));
            /* À droite, le dernier point s'arrête avant la colonne des
               graduations : la courbe ne passe plus sur les chiffres. */
            const padR = 60;
            const xFor = (i) => lead + (i / (pnlCurve.length - 1 || 1)) * (W - lead - padR);
            const yFor = (v) => plotBottom - ((v - minCum) / span) * plotH;
            const points = pnlCurve.map((p, i) => [xFor(i), yFor(p.cum)]);
            const pathD = (lead > 0 ? `M 0 ${points[0][1]} ` : "")
              + points.map((p, i) => `${i === 0 && lead === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ");
            // Aire fermée sous la courbe : c'est elle qui porte la trame.
            const areaD = `${pathD} L ${points[points.length - 1][0]} ${H} L ${lead > 0 ? 0 : points[0][0]} ${H} Z`;

            /* Seuil d'opacité « après le curseur » : son abscisse, en fraction de
               la largeur. `null` hors survol = aucun masque. */
            const fadeRatio = hoveredChart !== null && points[hoveredChart]
              ? points[hoveredChart][0] / (W || 1)
              : null;
            /* Le même seuil en masque CSS, pour les calques posés hors du SVG. La
               largeur de référence est indispensable : les filets de graduation
               s'arrêtent avant leur libellé, donc un masque en pourcentages y
               couperait plusieurs dizaines de pixels avant celui de la courbe, et
               la démarcation se dédoublerait à l'écran. */
            const fade = hoverFadeStyle(fadeRatio, W);
            /* Les libellés hors du SVG ne peuvent pas être masqués comme la
               courbe : on bascule leur opacité selon qu'ils tombent avant ou après
               le curseur. */
            const dimAfter = (pct) =>
              fadeRatio != null && pct / 100 > fadeRatio ? HOVER_FADE.rest : 1;

            // Graduations : 4 paliers réguliers entre le min et le max, chacun
            // aligné sur la valeur qu'il désigne (donc sur la zone de tracé).
            const fmtTick = (v) => {
              const sign = v < 0 ? "-" : "";
              const abs = Math.abs(v);
              if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
              return `${sign}${Math.round(abs)}`;
            };
            const ticks = Array.from({ length: GRID_TICKS }, (_, i) => {
              const ratio = i / (GRID_TICKS - 1);
              return { value: maxCum - ratio * span, top: topY - 7 + ratio * plotH };
            });


            return (
              /* La courbe remonte de toute la bande haute pour se glisser sous le
                 chiffre héros, et part seule à fond perdu vers la gauche : le
                 texte, lui, garde la marge de la page. */
              <div style={{
                display:"flex", flexDirection:"column", gap:12,
                marginTop: -HEAD_BAND,
                marginLeft: "calc(-1 * var(--content-left, 40px))",
              }}>
                <div
                  ref={chartRef}
                  style={{position:"relative",width:"100%",height:H}}
                  onMouseLeave={() => setHoveredChart(null)}
                >
                  {/* Quadrillage OUVERT : 3 rectangles en largeur, de tailles
                      inégales (le premier plus étroit), aucun fermé. Seuls les
                      traits INTÉRIEURS sont tracés — rien aux bords, donc le
                      premier rectangle paraît avoir commencé avant le cadre et
                      le dernier se poursuivre après. Le masque CSS reprend, au
                      pixel, le seuil d'opacité appliqué à la courbe côté SVG :
                      ces traits sont en HTML, hors d'atteinte d'un masque SVG. */}
                  <div style={{position:"absolute",inset:0,pointerEvents:"none",...(fade || {})}}>
                    {GRID_COLUMN_STOPS.map(pct => (
                      <span key={pct} style={{position:"absolute",top:GRID_TOP,bottom:0,left:`${pct}%`,width:1,background:T.text,opacity:0.05}} />
                    ))}
                  </div>

                  {/* Repères de valeur — libellé à droite ; trait uniquement
                      pour les repères INTERMÉDIAIRES, et arrêté avant le
                      libellé : les cases du haut, du bas et de droite restent
                      ouvertes. Seul le trait est masqué au survol : le libellé,
                      lui, reste lisible même du côté estompé. */}
                  <div style={{position:"absolute",inset:0,pointerEvents:"none"}}>
                    {ticks.map((tk, i) => {
                      const inner = i > 0 && i < ticks.length - 1;
                      return (
                        <div key={i} style={{position:"absolute",left:0,right:0,top:tk.top,height:14,display:"flex",alignItems:"center",gap:8}}>
                          <span style={{flex:1,height:1,background:inner?T.text:"transparent",opacity:0.05,...(fade || {})}} />
                          <span style={{fontSize:14,color:T.text,opacity:0.4,lineHeight:1,whiteSpace:"nowrap"}}>
                            {fmtTick(tk.value)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Courbe + trame de l'aire */}
                  <svg
                    width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}
                    preserveAspectRatio="none"
                    style={{display:"block",position:"absolute",inset:0,overflow:"visible"}}
                  >
                    <defs>
                      {/* Trame de l'aire sous la courbe : points à la couleur
                          de la courbe, estompés vers le bas — l'aire s'efface
                          au lieu de s'arrêter net sur le bord inférieur. */}
                      <AreaDotsDefs id="dash-area" color={T.kraken} top={topY} bottom={plotBottom} width={W} height={H} />
                      {/* Seuil d'opacité de ce qui suit le curseur. */}
                      <HoverFadeDefs id="dash-area" ratio={fadeRatio} width={W} height={H} />
                    </defs>
                    {/* Aire + courbe masquées ensemble : un seul masque pour les
                        deux, appliqué au groupe — l'aire porte déjà le sien (la
                        trame), et un élément ne peut en porter qu'un. */}
                    <g mask={hoverFadeMask("dash-area", fadeRatio)}>
                      <path d={areaD} {...areaDotsFill("dash-area")} stroke="none" />
                      {(() => {
                        const [lx, ly] = points[points.length - 1];
                        return <AreaDotsTail id="dash-area" x={lx} y={ly} width={W} height={H} />;
                      })()}
                      <path
                        d={pathD}
                        stroke={T.kraken}
                        strokeWidth="4"
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                    {/* Hors du groupe : le repère du curseur reste à pleine encre
                        — c'est lui qui matérialise la démarcation. */}
                    {hoveredChart !== null && points[hoveredChart] && (
                      <line
                        x1={points[hoveredChart][0]} y1={topY}
                        x2={points[hoveredChart][0]} y2={plotBottom}
                        stroke={T.kraken} strokeWidth="1" strokeDasharray="3 3"
                        vectorEffect="non-scaling-stroke" pointerEvents="none"
                      />
                    )}
                    {/* Zones de capture bornées à [0, W] : le <svg> est en
                        overflow:visible, et sur une courbe à deux points la
                        demi-cellule de débord atteindrait W/2 au-delà du bord —
                        invisible en desktop (le conteneur clippe) mais capable
                        d'ouvrir un scroll horizontal en mobile, où ce clip est
                        désactivé. */}
                    {points.map((point, i) => {
                      const cellW = (W - lead - padR) / Math.max(pnlCurve.length - 1, 1);
                      const x0 = Math.max(0, point[0] - cellW / 2);
                      const x1 = Math.min(W, point[0] + cellW / 2);
                      return (
                        <rect
                          key={`hover-${i}`}
                          x={x0}
                          y={topY}
                          width={Math.max(0, x1 - x0)}
                          height={H - topY}
                          fill="transparent"
                          style={{cursor:"pointer"}}
                          onMouseEnter={() => {
                            setHoveredChart(i);
                            setTooltipPos({ x: point[0], y: point[1] });
                          }}
                        />
                      );
                    })}
                  </svg>

                  {/* Tooltip */}
                  {hoveredChart !== null && pnlCurve[hoveredChart] && (() => {
                    const p = pnlCurve[hoveredChart];
                    const leftPct = (xFor(hoveredChart) / W) * 100;
                    const topPct = (yFor(p.cum) / H) * 100;
                    const flip = leftPct > 60;
                    const d = new Date(p.date);
                    // Les points d'une journée portent leur heure : deux trades du même jour.
                    const label = p.label || (isNaN(d.getTime())
                      ? p.date
                      : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }));
                    return (
                      <div style={{
                        position:"absolute",
                        left:`${leftPct}%`,
                        top:`${topPct}%`,
                        transform:`translateY(-100%) translateY(-12px) ${flip ? "translateX(-100%) translateX(-8px)" : "translateX(8px)"}`,
                        background:T.white,
                        borderRadius:8,
                        boxShadow:T.elevCard,
                        padding:"8px 10px",
                        pointerEvents:"none",
                        zIndex:20,
                        whiteSpace:"nowrap",
                        fontFamily:"var(--font-sans)",
                      }}>
                        <div style={{fontSize:12,color:T.textSub,marginBottom:4}}>{label}</div>
                        <div style={{fontSize:14,fontWeight:500,color:p.cum > 0 ? T.pnlPos : p.cum < 0 ? T.pnlNeg : T.text}}>
                          {p.cum > 0 ? "+" : ""}{fmt(p.cum, false)}
                        </div>
                      </div>
                    );
                  })()}
                </div>

              </div>
            );
          })()
        ) : (
          /* Plus de compensation à gauche : ce bloc est dans le flux normal,
             comme le chiffre héros au-dessus. */
          <div style={{height:200,display:"flex",alignItems:"center",justifyContent:"center",background:T.accentBg,borderRadius:8,color:T.textMut}}>
            {t("dash.noData")}
          </div>
        )}
      </div>

      {/* ═══ JOURNÉE ═════════════════════════════════════════════════════════
          Juste sous la courbe : la séance du jour se lit avant le mois.
          Impacts, performance par jour et tao score ont quitté le tableau de
          bord : la page Trades et la Journée les portent déjà. */}
      <DayFlowSummary
        trades={trades}
        onOpen={() => setPage?.("trading-day")}
        header={<CardHeader title={t("nav.dailyFlow")} onMore={() => setPage?.("trading-day")} />}
      />

      {/* ═══ CALENDRIER · TRADES ══════════════════════════════════════════
          Sous la courbe : le mois et les derniers trades côte à côte. */}
      <div style={{display:"flex",flexDirection:"column",gap:20}}>
        {/* Calendrier sur deux tiers : à cette largeur, des cases carrées
            feraient un mois de 700 px de haut — elles passent en 16:10. */}
        <div className="tao-dash-main" style={{display:"grid",gridTemplateColumns:"minmax(0,2fr) minmax(0,1fr)",gap:20,alignItems:"stretch"}}>
          {/* Calendrier P&L */}
          <div style={{display:"flex",flexDirection:"column",gap:16,minWidth:0}}>
            {/* Aucune hauteur imposée : les jours sont des carrés (aspect-ratio
                1), la hauteur du mois découle donc de la largeur de la colonne. */}
            <div style={{...CARD,flex:1,display:"flex",flexDirection:"column",gap:12}}>
              {/* La navigation du mois loge à droite du titre : elle
                  occupait déjà une rangée à elle, centrée, qui ne disait rien
                  de plus qu'un en-tête. */}
              <CardHeader
                title={t("dash.calendar")}
                aside={
                  <div style={{display:"inline-flex",alignItems:"center",gap:4,flexShrink:0}}>
                    <button
                      type="button"
                      aria-label="Mois précédent"
                      onClick={() => {
                        if (selectedMonth === 0) { setSelectedMonth(11); setSelectedYear(selectedYear - 1); }
                        else setSelectedMonth(selectedMonth - 1);
                      }}
                      style={MONTH_NAV}
                    >
                      <ChevronLeft size={15} strokeWidth={1.75} />
                    </button>
                    <span style={{...TYPE.label,color:T.textSub,minWidth:96,textAlign:"center",fontVariantNumeric:"tabular-nums"}}>
                      {new Date(year, month).toLocaleString("en-US", { month: "long", year: "numeric" })}
                    </span>
                    <button
                      type="button"
                      aria-label="Mois suivant"
                      onClick={() => {
                        if (selectedMonth === 11) { setSelectedMonth(0); setSelectedYear(selectedYear + 1); }
                        else setSelectedMonth(selectedMonth + 1);
                      }}
                      style={MONTH_NAV}
                    >
                      <ChevronRight size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                }
              />

              {/* Grille du mois */}
              <div style={{flex:1,minHeight:0}}>
                <div style={{
                  display:"grid",
                  gridTemplateColumns:"repeat(7,minmax(0,1fr))",
                  /* Rangées dimensionnées par leur contenu : ce sont les cases,
                     carrées, qui donnent la hauteur. Des rangées en 1fr sur une
                     hauteur imposée les auraient rendues rectangulaires. */
                  gridAutoRows:"auto",
                  /* 6 : avec des coins de 8, un écart de 3 collait les cases
                     au point que les arrondis se touchaient presque. */
                  gap:6,
                }}>
                  {["L","M","M","J","V","S","D"].map((d, idx) => (
                    <div key={`h-${idx}`} style={{display:"flex",alignItems:"center",justifyContent:"center"}}>
                      <span style={{fontSize:10,lineHeight:"12.4px",color:T.textMut,textAlign:"center"}}>{d}</span>
                    </div>
                  ))}
                  {calendarDays.map((day, i) => {
                    if (!day) return <div key={`e-${i}`} />;
                    const pnl = dayPnLMap[day] || 0;
                    const dayIso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                    const clickable = pnl !== 0;
                    const pct = monthPnL !== 0 ? Math.abs((pnl / monthPnL) * 100) : 0;
                    /* Même palette que la page Calendrier (DayCell) : aplat très
                       léger `*Surface` plutôt que le `*Bg` à 20 %, montant en
                       `*Text`, sous-ligne en `*Sub` atténuée. Les deux
                       calendriers se lisaient sinon comme deux composants. */
                    const bg = pnl > 0 ? T.calPosSurface : pnl < 0 ? T.calNegSurface : T.calEmptyBg;
                    const fg = pnl > 0 ? T.calPosText : pnl < 0 ? T.calNegText : T.calEmptyText;
                    const subFg = pnl > 0 ? T.calPosSub : pnl < 0 ? T.calNegText : T.calEmptyText;
                    return (
                      <div
                        key={`d-${i}`}
                        onClick={clickable ? () => goToTradesForDate(dayIso) : undefined}
                        className="tao-dash-day"
                        title={clickable ? `${day} — ${fmt(pnl, true)} · ${pct.toFixed(1)}%` : undefined}
                        style={{
                          /* 8 et non 3 : depuis que le calendrier tient deux
                             tiers de page, les cases font ~110 px et un coin de
                             3 px les rendait presque carrées, en rupture avec
                             les cartes arrondies qui les entourent. */
                          background:bg, borderRadius:8,
                          aspectRatio:"16 / 10",
                          display:"flex", flexDirection:"column",
                          alignItems:"center", justifyContent:"center",
                          color:fg, cursor: clickable ? "pointer" : "default",
                          transition:"box-shadow .15s ease", minWidth:0, overflow:"hidden",
                        }}
                        onMouseEnter={clickable ? (e) => { e.currentTarget.style.boxShadow = TILE_HOVER; } : undefined}
                        onMouseLeave={clickable ? (e) => { e.currentTarget.style.boxShadow = "none"; } : undefined}
                      >
                        {pnl !== 0 ? (
                          <>
                            {/* Deux écritures du même montant, l'une ou l'autre
                                montrée selon la largeur RÉELLE de la case
                                (container query, globals.css) : la colonne du
                                calendrier va de 40 px par jour en trois colonnes
                                à plus du double en une seule. Les centimes, eux,
                                ne passent jamais — ils sont dans l'info-bulle. */}
                            <span className="tao-dash-day-full" style={{fontSize:13,lineHeight:"16px",whiteSpace:"nowrap",fontVariantNumeric:"tabular-nums",letterSpacing:"-0.01em"}}>{fmtInt(pnl, true)}</span>
                            <span className="tao-dash-day-short" style={{fontSize:11,lineHeight:"14px",whiteSpace:"nowrap",fontVariantNumeric:"tabular-nums",letterSpacing:"-0.02em"}}>{fmtCompact(pnl, true)}</span>
                            <span className="tao-dash-day-pct" style={{fontSize:10,lineHeight:"13px",whiteSpace:"nowrap",fontVariantNumeric:"tabular-nums",color:subFg,opacity:0.6}}>{pct.toFixed(pct >= 10 ? 0 : 1)}%</span>
                          </>
                        ) : (
                          <span style={{fontSize:13,lineHeight:"16px",fontVariantNumeric:"tabular-nums"}}>{day}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          <div style={{display:"flex",flexDirection:"column",minWidth:0}}>
          {/* Trades récents */}
          {(() => {
            const source = selectedDay !== null ? (pnlByDay[selectedDay] || []) : filteredTrades;
            const today = (() => {
              const d = new Date();
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            })();
            return (
              <RecentTrades
                trades={source}
                todayTrades={pnlBase.filter(tr => String(tr?.date || "").slice(0, 10) === today)}
                title={selectedDay !== null
                  ? t("trades.tradesOfDay").replace("{day}", [t("wd.monday"),t("wd.tuesday"),t("wd.wednesday"),t("wd.thursday"),t("wd.friday"),t("wd.saturday"),t("wd.sunday")][selectedDay])
                  : t("dash.recentTrades")}
                onMore={() => setPage?.("trades")}
                onOpen={() => setPage?.("trades")}
              />
            );
          })()}
          </div>
        </div>
      </div>

      {/* ═══ ANALYSE · ÉMOTIONS ═══════════════════════════════════════════
          Après le mois : ce que disent les étiquettes posées pendant le
          recap. L'historique complet, comme les autres lectures — sur une
          semaine, chaque étiquette n'aurait que deux ou trois trades. */}
      <TagInsights trades={trades} />

    </div>
  );
}