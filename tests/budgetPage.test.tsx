import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

/* La page Budget vient d'une autre app (Tailwind + react-query + API bancaire) ;
   elle a été réécrite dans l'idiome de tao. Ce test garde les règles de
   calcul qui font la valeur de la page — le reste (couleurs, marges) n'a pas à
   être figé par un test. */
const cloudStore = new Map<string, unknown>();
vi.mock("@/lib/hooks/useCloudState", () => ({
  useCloudState: (k: string, _c: string, d: unknown) => {
    const [v, setV] = React.useState(() => (cloudStore.has(k) ? cloudStore.get(k) : d));
    const set = (u: unknown) => setV((prev: unknown) => {
      const next = typeof u === "function" ? (u as (p: unknown) => unknown)(prev) : u;
      cloudStore.set(k, next);
      return next;
    });
    /* 3ᵉ élément : le hook réel annonce l'hydratation TERMINÉE dès qu'il n'y a
       pas d'utilisateur, ce qui est le cas ici. Un mock qui l'omet laisse les
       pages sur leur squelette de chargement, indéfiniment. */
    return [v, set, true];
  },
}));

/* Aucun mock de banque : la page ne lit plus aucun relevé. Elle a porté un bloc
   « ce mois-ci » qui en demandait deux (comptes et opérations) ; ce bloc est
   reparti sur la page Cashflow, qui le teste chez elle. */

import BudgetPage from "@/components/pages/BudgetPage";

/** Champ « part en % » d'une catégorie, repéré par son libellé accessible. */
const pctField = (name: string) =>
  screen.getByLabelText(`${name} share, in percent`) as HTMLInputElement;

/* Le champ revenu est le seul dont le placeholder n'est pas « 0 » — son <label>
   englobe aussi la devise et le « / mois », ce qui rend getByLabelText fragile. */
const incomeField = () => screen.getByPlaceholderText("2000") as HTMLInputElement;

describe("Page Budget", () => {
  it("déduit le montant du pourcentage, et le reste non alloué", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    // Revenu par défaut 2000, épargne à 20 % → 400.
    const amount = screen.getByLabelText("Savings & investing amount") as HTMLInputElement;
    expect(amount.value).toBe("400");

    // 30 + 15 + 8 + 5 + 10 + 20 = 88 % → il reste 12 %.
    expect(screen.getByText("12 %")).toBeTruthy();
    expect(screen.getByText("Left (unallocated)")).toBeTruthy();
  });

  it("annonce le dépassement au-delà de 100 %", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.change(pctField("Housing & bills"), { target: { value: "60" } });

    // 60 + 15 + 8 + 5 + 10 + 20 = 118 %.
    expect(screen.getByText("Over budget")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("118");
  });

  it("recalcule le pourcentage quand on saisit un montant", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    // 500 € sur 2000 € de revenu → 25 %.
    fireEvent.change(screen.getByLabelText("Transport amount"), { target: { value: "500" } });
    expect(pctField("Transport").value).toBe("25");
  });

  /* Le cœur de la page : un montant saisi à la main correspond à une dépense
     réelle (un loyer, un abonnement). Changer le revenu ne doit pas le déplacer
     — c'est la part en % qui s'ajuste. */
  it("garde les montants saisis quand le revenu change", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    /* La valeur saisie doit DIFFÉRER de celle déjà affichée (30 % de 2000 = 600) :
       sur un champ contrôlé, fireEvent.change à valeur identique n'émet aucun
       onChange — la catégorie ne serait jamais figée et le test ne prouverait rien. */
    const housing = () => screen.getByLabelText("Housing & bills amount") as HTMLInputElement;
    fireEvent.change(housing(), { target: { value: "700" } });
    fireEvent.blur(housing());
    expect(pctField("Housing & bills").value).toBe("35");

    // Revenu 2000 → 3000 : le loyer reste 700, sa part passe de 35 % à 23,3 %.
    fireEvent.change(incomeField(), { target: { value: "3000" } });
    expect(housing().value).toBe("700");
    expect(pctField("Housing & bills").value).toBe("23.3");

    // Une catégorie restée en pourcentage suit bien le revenu, elle.
    expect((screen.getByLabelText("Savings & investing amount") as HTMLInputElement).value).toBe("600");
  });

  it("libère un montant figé quand on saisit une part en pourcentage", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    const transport = () => screen.getByLabelText("Transport amount") as HTMLInputElement;
    fireEvent.change(transport(), { target: { value: "500" } });
    fireEvent.blur(transport());

    fireEvent.change(pctField("Transport"), { target: { value: "10" } });
    fireEvent.blur(pctField("Transport"));
    fireEvent.change(incomeField(), { target: { value: "4000" } });

    // Redevenue proportionnelle : 10 % de 4000.
    expect(transport().value).toBe("400");
  });

  /* Le cadenas est manuel : sans lui, rien ne protège une catégorie. Il doit
     donc figer la somme d'un clic, sans avoir à retaper la valeur affichée. */
  it("fige une catégorie d'un clic sur le cadenas", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.click(
      screen.getByLabelText("Lock Leisure & going out's amount (it will stop following income)")
    );
    fireEvent.change(incomeField(), { target: { value: "4000" } });

    // 10 % de 2000 = 200, figé : la somme reste, la part tombe à 5 %.
    expect((screen.getByLabelText("Leisure & going out amount") as HTMLInputElement).value).toBe("200");
    expect(pctField("Leisure & going out").value).toBe("5");
  });

  /* L'effet du cadenas est différé — il ne se voit qu'au changement de revenu.
     La colonne le nomme donc, et chaque cadenas porte son infobulle : le
     paragraphe d'aide qui disait la même chose sous le tableau a été retiré. */
  it("nomme la colonne du cadenas et son effet, sans paragraphe d'aide", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    expect(screen.getByText("Lock")).toBeTruthy();
    expect(
      screen.getByLabelText("Lock Leisure & going out's amount (it will stop following income)")
    ).toBeTruthy();
    expect(screen.queryByText(/Close its padlock/)).toBeNull();
  });

  it("crée un budget supplémentaire et bascule dessus", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.click(screen.getByRole("button", { name: "New" }));

    const nameField = screen.getByLabelText("Budget name (editable)") as HTMLInputElement;
    expect(nameField.value).toBe("New budget");
    // L'ancien budget reste accessible d'un clic.
    expect(screen.getByRole("button", { name: "My budget" })).toBeTruthy();
  });

  /* Dupliquer sert à comparer deux variantes du même budget : la copie doit
     partir des chiffres saisis, pas du 50/30/20 par défaut. */
  it("duplique le budget actif avec ses chiffres, et bascule dessus", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.change(incomeField(), { target: { value: "3000" } });
    fireEvent.change(pctField("Housing & bills"), { target: { value: "40" } });

    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));

    const nameField = screen.getByLabelText("Budget name (editable)") as HTMLInputElement;
    expect(nameField.value).toBe("My budget (copy)");
    expect(incomeField().value).toBe("3000");
    expect(pctField("Housing & bills").value).toBe("40");
    // L'original est intact, et toujours à un clic.
    expect(screen.getByRole("button", { name: "My budget" })).toBeTruthy();
  });

  /* Les deux plans partagent les mêmes id de catégories : modifier la copie ne
     doit pas toucher l'original. */
  it("laisse l'original intact quand la copie est modifiée", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    fireEvent.change(pctField("Savings & investing"), { target: { value: "35" } });

    fireEvent.click(screen.getByRole("button", { name: "My budget" }));
    expect(pctField("Savings & investing").value).toBe("20");
  });

  /* Le dernier plan créé arrive en fin de liste : on le glisse sur le premier
     pour le mettre en tête — c'est la tête que reprend la synthèse Patrimoine. */
  it("remonte un budget en tête quand on le glisse sur le premier", () => {
    cloudStore.clear();
    render(<BudgetPage />);

    fireEvent.click(screen.getByRole("button", { name: "New" }));

    const first = screen.getByRole("button", { name: "My budget" });
    const last = (screen.getByLabelText("Budget name (editable)") as HTMLElement).parentElement!;
    fireEvent.dragStart(last);
    fireEvent.dragOver(first);
    fireEvent.drop(first);

    const plans = [...cloudStore.values()].find((v) => Array.isArray((v as { plans?: unknown })?.plans)) as { plans: { name: string }[] };
    expect(plans.plans.map((p) => p.name)).toEqual(["New budget", "My budget"]);
  });

  /* Plus grosse part en haut, comme la figure — mais pas pendant la frappe :
     une ligne qui saute sous les doigts emporte le focus avec elle. */
  it("range les catégories par part décroissante, sans les bouger pendant la saisie", () => {
    cloudStore.clear();
    render(<BudgetPage />);
    const names = () => (screen.getAllByLabelText("Category name") as HTMLInputElement[]).map((i) => i.value);

    // 30 / 20 / 15 / 10 / 8 / 5.
    expect(names()[0]).toBe("Housing & bills");
    expect(names()[1]).toBe("Savings & investing");

    const transport = pctField("Transport");
    fireEvent.focus(transport);
    fireEvent.change(transport, { target: { value: "50" } });
    expect(names()[0]).toBe("Housing & bills");

    fireEvent.blur(transport);
    expect(names()[0]).toBe("Transport");
  });
});
