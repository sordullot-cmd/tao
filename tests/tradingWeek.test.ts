import { describe, it, expect } from "vitest";
import {
  addObjective,
  averageGrade,
  byHour,
  closeWeek,
  isWeekReviewTime,
  normalizeWeekStore,
  removeObjective,
  reopenWeek,
  setObjectiveStatus,
  weekDates,
  weekEntry,
  weekInsights,
  weekKeyOf,
  weekStats,
  type WeekDay,
} from "@/lib/tradingWeek";

describe("Heure de bilan", () => {
  it("bascule à la fermeture du vendredi, 17 h à New York", () => {
    // 27 nov. 2026 : heure d'hiver, New York = UTC−5.
    expect(isWeekReviewTime(new Date("2026-11-27T21:59:00Z"))).toBe(false);
    expect(isWeekReviewTime(new Date("2026-11-27T22:00:00Z"))).toBe(true);
  });

  it("suit l'heure d'été américaine plutôt qu'un décalage fixe", () => {
    // 10 juil. 2026 : heure d'été, New York = UTC−4.
    expect(isWeekReviewTime(new Date("2026-07-10T20:59:00Z"))).toBe(false);
    expect(isWeekReviewTime(new Date("2026-07-10T21:00:00Z"))).toBe(true);
  });

  it("couvre tout le samedi et rend la main à la réouverture du dimanche, 18 h", () => {
    expect(isWeekReviewTime(new Date("2026-11-28T12:00:00Z"))).toBe(true);
    expect(isWeekReviewTime(new Date("2026-11-29T22:59:00Z"))).toBe(true);
    expect(isWeekReviewTime(new Date("2026-11-29T23:00:00Z"))).toBe(false);
    expect(isWeekReviewTime(new Date("2026-12-02T15:00:00Z"))).toBe(false);
  });
});

describe("Calendrier de la semaine", () => {
  it("range le dimanche dans la semaine qui se termine", () => {
    expect(weekKeyOf("2026-11-23")).toBe("2026-11-23");
    expect(weekKeyOf("2026-11-27")).toBe("2026-11-23");
    expect(weekKeyOf("2026-11-29")).toBe("2026-11-23");
    expect(weekKeyOf("2026-11-30")).toBe("2026-11-30");
  });

  it("donne les sept dates à travers un changement de mois", () => {
    expect(weekDates("2026-11-30")).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06",
    ]);
  });
});

describe("Magasin de la semaine", () => {
  const W = "2026-11-23";

  it("écarte à la lecture ce qui ne ressemble pas à une semaine", () => {
    const st = normalizeWeekStore({ weeks: { nope: {}, [W]: { grade: "Z", objectives: [{ id: "a", text: "  " }, { id: "b", text: "Stop à 11 h", status: "bof" }] } } });
    expect(Object.keys(st.weeks)).toEqual([W]);
    expect(weekEntry(st, W).grade).toBeNull();
    expect(weekEntry(st, W).objectives).toEqual([{ id: "b", text: "Stop à 11 h", status: "pending" }]);
  });

  it("ajoute, juge et retire un objectif — un second clic sur l'état le retire", () => {
    let st = addObjective(normalizeWeekStore(null), W, "  Pas de revenge  ");
    const id = weekEntry(st, W).objectives[0].id;
    expect(weekEntry(st, W).objectives[0]).toMatchObject({ text: "Pas de revenge", status: "pending" });
    st = setObjectiveStatus(st, W, id, "met");
    expect(weekEntry(st, W).objectives[0].status).toBe("met");
    st = setObjectiveStatus(st, W, id, "met");
    expect(weekEntry(st, W).objectives[0].status).toBe("pending");
    st = removeObjective(st, W, id);
    expect(weekEntry(st, W).objectives).toEqual([]);
    expect(addObjective(st, W, "   ")).toBe(st);
  });

  it("clôture et rouvre sans toucher au bilan", () => {
    let st = normalizeWeekStore({ weeks: { [W]: { lesson: "Attendre la confirmation" } } });
    st = closeWeek(st, W, new Date("2026-11-28T10:00:00Z"));
    expect(weekEntry(st, W).closedAt).toBe("2026-11-28T10:00:00.000Z");
    st = reopenWeek(st, W);
    expect(weekEntry(st, W)).toMatchObject({ closedAt: null, lesson: "Attendre la confirmation" });
  });
});

describe("Chiffres de la semaine", () => {
  const tr = (pnl: number, entryTime = "09:30:00", extra: Record<string, unknown> = {}) => ({ id: `t${Math.random()}`, pnl, entryTime, symbol: "NQ", direction: "long", ...extra });

  it("mesure le drawdown au pire moment et la plus longue série de pertes", () => {
    const s = weekStats([tr(200), tr(-100), tr(-150), tr(50), tr(-20)]);
    expect(s.net).toBe(-20);
    expect(s.maxDrawdown).toBe(250);
    expect(s.maxLosingStreak).toBe(2);
    expect(s.profitFactor).toBeCloseTo(250 / 270);
    expect(s.best).toBe(200);
    expect(s.worst).toBe(-150);
  });

  it("ne rend pas de profit factor sans perte", () => {
    expect(weekStats([tr(10), tr(20)]).profitFactor).toBeNull();
  });

  it("regroupe par heure d'entrée, ISO compris", () => {
    const b = byHour([tr(10, "09:31:00"), tr(-5, "09:59:00"), tr(7, "10:02:00")]);
    expect(b.map(x => [x.id, x.count, x.pnl])).toEqual([["09", 2, 5], ["10", 1, 7]]);
  });

  it("fait la moyenne des notes sur l'échelle F → A", () => {
    expect(averageGrade(["A", "C", null])).toBe("B");
    expect(averageGrade([null])).toBeNull();
  });
});

describe("Constats de la semaine", () => {
  const tr = (pnl: number, entryTime: string, extra: Record<string, unknown> = {}) => ({ id: `t${pnl}${entryTime}`, pnl, entryTime, symbol: "NQ", direction: "long", ...extra });
  const day = (date: string, trades: ReturnType<typeof tr>[], grade: WeekDay["grade"] = null): WeekDay => ({
    date, trades, net: trades.reduce((s, x) => s + x.pnl, 0), grade, signedOff: false,
  });

  it("repère le trade de vengeance : celui qu'on prend juste après une perte", () => {
    const days = [
      day("2026-11-23", [tr(-100, "09:30"), tr(-80, "09:40")]),
      day("2026-11-24", [tr(-50, "09:30"), tr(-60, "09:35")]),
    ];
    const ids = weekInsights({ trades: days.flatMap(d => d.trades), days, previous: null }).map(i => i.id);
    expect(ids).toContain("afterLoss");
  });

  it("ne tire aucune leçon d'un créneau qui n'a qu'un trade", () => {
    const days = [day("2026-11-23", [tr(300, "09:30"), tr(-200, "15:00")])];
    const ids = weekInsights({ trades: days.flatMap(d => d.trades), days, previous: null }).map(i => i.id);
    expect(ids).not.toContain("bestHour");
    expect(ids).not.toContain("worstHour");
  });

  it("compare à la semaine d'avant et lit la note des journées contre leur P&L", () => {
    const days = [
      day("2026-11-23", [tr(200, "09:30")], "A"),
      day("2026-11-24", [tr(-100, "09:30")], "D"),
    ];
    const out = weekInsights({ trades: days.flatMap(d => d.trades), days, previous: weekStats([tr(-50, "09:30")]) });
    expect(out.find(i => i.id === "betterThanLast")?.vars.delta).toBe(150);
    expect(out.find(i => i.id === "grades")?.vars).toEqual({ high: 200, low: -100 });
  });

  it("chiffre ce qu'ont coûté les trades à émotion négative", () => {
    const a = tr(-120, "09:30", { id: "a" });
    const days = [day("2026-11-23", [a, tr(80, "10:30")])];
    const out = weekInsights({ trades: days[0].trades, days, previous: null, emotions: { a: ["fomo"] } });
    expect(out.find(i => i.id === "emotions")?.vars).toEqual({ pnl: -120, n: 1 });
  });
});
