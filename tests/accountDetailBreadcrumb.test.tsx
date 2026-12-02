import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

/* Depuis la fiche d'un compte, on doit pouvoir remonter à sa prop firm — l'app
   n'a pas de bouton « précédent » de navigateur. */
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) }, from: () => ({}) }),
}));
vi.mock("@/lib/auth/supabaseAuthProvider", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (_k: string, _c: string, d: unknown) => React.useState(d),
}));

import AccountDetailPage from "@/components/pages/AccountDetailPage";

const FIRMS = [{ id: "f1", name: "Topstep", platform: "topstep" }];
const ACCOUNTS = [
  { id: "a1", name: "Topstep 50k", firm_id: "f1", account_type: "funded", eval_account_size: "50k" },
  { id: "a2", name: "Compte perso", firm_id: null, account_type: "live", broker: "Tradovate" },
];

const renderPage = (accountId: string, trades: Array<Record<string, unknown>> = []) => {
  const setPage = vi.fn();
  render(
    <AccountDetailPage
      accountId={accountId}
      accounts={ACCOUNTS}
      firms={FIRMS}
      trades={trades as never[]}
      strategies={[]}
      setPage={setPage}
      archivedMeta={{}}
    />
  );
  return { setPage };
};

describe("Fiche d'un compte — navigation", () => {
  it("ramène à la liste des comptes, même depuis un compte de prop firm", () => {
    // La firme n'a plus de page : le retour mène toujours à la liste.
    const { setPage } = renderPage("a1");
    fireEvent.click(screen.getByRole("button", { name: /^comptes$|^accounts$/i }));
    expect(setPage).toHaveBeenCalledWith("accounts");
    expect(setPage).not.toHaveBeenCalledWith("firm-detail");
  });

  it("change de compte par le menu du titre", () => {
    const setSelected = vi.fn();
    const setPage = vi.fn();
    render(
      <AccountDetailPage
        accountId="a1" accounts={ACCOUNTS} firms={FIRMS} trades={[]} strategies={[]}
        setPage={setPage} setSelectedAccountDetailId={setSelected} archivedMeta={{}}
      />
    );
    fireEvent.click(screen.getByTitle("Changer de compte"));
    fireEvent.click(screen.getByRole("option", { name: /Compte perso/ }));
    expect(setSelected).toHaveBeenCalledWith("a2");
    expect(setPage).toHaveBeenCalledWith("account-detail");
  });

  describe("Statistiques selon la période de la timeline", () => {
    it("recalcule le winrate, le profit factor et les jours tradés pour la période choisie", () => {
      renderPage("a2", [
        { id: "old", account_id: "a2", date: "2025-11-15", pnl: 100 },
        { id: "feb", account_id: "a2", date: "2026-02-01", pnl: -100 },
        { id: "sunday", account_id: "a2", date: "2026-11-08", pnl: 100 },
        { id: "one", account_id: "a2", date: "2026-11-09", pnl: 100 },
        { id: "two", account_id: "a2", date: "2026-11-10", pnl: 100 },
        { id: "three", account_id: "a2", date: "2026-11-12", pnl: -50 },
      ]);

      expect(screen.getAllByText("60.0%").length).toBeGreaterThan(0);
      expect(screen.getAllByText("2.00").length).toBeGreaterThan(0);

      fireEvent.click(screen.getByRole("button", { name: "1S" }));
      expect(screen.getAllByText("66.7%").length).toBeGreaterThan(0);
      expect(screen.getAllByText("4.00").length).toBeGreaterThan(0);

      fireEvent.click(screen.getByRole("button", { name: "Avancé" }));
      const daysLabel = screen.getByText("Total trading days");
      expect(daysLabel.parentElement?.textContent).toContain("3");
    });
  });

  it("ramène à la liste des comptes depuis un compte sans firme", () => {
    const { setPage } = renderPage("a2");
    fireEvent.click(screen.getByRole("button", { name: /^comptes$|^accounts$/i }));
    expect(setPage).toHaveBeenCalledWith("accounts");
  });

  it("ne propose plus de lien vers la firme", () => {
    renderPage("a1");
    expect(screen.queryByRole("button", { name: "Topstep" })).toBeNull();
  });

  it("trace la cible sur la courbe d'un compte financé", () => {
    renderPage("a1", [
      { id: "one", account_id: "a1", date: "2026-11-09", pnl: 100 },
      { id: "two", account_id: "a1", date: "2026-11-10", pnl: 100 },
    ]);

    expect(screen.getByText(/\$53,000/)).toBeTruthy();
  });

  it("sépare l'identité du compte du premier chiffre par le même filet que les chiffres entre eux", () => {
    renderPage("a1");

    const stats = screen.getByLabelText("Résumé du compte").querySelector("dl");
    const cells = Array.from(stats?.children || []) as HTMLElement[];
    expect(cells.length).toBeGreaterThan(1);
    for (const cell of cells) expect(cell.style.borderLeft).toBe(cells[0].style.borderLeft);
    expect(cells[0].style.borderLeft).toMatch(/^1px solid/);
    // La zone elle-même n'a plus de bordure : elle courait sur toute la hauteur.
    expect(stats?.style.borderLeft).toBe("");
  });
});
