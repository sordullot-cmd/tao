import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/lib/contexts/AppContext", () => ({
  useApp: () => ({ tradesLoading: false, trades: [], tradesByAccount: [], accounts: [] }),
}));
vi.mock("@/lib/auth/supabaseAuthProvider", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
// Valeurs initiales par clé, posées par un test avant le rendu.
const seeded: Record<string, unknown> = {};
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (k: string, _c: string, d: unknown) => {
    const [v, setV] = React.useState(k in seeded ? seeded[k] : d);
    return [v, setV, true];
  },
}));
vi.mock("@/lib/hooks/useTradeNotes", () => ({
  useTradeNotes: () => ({ notes: {}, setNote: async () => {} }),
}));
vi.mock("@/lib/hooks/useTradeScreenshots", () => ({
  useTradeScreenshots: () => ({ urls: {}, upload: async () => {}, remove: async () => {} }),
}));
vi.mock("@/lib/hooks/useTradeEmotionTags", () => ({
  useTradeEmotionTags: () => ({ emotionTags: {}, loading: false, addEmotion: async () => {}, removeEmotion: async () => {} }),
  useTradeErrorTags: () => ({ errorTags: {}, loading: false, addError: async () => {}, removeError: async () => {} }),
}));

import TradesPage from "@/components/pages/TradesPage";
import { openTrades, peekTradesIntent } from "@/lib/tradesIntent";

const ACCOUNTS = [{ id: "acc-a", name: "Apex 1" }, { id: "acc-b", name: "Topstep 2" }];
const TRADES = [
  { id: "t1", account_id: "acc-a", date: "2026-11-02", symbol: "MNQZ6", direction: "long", entry: 100, exit: 110, pnl: 50 },
  { id: "t2", account_id: "acc-b", date: "2026-11-03", symbol: "MESZ6", direction: "short", entry: 200, exit: 190, pnl: 40 },
];

describe("ouverture de la page Trades depuis un compte", () => {
  beforeEach(() => { cleanup(); localStorage.clear(); for (const k of Object.keys(seeded)) delete seeded[k]; });

  it("n'affiche que les trades du compte d'où l'on vient, puis oublie l'intention", () => {
    openTrades(() => {}, { account: "acc-a" });
    render(<TradesPage trades={TRADES} accounts={ACCOUNTS} />);
    expect(screen.queryAllByText(/MNQ/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/MES/)).toHaveLength(0);
    expect(peekTradesIntent()).toBeNull();
  });

  it("ignore un compte qui n'a aucun trade ici, plutôt que d'afficher un tableau vide", () => {
    openTrades(() => {}, { account: "acc-archive" });
    render(<TradesPage trades={TRADES} accounts={ACCOUNTS} />);
    expect(screen.queryAllByText(/MNQ/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/MES/).length).toBeGreaterThan(0);
  });
});

describe("tri par note", () => {
  beforeEach(() => { cleanup(); localStorage.clear(); for (const k of Object.keys(seeded)) delete seeded[k]; });

  const trades = [
    { id: "n1", account_id: "acc-a", date: "2026-11-05", symbol: "MNQZ6", direction: "long", entry: 1, exit: 2, pnl: 10 },
    { id: "n2", account_id: "acc-a", date: "2026-11-04", symbol: "MESZ6", direction: "long", entry: 1, exit: 2, pnl: 10 },
    { id: "n3", account_id: "acc-a", date: "2026-11-03", symbol: "MYMZ6", direction: "long", entry: 1, exit: 2, pnl: 10 },
    { id: "n4", account_id: "acc-a", date: "2026-11-02", symbol: "M2KZ6", direction: "long", entry: 1, exit: 2, pnl: 10 },
  ];
  const order = () => ["MNQ", "MES", "MYM", "M2K"]
    .map(s => ({ s, at: document.body.innerHTML.indexOf(s) }))
    .filter(x => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map(x => x.s);

  it("range de la meilleure note à la moins bonne, les trades sans note en dernier", () => {
    Object.assign(seeded, { tao_trade_rating: { n1: "C", n2: "A", n4: "F" }, tao_trades_sort_by: "rating", tao_trades_sort_dir: "desc" });
    render(<TradesPage trades={trades} accounts={ACCOUNTS} />);
    expect(order()).toEqual(["MES", "MNQ", "M2K", "MYM"]);
  });

  it("garde les trades sans note en dernier aussi dans l'ordre inverse", () => {
    Object.assign(seeded, { tao_trade_rating: { n1: "C", n2: "A", n4: "F" }, tao_trades_sort_by: "rating", tao_trades_sort_dir: "asc" });
    render(<TradesPage trades={trades} accounts={ACCOUNTS} />);
    expect(order()).toEqual(["M2K", "MNQ", "MES", "MYM"]);
  });
});
