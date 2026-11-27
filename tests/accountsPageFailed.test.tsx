import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";

/* Un compte qui a touché son plancher quitte la grille des comptes vivants
   pour l'onglet « Échoués », et sort des totaux. */
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({ insert: () => ({ select: () => ({ single: async () => ({ data: null, error: null }) }) }) }),
  }),
}));
const cloudStore = new Map<string, unknown>();
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (k: string, _c: string, d: unknown) => {
    const [v, setV] = React.useState(() => (cloudStore.has(k) ? cloudStore.get(k) : d));
    const set = (u: unknown) => setV((prev: unknown) => {
      const next = typeof u === "function" ? (u as (p: unknown) => unknown)(prev) : u;
      cloudStore.set(k, next);
      return next;
    });
    return [v, set, true];
  },
}));
vi.mock("@/components/pages/ScalingPage", () => ({ RoadmapSection: () => null }));
vi.mock("@/components/modals/AccountModals", () => ({
  PropFirmModal: () => null,
  AccountModal: () => null,
}));

import AccountsPage from "@/components/pages/AccountsPage";

const FIRMS = [{ id: "f1", name: "Topstep", platform: "tradovate" }];
const acc = (id: string, name: string) =>
  ({ id, name, firm_id: "f1", account_type: "eval", eval_account_size: "50k" });
/* Topstep 50k : 2 000 de drawdown. −2 100 le touche, +300 non. */
const today = new Date().toISOString().slice(0, 10);
const trade = (account_id: string, pnl: number) =>
  ({ id: `${account_id}-t`, account_id, date: today, exit_time: "10:00", pnl });

const renderPage = (accounts: unknown[], trades: unknown[]) =>
  render(
    <AccountsPage
      accounts={accounts}
      trades={trades}
      firms={FIRMS}
      archivedMeta={{}}
      setAccounts={() => {}}
      setFirms={() => {}}
      setArchivedMeta={() => {}}
      setPage={() => {}}
      setSelectedAccountDetailId={() => {}}
      setSelectedFirmId={() => {}}
    />
  );

const inGrid = () =>
  within(screen.getByText("All accounts").closest("section") as HTMLElement);

beforeEach(() => cloudStore.clear());

describe("Page Comptes — comptes en échec", () => {
  it("sort un compte échoué de la grille et le range sous l'onglet Échoués", () => {
    renderPage(
      [acc("ok", "Vivant"), acc("ko", "Tombé")],
      [trade("ok", 300), trade("ko", -2_100)],
    );
    expect(inGrid().getByText("Vivant")).toBeTruthy();
    expect(inGrid().queryByText("Tombé")).toBeNull();
    fireEvent.click(inGrid().getByRole("button", { name: /Échoués/ }));
    expect(inGrid().getByText("Tombé")).toBeTruthy();
    expect(inGrid().queryByText("Vivant")).toBeNull();
  });

  it("ne compte pas un compte échoué dans les totaux de la synthèse", () => {
    renderPage(
      [acc("ok", "Vivant"), acc("ko", "Tombé")],
      [trade("ok", 300), trade("ko", -2_100)],
    );
    const synth = within(screen.getByRole("region", { name: "Synthèse des comptes" }));
    expect(synth.getByText("+$300.00")).toBeTruthy();
  });

  it("ouvre la fiche d'un compte depuis sa carte", () => {
    const setPage = vi.fn();
    const setSelected = vi.fn();
    render(
      <AccountsPage
        accounts={[acc("ok", "Vivant")] as never[]}
        trades={[trade("ok", 300)] as never[]}
        firms={FIRMS as never[]}
        userId=""
        archivedMeta={{}}
        setAccounts={() => {}}
        setFirms={() => {}}
        setArchivedMeta={() => {}}
        setPage={setPage}
        setSelectedAccountDetailId={setSelected}
      />
    );
    fireEvent.click(inGrid().getByText("Vivant"));
    expect(setSelected).toHaveBeenCalledWith("ok");
    expect(setPage).toHaveBeenCalledWith("account-detail");
  });
});
