import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { getLocalDateString } from "@/lib/dateUtils";

/* Relais entre instances, comme le vrai hook (cf. CLAUDE.md) : le rappel de
   la vue Journée et le bilan lisent le même magasin de semaine. */
const cloudStore = new Map<string, unknown>();
const cloudListeners = new Map<string, Set<() => void>>();
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (k: string, _c: string, d: unknown) => {
    const [, force] = React.useReducer((x: number) => x + 1, 0);
    React.useEffect(() => {
      const set = cloudListeners.get(k) ?? new Set<() => void>();
      set.add(force);
      cloudListeners.set(k, set);
      return () => { set.delete(force); };
    }, [k, force]);
    const read = () => (cloudStore.has(k) ? cloudStore.get(k) : d);
    const set = (u: unknown) => {
      cloudStore.set(k, typeof u === "function" ? (u as (p: unknown) => unknown)(read()) : u);
      cloudListeners.get(k)?.forEach(fn => fn());
    };
    return [read(), set, true];
  },
}));
vi.mock("@/lib/hooks/useTradeNotes", () => ({
  useTradeNotes: () => ({ notes: {}, setNote: async () => {} }),
}));
vi.mock("@/lib/hooks/useDailySessionNotes", () => ({
  useDailySessionNotes: () => ({ notes: {}, setNote: async () => {} }),
}));
vi.mock("@/components/pages/TradesPage", () => ({ default: () => null }));

// Le week-end, marché fermé : c'est le cas que ce fichier vérifie.
const reviewTime = { on: true };
vi.mock("@/lib/tradingWeek", async (orig) => ({
  ...(await orig<typeof import("@/lib/tradingWeek")>()),
  isWeekReviewTime: () => reviewTime.on,
}));

import TradingDayPage from "@/components/pages/TradingDayPage";
import { weekKeyOf, shiftWeek } from "@/lib/tradingWeek";

const DAY = getLocalDateString();
const WEEK = weekKeyOf(DAY);
const trades = [
  { id: "a", date: DAY, symbol: "NQ", direction: "long", entryTime: "09:31:00", account_id: "A", pnl: 250, quantity: 1 },
  { id: "b", date: DAY, symbol: "NQ", direction: "short", entryTime: "10:05:00", account_id: "A", pnl: -100, quantity: 1 },
];

describe("Bilan de la semaine", () => {
  beforeEach(() => {
    cloudStore.clear();
    localStorage.clear();
    localStorage.setItem("tao_lang", "en");
    reviewTime.on = true;
  });

  it("remplace la journée une fois le marché fermé, et la rend d'un clic", () => {
    render(<TradingDayPage trades={trades} />);
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    const summary = screen.getByRole("region", { name: "Weekly review" });
    // Le net en héros, et la même somme sous la barre de la journée.
    expect(within(summary).getAllByText("+$150.00")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });

  it("reste sur la journée en semaine, et le bilan s'ouvre à la demande", () => {
    reviewTime.on = false;
    render(<TradingDayPage trades={trades} />);
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByRole("region", { name: "Weekly review" })).toBeInTheDocument();
  });

  it("relit le day wrap de chaque journée, avec sa note et son journal", () => {
    cloudStore.set("tao_trading_day", { days: { [DAY]: { grade: "B", signedOff: { at: new Date().toISOString(), line: "" } } } });
    cloudStore.set("tao_notes", [{ id: 1, dayJournal: true, journalDate: DAY, content: "Patience payée\nJ'ai attendu le retest." }]);
    render(<TradingDayPage trades={trades} />);
    const wraps = screen.getByRole("region", { name: "Day wraps" });
    const row = within(wraps).getByRole("button", { expanded: false, name: /Patience payée/ });
    expect(within(row).getByText("B")).toBeInTheDocument();
    fireEvent.click(row);
    expect(within(wraps).getByText(/J'ai attendu le retest/)).toBeInTheDocument();
  });

  it("fixe les objectifs de la semaine prochaine, et propose ce que le bilan a dit d'améliorer", () => {
    render(<TradingDayPage trades={trades} />);
    const review = screen.getByRole("region", { name: "Review" });
    fireEvent.change(within(review).getByPlaceholderText(/Recurring mistakes/), { target: { value: "Couper après deux pertes" } });

    const next = screen.getByRole("region", { name: "Next week" });
    fireEvent.change(within(next).getByLabelText("New goal"), { target: { value: "Pas de trade après 11 h 30" } });
    fireEvent.keyDown(within(next).getByLabelText("New goal"), { key: "Enter" });
    fireEvent.click(within(next).getByRole("button", { name: "+ Couper après deux pertes" }));

    const stored = (cloudStore.get("tao_trading_week") as { weeks: Record<string, { objectives: { text: string }[] }> }).weeks;
    expect(stored[shiftWeek(WEEK, 1)].objectives.map(o => o.text)).toEqual(["Pas de trade après 11 h 30", "Couper après deux pertes"]);
    // Déjà pris, il n'est plus proposé.
    expect(within(next).queryByRole("button", { name: "+ Couper après deux pertes" })).toBeNull();
  });

  it("rappelle les objectifs de la semaine au-dessus de la journée, et les juge au bilan", () => {
    cloudStore.set("tao_trading_week", { weeks: { [WEEK]: { objectives: [{ id: "o1", text: "Max 3 trades", status: "pending" }] } } });
    reviewTime.on = false;
    render(<TradingDayPage trades={trades} />);
    const strip = screen.getByRole("region", { name: "This week's goals" });
    expect(within(strip).getByText("Max 3 trades")).toBeInTheDocument();

    fireEvent.click(within(strip).getByRole("button", { name: "Open review" }));
    const goals = screen.getByRole("region", { name: "This week's goals" });
    fireEvent.click(within(goals).getByRole("button", { name: "Held" }));
    expect(within(goals).getByRole("button", { name: "Held" })).toHaveAttribute("aria-pressed", "true");
  });

  it("clôture la semaine et fige sa note", () => {
    render(<TradingDayPage trades={trades} />);
    const review = screen.getByRole("region", { name: "Review" });
    fireEvent.click(within(review).getByRole("radio", { name: "A" }));
    fireEvent.click(within(review).getByRole("button", { name: "Close the week" }));
    expect(within(review).getByText("Week closed")).toBeInTheDocument();
    expect(within(review).getByRole("radio", { name: "B" })).toBeDisabled();
  });
});
