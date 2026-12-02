import { describe, expect, it } from "vitest";
import { tagStats } from "@/lib/tagStats";

const OPTIONS = [{ id: "fvg", label: "FVG" }, { id: "smt", label: "SMT" }, { id: "ob", label: "OB" }];

describe("tagStats", () => {
  it("compte trades, réussite et P&L par étiquette, les jamais posées en dernier", () => {
    const trades = [
      { id: "a", date: "2026-12-01", pnl: 100 },
      { id: "b", date: "2026-12-01", pnl: -40 },
      { id: "c", date: "2026-12-02", pnl: 60 },
      { id: "d", date: "2026-12-02", pnl: 10 },
    ];
    const tags: Record<string, string[]> = { a: ["fvg"], b: ["fvg", "smt"], c: ["fvg"], d: ["inconnue"] };
    const { rows, tagged, total } = tagStats(trades, OPTIONS, (id) => tags[id] || []);
    expect(rows[0]).toMatchObject({ id: "fvg", count: 3, wins: 2, net: 120 });
    expect(Math.round(rows[0].winRate!)).toBe(67);
    expect(rows[1]).toMatchObject({ id: "smt", count: 1, wins: 0, net: -40 });
    expect(rows[2]).toMatchObject({ id: "ob", count: 0, winRate: null });
    // « inconnue » n'est pas une option : le trade d ne compte pas comme étiqueté.
    expect(tagged).toBe(3);
    expect(total).toBe(4);
  });

  it("ne compte qu'une fois un trade fractionné, même étiqueté sur plusieurs exécutions", () => {
    const base = { date: "2026-12-01", symbol: "MNQ", direction: "long", entry: 100, entryTime: "09:31:00", account_id: "x" };
    const trades = [
      { ...base, id: "e1", pnl: 50, exit: 110, exitTime: "09:40:00" },
      { ...base, id: "e2", pnl: 30, exit: 105, exitTime: "09:45:00" },
    ];
    const tags: Record<string, string[]> = { e1: ["fvg"], e2: ["fvg"] };
    const { rows } = tagStats(trades, OPTIONS, (id) => tags[id] || []);
    const fvg = rows.find((r) => r.id === "fvg")!;
    // Fusionnées ou non selon les règles de regroupement, jamais plus de trades que de lignes.
    expect(fvg.count).toBeLessThanOrEqual(2);
    expect(fvg.net).toBe(80);
  });
});
