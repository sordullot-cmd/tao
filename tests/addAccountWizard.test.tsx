import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

/* Les écritures en base sont simulées ; le catalogue, lui, est le vrai — c'est
   lui que l'écran doit montrer. */
const createFirm = vi.fn();
const createFirmAccounts = vi.fn();
vi.mock("@/lib/propFirms", async () => {
  const actual = await vi.importActual<typeof import("@/lib/propFirms")>("@/lib/propFirms");
  return { ...actual, createFirm, createFirmAccounts };
});

/* Mock de useCloudState qui RELAIE entre instances (cf. CLAUDE.md) et garde
   la dernière valeur écrite pour la vérifier. */
const store: { value: Record<string, unknown> } = { value: {} };
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (_k: string, _c: string, def: unknown) => {
    const [, force] = React.useReducer((x: number) => x + 1, 0);
    const set = (v: unknown) => {
      store.value = typeof v === "function" ? (v as (p: unknown) => Record<string, unknown>)(store.value) : v as Record<string, unknown>;
      force();
    };
    return [store.value ?? def, set];
  },
}));

const { default: AddAccountWizard } = await import("@/components/modals/AddAccountWizard");

/** La carte d'une taille, repérée par son libellé héros (« 50K »). */
const card = (size: string) => screen.getByText(size).closest("article") as HTMLElement;
const firmList = () => screen.getByRole("complementary");

describe("AddAccountWizard", () => {
  let n = 0;
  beforeEach(() => {
    store.value = {};
    n = 0;
    createFirm.mockReset().mockResolvedValue({ id: "f-new", name: "Alpha Futures", brand: "alphafutures" });
    createFirmAccounts.mockReset().mockImplementation(async () => [{ id: `acc${++n}`, name: `Compte ${n}` }]);
  });

  it("demande d'abord prop firm ou compte personnel", () => {
    render(<AddAccountWizard firms={[]} userId="u1" onClose={() => {}} />);
    expect(screen.getByText("Prop firm account")).toBeTruthy();
    expect(screen.getByText("Personal account")).toBeTruthy();
  });

  it("ouvre, dans la même fenêtre, la liste des firmes à gauche et une firme déjà dépliée à droite", () => {
    render(<AddAccountWizard firms={[]} userId="u1" onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prop firm account"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(within(firmList()).getByText("Apex Trader Funding")).toBeTruthy();
    expect(within(firmList()).getByText("Topstep")).toBeTruthy();
    // Jamais de colonne vide : des onglets de programmes sont déjà là.
    expect(screen.getAllByRole("tab").length).toBeGreaterThan(0);
  });

  it("ouvre d'emblée la firme que l'utilisateur possède déjà", () => {
    render(<AddAccountWizard firms={[{ id: "f9", name: "Mon Topstep", brand: "topstep" }]} userId="u1" onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prop firm account"));
    expect(screen.getByRole("tab", { name: /^Trading Combine/ })).toBeTruthy();
  });

  it("passe d'une firme à l'autre sans quitter la fenêtre", () => {
    render(<AddAccountWizard firms={[]} userId="u1" onClose={() => {}} />);
    fireEvent.click(screen.getByText("Prop firm account"));
    fireEvent.click(within(firmList()).getByText("Alpha Futures"));
    const tabs = screen.getAllByRole("tab").map((el) => el.textContent || "");
    for (const name of ["Zero", "Standard", "Advanced", "Direct"]) {
      expect(tabs.some((txt) => txt.startsWith(name))).toBe(true);
    }
    fireEvent.click(within(firmList()).getByText("Topstep"));
    expect(screen.getByRole("tab", { name: /^Trading Combine/ })).toBeTruthy();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("met une carte par taille : taille, lignes alignées, aucune notice", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /^Advanced/ }));
    for (const s of ["50K", "100K", "150K"]) expect(card(s)).toBeTruthy();
    const c = card("50K");
    expect(within(c).getByText("Target")).toBeTruthy();
    expect(within(c).getByText("Max loss")).toBeTruthy();
    expect(within(c).queryByText(/survives|Account-ending|trailing/i)).toBeNull();
  });

  it("retourne une carte seule sur les règles du financé, les autres restent en évaluation", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    fireEvent.click(within(card("50K")).getByRole("button", { name: "Show funded rules" }));
    expect(within(card("50K")).queryByText("Target")).toBeNull();
    expect(within(card("50K")).getByText("Payout days")).toBeTruthy();
    expect(within(card("100K")).getByText("Target")).toBeTruthy();
  });

  it("verrouille un programme direct sur le financé", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /^Direct/ }));
    expect(within(card("50K")).queryByRole("button", { name: /Show evaluation|Show funded/ })).toBeNull();
    expect(within(card("50K")).getByText("Payout days")).toBeTruthy();
  });

  it("affiche un seul prix, remise déjà comprise, sans prix barré ni code", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /^Standard/ }));
    const c = card("50K");
    expect(within(c).getByText(/^\$64\.50/)).toBeTruthy();
    expect(within(c).queryByText("$129")).toBeNull();
    expect(within(c).queryByText(/^−\d+ %$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Copy code/ })).toBeNull();
  });

  it("convertit les prix en euros pour qui a choisi l'euro, le dollar en infobulle", () => {
    localStorage.setItem("tao_base_currency", "EUR");
    localStorage.setItem("tao_fx_usd_eur", JSON.stringify({ rate: 0.9, at: Date.now() }));
    try {
      render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
      fireEvent.click(screen.getByRole("tab", { name: /^Standard/ }));
      const price = within(card("50K")).getByText(/^€58\.05/);
      expect(price.getAttribute("title")).toMatch(/^\$64\.50/);
    } finally {
      localStorage.removeItem("tao_base_currency");
      localStorage.removeItem("tao_fx_usd_eur");
    }
  });

  it("convertit en dollars un prix facturé en euros (FTMO CFD), l'euro en infobulle", () => {
    localStorage.setItem("tao_fx_usd_eur", JSON.stringify({ rate: 0.9, at: Date.now() }));
    try {
      render(<AddAccountWizard firms={[]} userId="u1" initialBrand="ftmo" onClose={() => {}} />);
      const price = within(card("10K")).getByText(/^\$98\.89/);
      expect(price.getAttribute("title")).toBe("€89");
    } finally {
      localStorage.removeItem("tao_fx_usd_eur");
    }
  });

  it("bascule Apex entre avec et sans frais d'activation, au prix de chacun", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="apex" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /^EOD/ }));
    expect(within(card("50K")).getByText(/^\$299\.50/)).toBeTruthy();
    fireEvent.click(within(card("50K")).getByRole("button", { name: "Show funded rules" }));
    expect(within(card("50K")).getByText(/Activation \$149/)).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Sans activation" }));
    expect(within(card("50K")).getByText(/^\$595/)).toBeTruthy();
    fireEvent.click(within(card("50K")).getByRole("button", { name: /Show funded rules/ }));
    expect(within(card("50K")).getByText(/Activation \$0/)).toBeTruthy();
  });

  it("range les programmes d'Alpha : Standard, Advanced, Zero, Direct", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    const names = screen.getAllByRole("tab").map((t) => t.textContent || "");
    expect(names.map((n) => n.match(/^(Standard|Advanced|Zero|Direct)/)?.[1]).filter(Boolean))
      .toEqual(["Standard", "Advanced", "Zero", "Direct"]);
  });

  it("bascule les montants en pourcentage du capital", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    const before = card("50K").textContent || "";
    fireEvent.click(screen.getByRole("radio", { name: "%" }));
    const after = card("50K").textContent || "";
    expect(after).not.toBe(before);
    expect(after).toMatch(/\d %/);
  });

  it("crée la firme au premier ajout, la réutilise ensuite, et range le programme dans le contrat", async () => {
    const onAccountsCreated = vi.fn();
    render(
      <AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} onAccountsCreated={onAccountsCreated} />
    );
    fireEvent.click(screen.getByRole("tab", { name: /^Advanced/ }));
    fireEvent.click(within(card("50K")).getByText("Add"));
    await waitFor(() => expect(onAccountsCreated).toHaveBeenCalledTimes(1));
    expect(within(card("50K")).getByText("Added ×1")).toBeTruthy();
    fireEvent.click(within(card("50K")).getByRole("button", { name: "Show funded rules" }));
    fireEvent.click(within(card("50K")).getByText("Add"));
    await waitFor(() => expect(onAccountsCreated).toHaveBeenCalledTimes(2));

    expect(createFirm).toHaveBeenCalledTimes(1);
    expect(createFirm).toHaveBeenCalledWith("u1", expect.objectContaining({ brand: "alphafutures" }));
    expect(createFirmAccounts.mock.calls[0][2]).toMatchObject({ accountType: "eval", size: "50k", count: 1 });
    expect(createFirmAccounts.mock.calls[1][1]).toMatchObject({ id: "f-new" });
    expect(createFirmAccounts.mock.calls[1][2]).toMatchObject({ accountType: "funded" });
    expect((store.value.acc1 as { program?: string })?.program).toBe("alphafutures:advanced");
    expect((store.value.acc2 as { fundedAt?: string })?.fundedAt).toBeTruthy();
    expect(screen.getByText("2 accounts added")).toBeTruthy();
  });

  it("choisit le drawdown par une bascule au-dessus des cartes, et range la bonne variante", async () => {
    createFirm.mockResolvedValue({ id: "f-td", name: "TradeDay", brand: "tradeday" });
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="tradeday" onClose={() => {}} />);
    const dd = screen.getByRole("radiogroup", { name: "Drawdown type" });
    expect(within(dd).getByRole("radio", { name: "Intraday" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(dd).getByRole("radio", { name: "EOD" }));
    fireEvent.click(within(card("50K")).getByText("Add"));
    await waitFor(() => expect(createFirmAccounts).toHaveBeenCalled());
    expect((store.value.acc1 as { program?: string })?.program).toBe("tradeday:quick-pay-eod");
  });

  it("passe le Select de Tradeify de Flex à Daily sans changer d'onglet", async () => {
    createFirm.mockResolvedValue({ id: "f-tf", name: "Tradeify", brand: "tradeify" });
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="tradeify" onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /^Select/ }));
    expect(card("300K")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Plan" })).getByRole("radio", { name: "Daily" }));
    expect(screen.getByRole("tab", { name: /^Select/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(within(card("50K")).getByText("Add"));
    await waitFor(() => expect(createFirmAccounts).toHaveBeenCalled());
    expect((store.value.acc1 as { program?: string })?.program).toBe("tradeify:select-daily");
  });

  it("montre Apex en deux onglets, EOD et intraday, sans bascule de drawdown", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="apex" onClose={() => {}} />);
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.queryByRole("radiogroup", { name: "Drawdown type" })).toBeNull();
  });

  it("propose avec ou sans perte journalière quand la firme laisse le choix", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="topstep" onClose={() => {}} />);
    const dll = screen.getByRole("radiogroup", { name: "Daily loss limit" });
    fireEvent.click(within(dll).getByRole("radio", { name: "Off" }));
    expect(within(card("50K")).getByText("None")).toBeTruthy();
  });

  it("n'affiche aucune bascule d'option pour un programme sans choix", () => {
    render(<AddAccountWizard firms={[]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />);
    expect(screen.queryByRole("radiogroup", { name: "Drawdown type" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Daily loss limit" })).toBeNull();
  });

  it("réutilise la firme existante de la même marque, même renommée", async () => {
    render(
      <AddAccountWizard firms={[{ id: "f1", name: "Mes Alpha", brand: "alphafutures" }]} userId="u1" initialBrand="alphafutures" onClose={() => {}} />
    );
    fireEvent.click(within(card("50K")).getByText("Add"));
    await waitFor(() => expect(createFirmAccounts).toHaveBeenCalled());
    expect(createFirm).not.toHaveBeenCalled();
    expect(createFirmAccounts.mock.calls[0][1]).toMatchObject({ id: "f1" });
  });
});
