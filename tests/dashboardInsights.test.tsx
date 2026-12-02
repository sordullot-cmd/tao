import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

/* Le tableau de bord allégé : courbe et KPI, calendrier, trades récents,
   journée. Les lectures croisées et le tao score n'y sont plus. */
vi.mock("@/lib/contexts/AppContext", () => ({
  useApp: () => ({ tradesLoading: false, trades: [], tradesByAccount: [], accounts: [] }),
}));
// Les blocs restants (Journée) lisent useCloudState : un état local suffit.
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (k: string, _c: string, d: unknown) => {
    const [v, setV] = React.useState(k === "tao_trade_rating" ? { t1: "A", t2: "F" } : d);
    return [v, setV, true];
  },
}));
vi.mock("@/lib/hooks/useTradeNotes", () => ({
  useTradeNotes: () => ({ notes: {}, setNote: async () => {} }),
}));
vi.mock("@/lib/hooks/useDailySessionNotes", () => ({
  useDailySessionNotes: () => ({ notes: {}, setNote: async () => {} }),
}));
// Les blocs Analyse et Émotions lisent la table des émotions.
vi.mock("@/lib/hooks/useTradeEmotionTags", () => ({
  useTradeEmotionTags: () => ({ emotionTags: {}, loading: false, error: null }),
}));

import { t } from "@/lib/i18n";
import DashboardPage from "@/components/pages/DashboardPage";

const TRADES = [
  { id: "t1", date: "2026-10-05T10:00:00", symbol: "NQ", pnl: 300, direction: "LONG", entry: 1, exit: 2 },
  { id: "t2", date: "2026-10-06T10:00:00", symbol: "NQ", pnl: -100, direction: "SHORT", entry: 1, exit: 2 },
  { id: "t3", date: "2026-10-07T10:00:00", symbol: "NQ", pnl: 50, direction: "BUY", entry: 1, exit: 2 },
];

beforeEach(() => {
  cleanup();
  localStorage.clear();
  localStorage.setItem("tao_emotion_tags", JSON.stringify({ t1: ["calm"], t2: ["fomo"], t3: ["calm", "revenge"] }));
  localStorage.setItem("tao_trade_entry_tags", JSON.stringify({ t1: ["fvg"], t2: ["ob"], t3: ["fvg"] }));
  localStorage.setItem("tao_trade_liquidity_tags", JSON.stringify({ t1: ["pdhpdl"], t2: ["pdhpdl"] }));
  localStorage.setItem("tao_trade_timeframe", JSON.stringify({ t1: "M5" }));
});

describe("tableau de bord", () => {
  it("ne garde ni les lectures croisées, ni les impacts, ni le tao score", () => {
    render(<DashboardPage trades={TRADES} />);
    for (const title of [
      t("dash.impacts"), t("dash.perfByDay"), t("dash.pnlByGrade"), t("dash.emotionValence"),
      t("dash.payingConfluences"), t("dash.winRateByType"), t("dash.taoScore"),
    ]) {
      expect(screen.queryByRole("heading", { name: title })).toBeNull();
    }
    expect(screen.getByRole("heading", { name: t("dash.recentTrades") })).toBeTruthy();
  });

  it("ajoute les résultats de l'analyse et des émotions, vides tant que rien n'est étiqueté", () => {
    render(<DashboardPage trades={TRADES} />);
    expect(screen.getByRole("heading", { name: t("trades.analysis.title") })).toBeTruthy();
    expect(screen.getByRole("heading", { name: t("trades.detail.emotionTags") })).toBeTruthy();
    expect(screen.getAllByText(t("dash.tags.empty"))).toHaveLength(2);
  });

  it("recalcule les KPI et la courbe sur la semaine civile choisie", () => {
    const trades = [
      { id: "old", date: "2026-09-30T10:00:00", symbol: "NQ", pnl: 1000 },
      ...TRADES,
    ];
    const { container } = render(<DashboardPage trades={trades} />);
    /* Le bloc qui porte les KPI, et non le premier « P&L net » de la page : les
       trades récents, montés au-dessus de la courbe, en affichent un aussi. */
    const kpis = () => screen.getAllByText(t("dash.kpi.netPnL"))
      .map(el => el.parentElement!.parentElement!)
      .find(el => within(el).queryByText(t("dash.kpi.winRate")))!;

    expect(within(kpis()).getByText(t("dash.kpi.winRate")).parentElement?.textContent).toContain("75.0%");
    expect(within(kpis()).getByText(t("dash.kpi.tradingDays")).parentElement?.textContent).toContain("4");
    expect(within(kpis()).getByText(t("dash.kpi.profitFactor")).parentElement?.textContent).toContain("13.50");

    fireEvent.click(screen.getByRole("button", { name: "1S" }));

    expect(within(kpis()).getByText(t("dash.kpi.winRate")).parentElement?.textContent).toContain("66.7%");
    expect(within(kpis()).getByText(t("dash.kpi.tradingDays")).parentElement?.textContent).toContain("3");
    expect(within(kpis()).getByText(t("dash.kpi.profitFactor")).parentElement?.textContent).toContain("3.50");
    expect(kpis().textContent).toContain("250.00");
    expect(container.querySelector('svg path[stroke-linecap="round"]')).not.toBeNull();
  });
});
