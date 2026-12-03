import { describe, it, expect } from "vitest";
import { mergeWithoutInternalTransfers, ownedBankSlugs } from "@/lib/bank/internalTransfers";
import type { BankTransaction } from "@/lib/bank/transactions";

/* Ce que ce module tient : un virement vers un de SES comptes ne pèse pas dans
   les dépenses — et un virement vers quelqu'un d'autre, si. */

let n = 0;
const tx = (label: string, amount: number, date = "2026-11-10", kind: BankTransaction["kind"] = "transfer"): BankTransaction => ({
  id: `t${++n}`, date, label, detail: null, amount, currency: "EUR", kind, pending: false,
});

describe("Virements internes", () => {
  it("retire un virement vers une banque où l'on détient un actif saisi à la main", () => {
    const owned = ownedBankSlugs([{ name: "Revolut", institution: null, type: "checking" }]);
    const bourso = [tx("VIR INST VERS REVOLUT", -300), tx("CARTE CARREFOUR", -42, "2026-11-10", "card")];
    const out = mergeWithoutInternalTransfers({ a: bourso }, ["a"], owned);
    expect(out.map((t) => t.label)).toEqual(["CARTE CARREFOUR"]);
  });

  it("garde le virement quand la banque d'en face n'est pas dans le patrimoine", () => {
    const owned = ownedBankSlugs([{ name: "Livret", institution: "BoursoBank", type: "savings" }]);
    const out = mergeWithoutInternalTransfers({ a: [tx("VIR INST VERS REVOLUT", -300)] }, ["a"], owned);
    expect(out).toHaveLength(1);
  });

  it("ne compte pas un crédit immobilier comme un compte à soi", () => {
    /* Une mensualité versée à sa banque prêteuse est une vraie sortie. */
    const owned = ownedBankSlugs([{ name: "Prêt maison", institution: "Crédit Agricole", type: "loan" }]);
    expect(owned.size).toBe(0);
  });

  it("apparie un débit et un crédit du même montant entre deux comptes agrégés, libellés muets compris", () => {
    const out = mergeWithoutInternalTransfers(
      {
        a: [tx("VIR SEPA 8821", -250, "2026-11-10")],
        b: [tx("VIR SEPA RECU 8821", 250, "2026-11-12"), tx("VIR SALAIRE", 1800, "2026-11-12")],
      },
      ["a", "b"],
      new Set(),
    );
    expect(out.map((t) => t.label)).toEqual(["VIR SALAIRE"]);
  });

  it("n'apparie pas deux opérations d'un même compte", () => {
    /* Un virement envoyé puis reçu en retour sur le même compte (remboursement
       d'un ami) ne déplace rien entre ses comptes : les deux restent. */
    const out = mergeWithoutInternalTransfers(
      { a: [tx("VIR A M MARTIN", -50), tx("VIR DE M MARTIN", 50)] },
      ["a"],
      new Set(),
    );
    expect(out).toHaveLength(2);
  });

  it("n'utilise chaque crédit qu'une fois", () => {
    const out = mergeWithoutInternalTransfers(
      {
        a: [tx("VIR SEPA", -100, "2026-11-10"), tx("VIR SEPA", -100, "2026-11-10")],
        b: [tx("VIR RECU", 100, "2026-11-11")],
      },
      ["a", "b"],
      new Set(),
    );
    expect(out).toHaveLength(1);
  });
});
