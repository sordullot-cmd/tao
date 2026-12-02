"use client";

import React from "react";
import { Check, ChevronDown, Flag, Plus, Target, X } from "lucide-react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { t, getLang, useLang } from "@/lib/i18n";
import { fmt } from "@/lib/ui/format";
import { getLocalDateString } from "@/lib/dateUtils";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { noteTitle } from "@/lib/notes/markdown";
import {
  GRADES,
  appliedGoalSets,
  dayEntry,
  isTradeRecapped,
  mergeExecutions,
  perAccount,
  tradeDayKey,
  tradesOfDay,
} from "@/lib/tradingDay";
import { evaluateGoal, goalProgress, metricOf, opOf, OP_SYMBOL, periodOf } from "@/lib/sessionGoals";
import {
  TRADING_WEEK_CLOUD_KEY,
  TRADING_WEEK_KEY,
  addObjective,
  averageGrade,
  byDirection,
  byHour,
  bySymbol,
  closeWeek,
  isWeekReviewTime,
  normalizeWeekStore,
  removeObjective,
  reopenWeek,
  setObjectiveStatus,
  setReviewField,
  setWeekGrade,
  shiftWeek,
  weekDates,
  weekEntry,
  weekInsights,
  weekKeyOf,
  weekStats,
} from "@/lib/tradingWeek";
import { CARD, CELL_TITLE, SPLIT, SPLIT_CELL } from "@/components/ui/da";
import { Input, PillButton } from "@/components/ui/form";
import DictatableTextarea from "@/components/MicDictateButton";

/* ---------------------------------------------------------------------------
   Bilan de la semaine — ce que devient la page Journée une fois le marché
   fermé pour le week-end.

   Le samedi, il n'y a plus de tâche à cocher ni de trade à relire : la page
   qui les proposait n'avait plus rien à dire. On y relit à la place les cinq
   journées d'un bloc — chiffres, journaux, notes —, on en tire ce qu'elles
   apprennent, et on fixe la suite. L'ordre de la page est celui de ce
   travail : constater, comprendre, juger, décider.

   Aucune donnée n'est recopiée : les grades, les clôtures, les journaux et
   les recaps sont ceux que la journée a écrits (cf. lib/tradingWeek).
   ------------------------------------------------------------------------- */

const pnlColor = (v) => (v > 0 ? T.pnlPos : v < 0 ? T.pnlNeg : T.textSub);
const signed = (v) => `${v > 0 ? "+" : ""}${fmt(v, false)}`;
const fill = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(key));
const locale = () => (getLang() === "en" ? "en-US" : "fr-FR");
const dayDate = (iso, opts) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), opts);
const bodyOf = (content) => {
  const lines = String(content || "").split("\n");
  const first = lines.findIndex(l => l.trim());
  return lines.slice(first + 1).join("\n").trim();
};

/** Vrai pendant la fermeture du week-end ; relu chaque minute, pour que la page bascule d'elle-même vendredi soir. */
export function useWeekReviewTime() {
  const [on, setOn] = React.useState(() => isWeekReviewTime());
  React.useEffect(() => {
    const id = setInterval(() => setOn(isWeekReviewTime()), 60_000);
    return () => clearInterval(id);
  }, []);
  return on;
}

/** Le magasin de la semaine, normalisé, et son écriture. */
export function useTradingWeek() {
  const [raw, setRaw] = useCloudState(TRADING_WEEK_KEY, TRADING_WEEK_CLOUD_KEY, null);
  const store = React.useMemo(() => normalizeWeekStore(raw), [raw]);
  const update = React.useCallback((fn) => setRaw(prev => fn(normalizeWeekStore(prev))), [setRaw]);
  return { store, update };
}

/* ── Rappel dans la vue Journée ──────────────────────────────────────────── */

/* Les objectifs de la semaine, rappelés au-dessus de la journée. Fixés le
   week-end, ils seraient sinon oubliés dès le lundi matin — le moment même
   où ils doivent servir. Rien à cocher ici : on les juge au bilan, pas au
   fil de l'eau. */
export function WeekObjectivesStrip({ onOpenWeek }) {
  useLang();
  const { store } = useTradingWeek();
  const [key] = React.useState(() => weekKeyOf(getLocalDateString()));
  const objectives = weekEntry(store, key).objectives;
  if (!objectives.length) return null;
  return (
    <section
      aria-label={t("week.thisWeekGoals")}
      style={{ ...CARD, padding: "12px 20px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <Target size={14} aria-hidden style={{ color: T.brand }} />
        <span style={CELL_TITLE}>{t("week.thisWeekGoals")}</span>
      </span>
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", listStyle: "none", margin: 0, padding: 0, flex: 1, minWidth: 0 }}>
        {objectives.map(o => (
          <li key={o.id} style={{ ...TYPE.body, color: T.text, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span aria-hidden style={{ width: 4, height: 4, borderRadius: "50%", background: T.textMut }} />
            {o.text}
          </li>
        ))}
      </ul>
      {onOpenWeek && (
        <button type="button" onClick={onOpenWeek} style={LINK_BTN}>{t("week.openReview")}</button>
      )}
    </section>
  );
}

/* ── La page ─────────────────────────────────────────────────────────────── */

/**
 * @param {{ trades: any[], weekKey: string, dayStore: any, notes: any[], sessionNotes: Record<string,string>, recapState: any }} props
 */
export default function WeekReview({ trades = [], weekKey, dayStore, notes = [], sessionNotes = {}, recapState = {} }) {
  useLang();
  const { store, update } = useTradingWeek();
  const entry = weekEntry(store, weekKey);
  const nextKey = shiftWeek(weekKey, 1);
  const next = weekEntry(store, nextKey);
  const today = getLocalDateString();

  const data = React.useMemo(() => {
    const dates = weekDates(weekKey);
    const inWeek = new Set(dates);
    const raw = trades.filter(tr => inWeek.has(tradeDayKey(tr)));
    /* Lundi → vendredi toujours, le week-end seulement s'il a des trades :
       un samedi vide n'est pas une journée manquée. Les jours à venir d'une
       semaine en cours ne sont pas encore des journées à juger. */
    const days = dates
      .map((date, i) => {
        const rows = mergeExecutions(tradesOfDay(raw, date));
        const e = dayEntry(dayStore, date);
        return {
          date, trades: rows, net: rows.reduce((s, tr) => s + (Number(tr.pnl) || 0), 0),
          grade: e.grade, signedOff: !!e.signedOff, weekend: i >= 5,
        };
      })
      .filter(d => (!d.weekend || d.trades.length) && d.date <= today);
    const rows = days.flatMap(d => d.trades);
    const prevDates = new Set(weekDates(shiftWeek(weekKey, -1)));
    const prevRows = mergeExecutions(
      [...trades.filter(tr => prevDates.has(tradeDayKey(tr)))]
        .sort((a, b) => `${a.date}${a.entryTime || a.entry_time || ""}`.localeCompare(`${b.date}${b.entryTime || b.entry_time || ""}`)),
    );
    const stats = weekStats(rows);
    const previous = prevRows.length ? weekStats(prevRows) : null;
    const insights = weekInsights({ trades: rows, days, previous, emotions: recapState.emotions || {} });

    // Objectifs des sets ajoutés à la séance : ceux du jour se relisent jour par jour, ceux de la semaine sur la semaine.
    const goals = appliedGoalSets(dayStore).flatMap(gs => gs.goals);
    const daily = goals.filter(g => periodOf(g) === "day");
    const weekly = goals.filter(g => periodOf(g) === "week").map(g => evaluateGoal(g, perAccount(rows)));
    const dailyHeld = days.filter(d => d.trades.length).reduce((acc, d) => {
      const p = goalProgress(daily, perAccount(d.trades));
      return { done: acc.done + p.done, total: acc.total + p.total };
    }, { done: 0, total: 0 });
    const recapped = rows.filter(tr => isTradeRecapped(tr, recapState)).length;

    return { days, rows, stats, previous, insights, weekly, dailyHeld, recapped };
  }, [trades, weekKey, dayStore, recapState, today]);

  const { days, rows, stats, previous, insights, weekly, dailyHeld, recapped } = data;
  const signedOffDays = days.filter(d => d.signedOff).length;
  const greenDays = days.filter(d => d.net > 0).length;
  const activeDays = days.filter(d => d.trades.length).length;

  const journals = React.useMemo(() => {
    const map = {};
    for (const d of days) {
      const own = (Array.isArray(notes) ? notes : []).filter(n => n && (n.journalDate === d.date || (!n.journalDate && n.createdAt && getLocalDateString(new Date(n.createdAt)) === d.date)));
      const journal = own.find(n => n.dayJournal)?.content ?? "";
      const others = own.filter(n => !n.dayJournal).map(n => ({ id: n.id, title: noteTitle(n.content) || t("day.untitled"), body: bodyOf(n.content) }));
      map[d.date] = { journal: String(journal).trim(), session: String(sessionNotes?.[d.date] || "").trim(), others };
    }
    return map;
  }, [days, notes, sessionNotes]);

  const label = `${dayDate(weekKey, { day: "numeric", month: "short" })} – ${dayDate(weekDates(weekKey)[4], { day: "numeric", month: "short" })}`;
  const closed = !!entry.closedAt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* 1. Constater — le chiffre de la semaine, sa forme jour par jour. */}
      <section aria-label={t("week.summaryTitle")} style={SPLIT}>
        <div style={{ ...SPLIT_CELL, flex: "1 1 300px", display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={CELL_TITLE}>{fill("week.weekOf", { range: label })}</span>
          <span style={{ ...TYPE.title1, ...TABULAR, color: pnlColor(stats.net) }}>{signed(stats.net)}</span>
          {previous && (
            <span style={{ ...TYPE.caption, ...TABULAR, color: T.textSub }}>
              {fill("week.vsLast", { pnl: signed(previous.net) })}
            </span>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px" }}>
            <InlineStat label={t("common.trades")} value={String(stats.count)} />
            <InlineStat label={t("common.winRate")} value={stats.winRate != null ? `${Math.round(stats.winRate)}%` : "—"} />
            <InlineStat label={t("week.pf")} value={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
            <InlineStat label={t("week.greenDays")} value={`${greenDays} / ${activeDays}`} />
          </div>
          <div style={{ marginTop: "auto", paddingTop: 4 }}><Curve points={stats.curve} /></div>
        </div>
        <div style={{ ...SPLIT_CELL, flex: "2 1 420px" }}>
          <DayBars days={days} />
        </div>
      </section>

      <section aria-label={t("week.keyStats")} style={{ ...SPLIT }}>
        {[
          [t("week.avgWin"), stats.avgWin, true],
          [t("week.avgLoss"), stats.avgLoss, true],
          [t("week.expectancy"), stats.expectancy, true],
          [t("week.bestTrade"), stats.best, true],
          [t("week.worstTrade"), stats.worst, true],
          [t("week.maxDrawdown"), stats.maxDrawdown ? -stats.maxDrawdown : 0, true],
          [t("week.losingStreak"), stats.maxLosingStreak, false],
        ].map(([k, v, money]) => (
          <div key={k} style={{ ...SPLIT_CELL, flex: "1 1 140px", padding: "14px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={CELL_TITLE}>{k}</span>
            <span style={{ ...TYPE.headline, ...TABULAR, color: money && v != null ? pnlColor(v) : T.text }}>
              {v == null ? "—" : money ? signed(v) : String(v)}
            </span>
          </div>
        ))}
      </section>

      {/* 2. Comprendre — ce que les chiffres disent, et la discipline derrière. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>
        <section aria-label={t("week.insights")} style={{ ...CARD, flex: "2 1 420px", minWidth: 0, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={CELL_TITLE}>{t("week.insights")}</span>
          {insights.length === 0
            ? <Empty>{rows.length ? t("week.insightsNone") : t("week.noTrades")}</Empty>
            : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {insights.map((ins, i) => (
                  <li key={ins.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderTop: i ? `1px solid ${HAIRLINE}` : "none" }}>
                    <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", marginTop: 7, flexShrink: 0, background: ins.tone === "good" ? T.green : ins.tone === "bad" ? T.red : T.textMut }} />
                    <span style={{ ...TYPE.body, color: T.text }}>{insightText(ins)}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section aria-label={t("week.discipline")} style={{ ...CARD, flex: "1 1 300px", minWidth: 0, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ ...CELL_TITLE, marginBottom: 4 }}>{t("week.discipline")}</span>
          <Meter label={t("week.daysSignedOff")} done={signedOffDays} total={days.length} />
          <Meter label={t("week.tradesRecapped")} done={recapped} total={rows.length} />
          <Meter label={t("week.dailyGoalsHeld")} done={dailyHeld.done} total={dailyHeld.total} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "8px 0" }}>
            <span style={{ ...TYPE.body, color: T.textSub }}>{t("week.avgGrade")}</span>
            <span style={{ ...TYPE.callout, fontWeight: 600, color: T.text }}>{averageGrade(days.map(d => d.grade)) ?? "—"}</span>
          </div>
          {weekly.length > 0 && (
            <>
              <span style={{ ...CELL_TITLE, marginTop: 8 }}>{t("week.weeklyGoals")}</span>
              {weekly.map(r => (
                <div key={r.goal.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
                  <StatusMark status={r.status === "met" ? "met" : r.status === "missed" ? "missed" : "pending"} />
                  <span style={{ ...TYPE.body, color: T.text, flex: 1, minWidth: 0 }}>{t(`day.goalType.${r.goal.type}`)}</span>
                  <span style={{ ...TYPE.label, ...TABULAR, color: T.textSub }}>
                    {formatGoal(r.goal.type, r.actual)} {OP_SYMBOL[opOf(r.goal)]} {formatGoal(r.goal.type, r.goal.value)}
                  </span>
                </div>
              ))}
            </>
          )}
        </section>
      </div>

      {rows.length > 0 && (
        <section aria-label={t("week.breakdown")} style={SPLIT}>
          <BucketCell title={t("week.bySymbol")} buckets={bySymbol(rows)} />
          <BucketCell title={t("week.byHour")} buckets={byHour(rows)} format={id => `${id}h`} />
          <BucketCell title={t("week.byDirection")} buckets={byDirection(rows)} format={id => t(`week.dir.${id}`)} />
        </section>
      )}

      {/* Les journées une à une, avec ce qu'on en a écrit le soir même. */}
      <section aria-label={t("week.dayWraps")} style={{ ...CARD, padding: 0 }}>
        <div style={{ padding: "16px 24px 8px" }}><span style={CELL_TITLE}>{t("week.dayWraps")}</span></div>
        {days.length === 0 && <div style={{ padding: "0 24px 16px" }}><Empty>{t("week.noDays")}</Empty></div>}
        {days.map(d => <DayWrapRow key={d.date} day={d} journal={journals[d.date]} />)}
      </section>

      {/* 3. Juger, 4. décider. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>
        <section aria-label={t("week.thisWeekGoals")} style={{ ...CARD, flex: "1 1 320px", minWidth: 0, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={CELL_TITLE}>{t("week.thisWeekGoals")}</span>
          {entry.objectives.length === 0
            ? <Empty>{t("week.noObjectivesThisWeek")}</Empty>
            : entry.objectives.map((o, i) => (
              <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: i ? `1px solid ${HAIRLINE}` : "none" }}>
                <StatusMark status={o.status} />
                <span style={{ ...TYPE.body, color: T.text, flex: 1, minWidth: 0 }}>{o.text}</span>
                <span role="group" aria-label={o.text} style={{ display: "inline-flex", gap: 4 }}>
                  <Toggle on={o.status === "met"} onClick={() => update(st => setObjectiveStatus(st, weekKey, o.id, "met"))}>{t("week.held")}</Toggle>
                  <Toggle on={o.status === "missed"} onClick={() => update(st => setObjectiveStatus(st, weekKey, o.id, "missed"))}>{t("week.notHeld")}</Toggle>
                </span>
              </div>
            ))}
        </section>

        <section aria-label={t("week.review")} style={{ ...CARD, flex: "2 1 420px", minWidth: 0, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
          <span style={CELL_TITLE}>{t("week.review")}</span>
          {[
            ["wentWell", t("week.wentWell"), t("week.wentWellPh")],
            ["improve", t("week.improve"), t("week.improvePh")],
            ["lesson", t("week.lesson"), t("week.lessonPh")],
          ].map(([field, title, ph]) => (
            <label key={field} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ ...TYPE.body, fontWeight: 500, color: T.text }}>{title}</span>
              <DictatableTextarea
                placeholder={ph}
                value={entry[field]}
                onChange={(text) => update(st => setReviewField(st, weekKey, field, text))}
                height={field === "lesson" ? 64 : 96}
                micSize={28}
                textareaStyle={{ border: "none", borderBottom: `1px solid ${HAIRLINE}`, borderRadius: 0, padding: "4px 0 8px", ...TYPE.body, color: T.text, resize: "vertical", background: "transparent" }}
              />
            </label>
          ))}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
            <div role="radiogroup" aria-label={t("week.grade")} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ ...TYPE.label, color: T.textSub, marginRight: 8 }}>{t("week.grade")}</span>
              {GRADES.map(g => {
                const on = entry.grade === g;
                return (
                  <button
                    key={g}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={closed}
                    onClick={() => update(st => setWeekGrade(st, weekKey, on ? null : g))}
                    style={{
                      minWidth: 34, height: 32, borderRadius: 8, border: "none", fontFamily: "inherit",
                      background: on ? T.text : "transparent", color: on ? T.textInverted : T.text,
                      ...TYPE.label, fontWeight: 600, cursor: closed ? "default" : "pointer",
                      opacity: closed && !on ? 0.5 : 1, transition: "var(--tr-ui)",
                    }}
                  >{g}</button>
                );
              })}
            </div>
            {closed ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                <StatusMark status="met" />
                <span style={{ ...TYPE.body, color: T.text }}>{t("week.closed")}</span>
                <PillButton variant="ghost" compact onClick={() => update(st => reopenWeek(st, weekKey))}>{t("day.reopen")}</PillButton>
              </span>
            ) : (
              <PillButton variant="primary" onClick={() => update(st => closeWeek(st, weekKey))}>{t("week.close")}</PillButton>
            )}
          </div>
        </section>
      </div>

      <NextWeekCard
        objectives={next.objectives}
        nextLabel={dayDate(nextKey, { day: "numeric", month: "short" })}
        suggestions={[entry.improve, entry.lesson].map(s => s.trim()).filter(Boolean)}
        onAdd={(text) => update(st => addObjective(st, nextKey, text))}
        onRemove={(id) => update(st => removeObjective(st, nextKey, id))}
      />
    </div>
  );
}

/* ── Blocs ───────────────────────────────────────────────────────────────── */

const LINK_BTN = {
  background: "none", border: "none", padding: "0 4px", minHeight: 28, cursor: "pointer",
  fontFamily: "inherit", ...TYPE.label, fontWeight: 500, color: T.textSub,
};

function insightText(ins) {
  const v = { ...ins.vars };
  for (const k of ["pnl", "delta", "goodPnl", "badPnl", "high", "low"]) {
    if (typeof v[k] === "number") v[k] = k === "delta" ? fmt(v[k], false) : signed(v[k]);
  }
  for (const k of ["good", "bad"]) if (v[k]) v[k] = t(`week.dir.${v[k]}`);
  return fill(`week.insight.${ins.id}`, v);
}

const GOAL_FORMAT = {
  count: v => String(Math.round(v)),
  money: v => fmt(v, false),
  percent: v => `${Math.round(v)} %`,
  ratio: v => (Number.isFinite(v) ? v.toFixed(2) : "∞"),
  r: v => `${v.toFixed(2)}R`,
  time: v => `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(Math.round(v % 60)).padStart(2, "0")}`,
  minutes: v => `${Math.round(v)} min`,
};
const formatGoal = (type, v) => (v == null ? "—" : GOAL_FORMAT[metricOf(type).unit](v));

function InlineStat({ label, value }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
      <span style={{ ...TYPE.label, color: T.textSub }}>{label}</span>
      <span style={{ ...TYPE.label, ...TABULAR, fontWeight: 600, color: T.text }}>{value}</span>
    </span>
  );
}

function Empty({ children }) {
  return <div style={{ ...TYPE.body, color: T.textMut, padding: "8px 0" }}>{children}</div>;
}

/* Le même rond que les objectifs de la journée : vert tenu, rouge manqué,
   pointillé tant qu'on n'a rien dit. */
function StatusMark({ status }) {
  const tone = status === "met" ? { bg: T.greenBg, ink: T.green, Icon: Check }
    : status === "missed" ? { bg: T.redBg, ink: T.red, Icon: X }
      : { bg: "transparent", ink: T.textMut, Icon: null };
  return (
    <span aria-hidden style={{
      width: 22, height: 22, borderRadius: 999, flexShrink: 0, background: tone.bg, color: tone.ink,
      display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
      border: tone.Icon ? "none" : `1.5px dashed ${T.border2}`,
    }}>
      {tone.Icon && <tone.Icon size={12} strokeWidth={3} />}
    </span>
  );
}

function Toggle({ on, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      style={{
        height: 28, padding: "0 10px", borderRadius: 999, border: "none", fontFamily: "inherit",
        ...TYPE.caption, fontWeight: 600, cursor: "pointer",
        background: on ? T.text : FIELD_BG, color: on ? T.textInverted : T.textSub,
        transition: "var(--tr-ui)",
      }}
    >{children}</button>
  );
}

function Meter({ label, done, total }) {
  const ratio = total ? done / total : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <span style={{ ...TYPE.body, color: T.textSub }}>{label}</span>
        <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, color: T.text }}>{total ? `${done} / ${total}` : "—"}</span>
      </div>
      <div aria-hidden style={{ height: 4, borderRadius: 999, background: FIELD_BG, overflow: "hidden" }}>
        <div style={{ width: `${Math.round(ratio * 100)}%`, height: "100%", borderRadius: 999, background: T.brand, transition: "width var(--dur-base) var(--ease-out)" }} />
      </div>
    </div>
  );
}

/* Une colonne par journée, la barre au-dessus ou en dessous du zéro : la
   semaine se lit d'un coup d'œil, sans axe ni graduation. */
function DayBars({ days }) {
  const max = Math.max(1, ...days.map(d => Math.abs(d.net)));
  const H = 64;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, height: "100%" }}>
      <span style={CELL_TITLE}>{t("week.byDay")}</span>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`, gap: 8, flex: 1, alignItems: "end" }}>
        {days.map(d => {
          const h = Math.round((Math.abs(d.net) / max) * H);
          return (
            <div key={d.date} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 0 }}>
              <span style={{ ...TYPE.caption, ...TABULAR, color: pnlColor(d.net), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
                {d.trades.length ? signed(d.net) : "—"}
              </span>
              <div aria-hidden style={{ width: "100%", maxWidth: 48, height: H * 2, display: "flex", flexDirection: "column", justifyContent: "center", position: "relative" }}>
                <div style={{ position: "absolute", left: 0, right: 0, top: H, height: 1, background: HAIRLINE }} />
                <div style={{
                  position: "absolute", left: 6, right: 6, borderRadius: 4,
                  height: Math.max(d.trades.length ? 2 : 0, h),
                  top: d.net >= 0 ? H - h : H + 1,
                  background: d.net >= 0 ? T.pnlPos : T.pnlNeg, opacity: 0.85,
                }} />
              </div>
              <span style={{ ...TYPE.caption, color: T.textSub, textTransform: "capitalize" }}>{dayDate(d.date, { weekday: "short" })}</span>
              <span style={{ ...TYPE.caption2, ...TABULAR, color: T.textMut }}>{d.trades.length} · {d.grade ?? "—"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Curve({ points }) {
  if (points.length < 2) return null;
  const series = [0, ...points];
  const W = 300, H = 56, pad = 4;
  const max = Math.max(...series, 0), min = Math.min(...series, 0);
  const span = (max - min) || 1;
  const x = (i) => (i / (series.length - 1)) * W;
  const y = (v) => pad + (1 - (v - min) / span) * (H - pad * 2);
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block" }} aria-hidden>
      <line x1={0} y1={y(0)} x2={W} y2={y(0)} stroke={T.text} strokeOpacity="0.14" vectorEffect="non-scaling-stroke" />
      <polyline points={series.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={T.brand} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function BucketCell({ title, buckets, format = (id) => id }) {
  const max = Math.max(1, ...buckets.map(b => Math.abs(b.pnl)));
  return (
    <div style={{ ...SPLIT_CELL, flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={CELL_TITLE}>{title}</span>
      {buckets.length === 0 && <Empty>—</Empty>}
      {buckets.map(b => (
        <div key={b.id} style={{ display: "grid", gridTemplateColumns: "56px 1fr auto", alignItems: "center", gap: 10 }}>
          <span style={{ ...TYPE.label, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{format(b.id)}</span>
          <div aria-hidden style={{ height: 6, borderRadius: 999, background: FIELD_BG, overflow: "hidden" }}>
            <div style={{ width: `${Math.round((Math.abs(b.pnl) / max) * 100)}%`, height: "100%", background: b.pnl >= 0 ? T.pnlPos : T.pnlNeg, opacity: 0.85 }} />
          </div>
          <span style={{ ...TYPE.label, ...TABULAR, color: pnlColor(b.pnl), whiteSpace: "nowrap" }}>
            {signed(b.pnl)} <span style={{ color: T.textMut, fontWeight: 400 }}>· {b.count} · {Math.round(b.winrate)}%</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* Une journée : la ligne se lit fermée (date, P&L, note, clôture, première
   ligne du journal) ; ouverte, elle rend le journal écrit ce soir-là. Fermées
   par défaut : cinq journaux dépliés d'office repoussaient le bilan et les
   objectifs — ce qu'on vient écrire — sous trois écrans de relecture. */
function DayWrapRow({ day, journal }) {
  const has = !!(journal?.journal || journal?.session || journal?.others?.length);
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  return (
    <div style={{ borderTop: `1px solid ${HAIRLINE}` }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(v => !v)}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 24px",
          border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        }}
      >
        <span style={{ ...TYPE.callout, fontWeight: 500, color: T.text, minWidth: 120, textTransform: "capitalize" }}>
          {dayDate(day.date, { weekday: "long", day: "numeric", month: "short" })}
        </span>
        <span style={{ ...TYPE.label, ...TABULAR, color: T.textSub, minWidth: 64 }}>
          {fill("week.tradesCount", { n: day.trades.length })}
        </span>
        <span style={{ ...TYPE.label, color: has ? T.textSub : T.textMut, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {has ? (journal.journal || journal.session || journal.others[0]?.title).split("\n")[0] : t("week.noJournal")}
        </span>
        <span title={t("day.grade")} style={{
          minWidth: 28, height: 24, borderRadius: 6, display: "inline-flex", alignItems: "center", justifyContent: "center",
          background: day.grade ? FIELD_BG : "transparent", ...TYPE.label, fontWeight: 600, color: day.grade ? T.text : T.textMut,
        }}>{day.grade ?? "—"}</span>
        <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, color: pnlColor(day.net), minWidth: 90, textAlign: "right" }}>
          {day.trades.length ? signed(day.net) : "—"}
        </span>
        <span title={day.signedOff ? t("week.signedOff") : t("week.notSignedOff")} style={{ display: "inline-flex" }}>
          {day.signedOff
            ? <Check size={15} strokeWidth={2.25} aria-label={t("week.signedOff")} style={{ color: T.green }} />
            : <Flag size={14} aria-label={t("week.notSignedOff")} style={{ color: T.textMut }} />}
        </span>
        <ChevronDown size={15} aria-hidden style={{ color: T.textMut, flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform var(--dur-base) var(--ease-out)" }} />
      </button>
      {open && (
        <div id={id} className="anim-pop" style={{ padding: "0 24px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
          {!has && <Empty>{t("week.noJournal")}</Empty>}
          {journal?.journal && <JournalBlock title={t("day.journal")} body={journal.journal} />}
          {journal?.session && <JournalBlock title={t("day.sessionNote")} body={journal.session} />}
          {journal?.others?.map(n => <JournalBlock key={n.id} title={n.title} body={n.body} />)}
          {day.trades.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px" }}>
              {day.trades.map((tr, i) => (
                <span key={tr.id ?? i} style={{ ...TYPE.label, ...TABULAR, color: T.textSub }}>
                  {String(tr.entryTime || tr.entry_time || "").slice(0, 5)} {tr.symbol} <span style={{ color: pnlColor(Number(tr.pnl) || 0) }}>{signed(Number(tr.pnl) || 0)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function JournalBlock({ title, body }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "12px 16px", borderRadius: 10, background: FIELD_BG }}>
      <span style={{ ...TYPE.label, fontWeight: 600, color: T.text }}>{title}</span>
      {body && <span style={{ ...TYPE.body, color: T.text, whiteSpace: "pre-wrap" }}>{body}</span>}
    </div>
  );
}

/* Les objectifs de la semaine suivante. Ce que le bilan a dit d'améliorer
   est proposé en un clic : c'est de là que les bons objectifs viennent, et le
   recopier à la main était l'étape qu'on sautait. */
function NextWeekCard({ objectives, nextLabel, suggestions, onAdd, onRemove }) {
  const [draft, setDraft] = React.useState("");
  const taken = new Set(objectives.map(o => o.text.trim()));
  const proposals = suggestions.filter(s => !taken.has(s));
  const submit = () => { if (draft.trim()) { onAdd(draft); setDraft(""); } };
  return (
    <section aria-label={t("week.nextWeek")} style={{ ...CARD, padding: "20px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span style={{ ...CELL_TITLE, flex: 1 }}>{t("week.nextWeek")}</span>
        <span style={{ ...TYPE.label, color: T.textSub }}>{fill("week.startingOn", { date: nextLabel })}</span>
      </div>
      {objectives.length === 0 && <Empty>{t("week.nextWeekEmpty")}</Empty>}
      {objectives.map((o, i) => (
        <div key={o.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: i ? `1px solid ${HAIRLINE}` : "none" }}>
          <Target size={14} aria-hidden style={{ color: T.brand, flexShrink: 0 }} />
          <span style={{ ...TYPE.body, color: T.text, flex: 1, minWidth: 0 }}>{o.text}</span>
          <button type="button" aria-label={`${t("week.removeObjective")} — ${o.text}`} onClick={() => onRemove(o.id)} style={{ ...LINK_BTN, color: T.textMut, display: "inline-flex", alignItems: "center" }}>
            <X size={14} />
          </button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Input
          value={draft}
          aria-label={t("week.newObjective")}
          placeholder={t("week.newObjectivePh")}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }}
          style={{ flex: 1, minWidth: 0 }}
        />
        <PillButton variant="secondary" compact disabled={!draft.trim()} onClick={submit}>
          <Plus size={13} /> {t("week.addObjective")}
        </PillButton>
      </div>
      {proposals.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <span style={{ ...TYPE.label, color: T.textSub }}>{t("week.fromReview")}</span>
          {proposals.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => onAdd(s)}
              style={{
                maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                height: 28, padding: "0 12px", borderRadius: 999, border: "none", background: FIELD_BG,
                ...TYPE.caption, color: T.text, cursor: "pointer", fontFamily: "inherit",
              }}
            >
              + {s.split("\n")[0]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
