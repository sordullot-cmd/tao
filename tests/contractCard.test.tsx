/**
 * La carte « contrat » d'un compte de prop firm.
 *
 * Ce qui est sous test, c'est ce qu'elle REFUSE d'annoncer : pas de bouton de
 * passage tant que les objectifs ne sont pas tenus, aucun bouton du tout quand
 * l'évaluation est perdue, et un montant retirable qui ne compte jamais deux
 * fois ce qui est déjà sorti.
 */

import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import ContractCard from "@/components/ui/contractCard";
import { resolveAccountRules } from "@/lib/propFirmRules";
import {
  evalProgress, normalizeContract, payoutState, resolveObjectives,
} from "@/lib/accountContracts";

const RULES = resolveAccountRules("apex", 50_000);

/** La carte telle que la page la monte : tout est déjà calculé en amont. */
const renderCard = (
  { funded = false, contract = {}, trades = [] as Array<Record<string, unknown>>, capital = 50_000 } = {},
  handlers: Record<string, unknown> = {},
) => {
  const c = normalizeContract(contract);
  const objectives = resolveObjectives(c, RULES, { funded });
  return render(
    <ContractCard
      funded={funded}
      firmName="Apex"
      capital={capital}
      contract={c}
      objectives={objectives}
      rules={RULES}
      progress={evalProgress(trades, objectives, funded ? { from: c.fundedAt, payouts: c.payouts } : {})}
      payout={payoutState(trades, c, objectives)}
      onPatch={vi.fn()}
      onAddPayout={vi.fn()}
      onRemovePayout={vi.fn()}
      onPassFunded={vi.fn()}
      {...handlers}
    />
  );
};

describe("visage « évaluation »", () => {
  it("dit que la consistency bloque, sans chiffrer le complément à répartir", () => {
    renderCard({
      contract: { target: 1_000 },
      trades: [{ date: "2026-09-01", pnl: 900 }, { date: "2026-09-02", pnl: 100 }],
    });
    expect(screen.getByText(/Limite de consistency dépassée/)).toBeTruthy();
    expect(screen.queryByText(/prochains jours/)).toBeNull();
  });

  it("dit ce qu'il manque tant que la cible n'est pas atteinte", () => {
    renderCard({ trades: [{ date: "2026-09-01", pnl: 1_000 }] });
    // En héros, le SOLDE à atteindre ; ce qui reste à faire passe dessous.
    expect(screen.getByText("Solde à atteindre")).toBeTruthy();
    expect(screen.getByText("$53,000.00")).toBeTruthy();
    expect(screen.getByText("encore $2,000.00 pour valider")).toBeTruthy();
  });

  it("garde le reste à faire en héros quand la taille du compte est inconnue", () => {
    renderCard({ trades: [{ date: "2026-09-01", pnl: 1_000 }], capital: 0 });
    expect(screen.getAllByText("Cible de profit").length).toBeGreaterThan(0);
    expect(screen.getByText("restants pour valider")).toBeTruthy();
  });

  it("ne propose plus rien quand la limite est franchie — il n'y a rien à rattraper", () => {
    renderCard({ trades: [{ date: "2026-09-01", pnl: -3_000 }] });
    expect(screen.queryByRole("button", { name: /financé/ })).toBeNull();
    expect(screen.getByText("Compte en échec")).toBeTruthy();
    expect(screen.getByText(/Plancher du drawdown touché/)).toBeTruthy();
  });
});

describe("visage « payouts » d'un compte tombé", () => {
  it("annonce l'échec et retire la saisie d'un retrait", () => {
    renderCard({
      funded: true,
      contract: { fundedAt: "2026-09-01" },
      trades: [{ date: "2026-09-02", pnl: -2_600 }],
    });
    expect(screen.getByText("Compte en échec")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Enregistrer un retrait/ })).toBeNull();
  });
});

describe("visage « payouts »", () => {
  const financé = { fundedAt: "2026-09-01" };
  /* Apex demande 8 jours tradés : deux séances ne suffisent pas, et c'est ce
     que la carte doit expliquer au lieu d'afficher un montant retirable. */
  const deuxSeances = [
    { date: "2026-09-02", pnl: 1_000 },
    { date: "2026-09-03", pnl: 500 },
  ];

  it("place le retrait à côté des réglages sous forme d'icône", () => {
    renderCard({ funded: true, contract: financé });

    const withdraw = screen.getByRole("button", { name: "Enregistrer un retrait" });
    const settings = screen.getByRole("button", { name: "Régler les objectifs" });
    expect(withdraw.parentElement).toBe(settings.parentElement);
    expect(withdraw.textContent).toBe("");
  });

  it("relie le cercle à la cible et n'affiche que le reste à valider", () => {
    renderCard({ funded: true, contract: financé, trades: deuxSeances });
    expect(screen.getByText("Solde à atteindre")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("encore $1,500.00 pour valider")).toBeTruthy();
    expect(screen.queryByText(/à retirer/)).toBeNull();
    expect(screen.queryByText(/de buffer restent sur le compte/)).toBeNull();
    expect(screen.getByText("2 / 8")).toBeTruthy();
  });

  it("ne compte pas deux fois un retrait déjà encaissé", () => {
    renderCard({
      funded: true,
      trades: deuxSeances,
      contract: {
        ...financé,
        consistencyPct: 0,
        payoutDays: 0,
        // Le matelas d'Apex est mis de côté ici : ce cas ne parle que du double
        // comptage, et il a sa propre épreuve juste en dessous.
        payoutBuffer: 0,
        payouts: [{ id: "p1", date: "2026-09-04", amount: 1_000 }],
      },
    });
    // Gagné 1 500, sorti 1 000 : 500 restent au compteur de profit financé.
    expect(screen.getByText("encore $2,500.00 pour valider")).toBeTruthy();
  });

  it("ne propose au retrait que ce qui dépasse le matelas de la firme", () => {
    /* Apex 50k : 2 100 de safety net. Sur 3 200 gagnés, seuls 1 100 peuvent
       sortir ; le solde proposé reste vérifié dans la modale de retrait. */
    renderCard({
      funded: true,
      contract: { ...financé, consistencyPct: 0, payoutDays: 0 },
      trades: [{ date: "2026-09-02", pnl: 3_200 }],
    });
    expect(screen.getByText("Cible atteinte")).toBeTruthy();
    expect(screen.queryByText(/de buffer restent sur le compte/)).toBeNull();
    expect(screen.getByText("$3,200.00 / $2,100.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer un retrait/ }));
    expect(screen.getByRole("spinbutton")).toHaveValue(1_100);
  });

  it("bloque le retrait tant que le matelas n'est pas dépassé", () => {
    renderCard({
      funded: true,
      contract: { ...financé, payoutDays: 0 },
      trades: [{ date: "2026-09-02", pnl: 2_000 }],
    });
    expect(screen.queryByText(/à retirer/)).toBeNull();
    // Le seuil de buffer reste consultable dans sa section dédiée.
    expect(screen.getByText("Buffer à conserver")).toBeTruthy();
    expect(screen.getByText("$2,000.00 / $2,100.00")).toBeTruthy();
    const drawdown = screen.getByText("Perte max. globale");
    const buffer = screen.getByText("Buffer à conserver");
    const drawdownColumn = drawdown.parentElement?.parentElement?.parentElement?.parentElement;
    const bufferColumn = buffer.parentElement?.parentElement?.parentElement?.parentElement;
    expect(drawdownColumn?.nextElementSibling).toBe(bufferColumn);
  });

  it("applique 40 % au funded et bloque un retrait si le meilleur jour dépasse la limite", () => {
    renderCard({
      funded: true,
      contract: { ...financé, payoutDays: 0, payoutBuffer: 0, payoutMin: 0 },
      trades: [
        { date: "2026-09-02", pnl: 900 },
        { date: "2026-09-03", pnl: 1_000 },
      ],
    });
    expect(screen.queryByText(/prochains jours/)).toBeNull();
    expect(screen.getByText(/sur 40% max/)).toBeTruthy();
  });
});

describe("réglages des objectifs", () => {
  const ouvrir = () => fireEvent.click(screen.getByRole("button", { name: "Régler les objectifs" }));

  it("ne montre en éval que ce qui borne le passage, sans les retraits", () => {
    renderCard();
    ouvrir();
    expect(screen.getByText("Jours de trading minimum")).toBeTruthy();
    expect(screen.queryByText("Le compte financé repart de cette date")).toBeNull();
    expect(screen.queryByText("Buffer à conserver")).toBeNull();
  });

  it("rend les retraits au financé et lui retire le minimum de jours", () => {
    renderCard({ funded: true, contract: { fundedAt: "2026-09-01" } });
    ouvrir();
    // « Minimum de retrait » se lit aussi sur la carte : on vise ce que seule
    // la modale porte.
    expect(screen.getByText("Le compte financé repart de cette date")).toBeTruthy();
    expect(screen.queryByText("Jours de trading minimum")).toBeNull();
  });

  it("propose un seuil de 50 % en éval et de 40 % en funded", () => {
    const { unmount } = renderCard();
    ouvrir();
    expect(screen.getByPlaceholderText("50")).toBeTruthy();
    unmount();

    renderCard({ funded: true, contract: { fundedAt: "2026-09-01" } });
    ouvrir();
    expect(screen.getByPlaceholderText("40")).toBeTruthy();
  });
});

describe("réglage de la cible", () => {
  it("propose en profit la cible relevée par la consistency", () => {
    const onPatch = vi.fn();
    // Apex 50k, cible 3 000, consistency 30 % : un jour à 1 500 impose 5 000.
    renderCard({ contract: { consistencyPct: 30 }, trades: [{ date: "2026-09-01", pnl: 1_500 }] }, { onPatch });
    fireEvent.click(screen.getByRole("button", { name: "Régler les objectifs" }));
    // La carte porte déjà « Cible de profit » : on vise le champ par sa valeur proposée.
    const field = screen.getByPlaceholderText("5000");
    fireEvent.change(field, { target: { value: "3500" } });
    expect(onPatch).toHaveBeenCalledWith({ target: 3_500 });
  });
});
