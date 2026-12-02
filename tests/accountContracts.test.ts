/**
 * Le contrat d'un compte de prop firm.
 *
 * Deux choses sont sous test, et ce sont les deux qui se calculaient faux :
 * le DRAWDOWN, qui ne se mesure pas pareil selon la firme, et le SOLDE
 * RETIRABLE, qui n'est pas le P&L — un retrait déjà encaissé ne peut pas être
 * retiré deux fois.
 */

import { describe, it, expect } from "vitest";
import { resolveAccountRules } from "@/lib/propFirmRules";
import {
  accountAxis, accountsToFail, accountsToRevive, contractOf, contractTypeOf, evalProgress, isFailedAccount,
  normalizeContract, normalizeStore, payoutState, progressByAccount,
  payoutsByAccount, resolveObjectives, withContract, withPayout, withoutPayout,
} from "@/lib/accountContracts";

const tr = (date: string, pnl: number, time = "10:00") => ({ date, exit_time: time, pnl });
const EMPTY = normalizeContract({});

/** Les objectifs d'un compte 50k sans firme connue : repli 6 % / 4 % / 2 % par jour. */
const plain = (over: Record<string, unknown> = {}) =>
  resolveObjectives(normalizeContract({ consistencyPct: 0, ...over }), resolveAccountRules(null, 50_000));

describe("barème des firmes", () => {
  it("prend la grille de la firme plutôt que le repli en pourcentage", () => {
    // Apex 50k : 2 000 de drawdown, là où 4 % en donnerait 2 000 aussi — mais
    // sur un 100k la grille dit 3 000 quand le repli dirait 4 000.
    expect(resolveAccountRules("apex", 100_000)).toMatchObject({ target: 6_000, source: "firm" });
    expect(resolveAccountRules(null, 100_000)).toMatchObject({ target: 6_000, source: "default" });
  });

  it("pose 2 000 en EOD trailing sur tout compte prop, quelle que soit la grille", () => {
    // Le 100k d'Apex disait 3 000, le statique de FTMO 10 000 : ni l'un ni
    // l'autre ne passe devant le plancher commun.
    for (const [brand, size] of [["apex", 100_000], ["topstep", 50_000], ["ftmo", 100_000], [null, 100_000], [null, null]] as const) {
      expect(resolveAccountRules(brand, size)).toMatchObject({ maxDD: 2_000, trailing: true });
    }
  });

  it("met la grille à l'échelle d'une taille absente du catalogue", () => {
    // 75k chez Apex : entre le 50k et le 100k, personne ne l'a écrit.
    const r = resolveAccountRules("apex", 75_000);
    expect(r.target).toBe(4_500);
    expect(r.source).toBe("firm");
  });

  it("reprend le safety net d'Apex comme matelas à conserver", () => {
    // Apex le publie en valeur de compte — 52 100 sur un 50k, 103 100 sur un
    // 100k — soit le drawdown de la taille plus 100 $, ramené ici en profit.
    expect(resolveAccountRules("apex", 50_000).payoutBuffer).toBe(2_100);
    expect(resolveAccountRules("apex", 100_000).payoutBuffer).toBe(3_100);
    // Personne d'autre n'en impose un : un matelas inventé bloquerait un retrait
    // légitime, ce qui est pire que de ne rien annoncer.
    expect(resolveAccountRules(null, 50_000).payoutBuffer).toBe(0);
    expect(resolveAccountRules("topstep", 50_000).payoutBuffer).toBe(0);
  });

  it("remplit une éval sans barème connu : 3 000 de cible, 2 000 de DD, 2 jours, aucune perte journalière sur un 50k", () => {
    expect(resolveAccountRules(null, 50_000)).toMatchObject({
      target: 3_000, maxDD: 2_000, minDays: 2, dailyLoss: 0, source: "default",
    });
    expect(resolveAccountRules("topstep", 50_000)).toMatchObject({
      target: 3_000, maxDD: 2_000, minDays: 2, dailyLoss: 0,
    });
    // Seule la firme qui la publie comme éliminatoire la garde.
    expect(resolveAccountRules("ftmo", 100_000).dailyLoss).toBe(5_000);
  });

  it("ne prête à personne le barème d'une voisine", () => {
    expect(resolveAccountRules("tradeify", 50_000).source).toBe("default");
  });
});

describe("règle de consistency", () => {
  it("applique 50 % en éval et 40 % en funded, avec une surcharge par compte", () => {
    expect(resolveObjectives(EMPTY, resolveAccountRules(null, 50_000)).consistencyPct).toBe(50);
    expect(resolveObjectives(EMPTY, resolveAccountRules(null, 50_000), { funded: true }).consistencyPct).toBe(40);
    expect(resolveObjectives(normalizeContract({ consistencyPct: 25 }), resolveAccountRules(null, 50_000)).consistencyPct).toBe(25);
    expect(resolveObjectives(
      normalizeContract({ consistencyPct: null }),
      resolveAccountRules(null, 50_000),
    ).consistencyPct).toBe(50);
  });

  it("retarde le passage tant que le meilleur jour dépasse la limite", () => {
    const obj = plain({ target: 1_000, minDays: 0, consistencyPct: 50 });
    const tropConcentré = evalProgress([tr("2026-09-01", 900), tr("2026-09-02", 100)], obj);
    expect(tropConcentré.bestDayPct).toBe(90);
    expect(tropConcentré.consistencyMet).toBe(false);
    expect(tropConcentré.consistencyRemaining).toBe(800);
    expect(tropConcentré.passed).toBe(false);

    const régulier = evalProgress([
      tr("2026-09-01", 900), tr("2026-09-02", 100), tr("2026-09-03", 1_000),
    ], obj);
    expect(régulier.bestDayPct).toBe(50);
    expect(régulier.consistencyRemaining).toBe(0);
    expect(régulier.passed).toBe(true);
  });

  it("remet la consistency à zéro à chaque retrait, sans déduire les retraits du profit", () => {
    const contract = normalizeContract({
      fundedAt: "2026-09-01", consistencyPct: 40, payoutDays: 0, payoutBuffer: 0, payoutMin: 0,
      payouts: [{ id: "p1", date: "2026-09-04", amount: 500 }],
    });
    const obj = resolveObjectives(contract, resolveAccountRules(null, 50_000), { funded: true });
    const trades = [
      tr("2026-08-20", 10_000), // avant le passage : hors période
      tr("2026-09-02", 900),
      tr("2026-09-03", 1_000), // cycle d'avant le retrait : ne compte plus
      tr("2026-09-05", 1_000),
    ];
    // Seul le 05/09 compte : 1 000 sur 1 000, soit 100 %.
    const état = payoutState(trades, contract, obj);
    expect(état.blocker).toBe("Limite de consistency dépassée");

    // 1 000 sur 2 700 : 37 %, sous la limite — le profit n'est pas amputé du retrait.
    const conforme = payoutState([...trades, tr("2026-09-06", 800), tr("2026-09-07", 900)], contract, obj);
    expect(conforme.eligible).toBe(true);

    const p = evalProgress(trades, obj, { from: contract.fundedAt, payouts: contract.payouts, today: "2026-09-10" });
    expect(p.bestDay).toBe(1_000);
    expect(p.tradingPnl).toBe(1_000);
  });

  it("compte les jours qualifiants depuis le dernier retrait", () => {
    const contract = normalizeContract({
      fundedAt: "2026-09-01", payoutDays: 3, payoutBuffer: 0, payoutMin: 0, consistencyPct: 0,
      payouts: [{ id: "p1", date: "2026-09-04", amount: 500 }],
    });
    const obj = resolveObjectives(contract, resolveAccountRules(null, 50_000), { funded: true });
    const trades = [tr("2026-09-02", 400), tr("2026-09-03", 400), tr("2026-09-04", 400), tr("2026-09-05", 400)];
    expect(payoutState(trades, contract, obj).daysTraded).toBe(1);
  });

  it("prend la journée en cours dans la consistency sans attendre la clôture", () => {
    const obj = plain({ consistencyPct: 40 });
    const p = evalProgress([tr("2026-09-01", 500), tr("2026-09-02", 2_000)], obj, { today: "2026-09-02" });
    expect(p.bestDay).toBe(2_000);
    expect(p.tradingPnl).toBe(2_500);
  });

  it("arrondit le complément au centime supérieur pour ne pas rester juste au-dessus du seuil", () => {
    const obj = plain({ consistencyPct: 40 });
    const état = evalProgress([
      tr("2026-09-01", 100), tr("2026-09-02", 50.003), tr("2026-09-03", 50.003),
    ], obj);
    expect(état.consistencyRemaining).toBe(50);
  });
});

describe("cible d'une évaluation à consistency", () => {
  it("relève la cible quand le meilleur jour l'exige", () => {
    // 50 % de consistency, cible 3 000 : un jour à 2 000 impose plus de 4 000.
    const obj = plain({ consistencyPct: 50 });
    const p = evalProgress([tr("2026-09-01", 2_000), tr("2026-09-02", 1_000)], obj, { today: "2026-09-10" });
    expect(obj.targetFollowsConsistency).toBe(true);
    expect(p.target).toBeCloseTo(4_000.01, 2);
    expect(p.targetRaised).toBe(true);
    expect(p.passed).toBe(false);
  });

  it("ne descend jamais sous la cible de la firme", () => {
    const obj = plain({ consistencyPct: 50 });
    const p = evalProgress([tr("2026-09-01", 500)], obj, { today: "2026-09-10" });
    expect(p.target).toBe(obj.target);
    expect(p.targetRaised).toBe(false);
  });

  it("garde 3 000 jusqu'à ce que la consistency exige plus, puis monte un peu", () => {
    const obj = plain({ consistencyPct: 50 });
    const sous = evalProgress([tr("2026-09-01", 1_400), tr("2026-09-02", 500)], obj, { today: "2026-09-10" });
    expect(sous.target).toBe(3_000);
    const dessus = evalProgress([tr("2026-09-01", 1_560), tr("2026-09-02", 500)], obj, { today: "2026-09-10" });
    expect(dessus.target).toBeCloseTo(3_120.01, 2);
  });

  it("n'ajoute rien tant qu'il n'y a pas de trade", () => {
    const obj = plain({ consistencyPct: 50 });
    expect(evalProgress([], obj).target).toBe(3_000);
  });

  it("donne au financé sans cible celle de sa consistency, dès qu'il a des trades", () => {
    const contract = normalizeContract({ fundedAt: "2026-09-01", consistencyPct: 40 });
    const sansCible = { ...resolveAccountRules(null, 50_000), target: 0 };
    const obj = resolveObjectives(contract, sansCible, { funded: true });
    expect(evalProgress([], obj, { from: contract.fundedAt }).target).toBe(0);
    const p = evalProgress([tr("2026-09-02", 900), tr("2026-09-03", 300)], obj, { from: contract.fundedAt, today: "2026-09-10" });
    expect(p.target).toBeCloseTo(2_250.01, 2);
  });

  it("laisse intacte une cible saisie à la main", () => {
    const obj = plain({ target: 3_000, consistencyPct: 50 });
    const p = evalProgress([tr("2026-09-01", 2_000)], obj, { today: "2026-09-10" });
    expect(obj.targetFollowsConsistency).toBe(false);
    expect(p.target).toBe(3_000);
  });
});

describe("progression d'une évaluation", () => {
  const parcours = [tr("2026-09-01", 2_000), tr("2026-09-02", -800), tr("2026-09-03", 1_900)];

  it("mesure le drawdown depuis le PIC quand la firme le veut ainsi", () => {
    // +2 000 puis -800 : le trailing a mangé 800, le statique rien du tout —
    // le cumul n'est jamais repassé sous zéro.
    const deuxJours = parcours.slice(0, 2);
    const statique = resolveObjectives(normalizeContract({ trailing: false }), resolveAccountRules("ftmo", 100_000));
    expect(evalProgress(deuxJours, statique).ddUsed).toBe(0);
    const apex = resolveObjectives(EMPTY, resolveAccountRules("apex", 50_000));
    expect(evalProgress(deuxJours, apex).ddUsed).toBe(800);
  });

  it("n'annonce le passage que si la cible ET les jours minimum sont tenus", () => {
    const atteint = plain({ target: 3_000, minDays: 3 });
    expect(evalProgress(parcours, atteint).passed).toBe(true);
    expect(evalProgress(parcours, plain({ target: 3_000, minDays: 5 })).passed).toBe(false);
    expect(evalProgress(parcours, plain({ target: 9_000, minDays: 3 })).passed).toBe(false);
  });

  it("distingue une limite franchie d'un objectif pas encore atteint", () => {
    const perdu = evalProgress([tr("2026-09-01", -3_000)], plain({ target: 3_000, maxDD: 2_500 }));
    expect(perdu.breached).toBe(true);
    expect(perdu.passed).toBe(false);
    expect(evalProgress([tr("2026-09-01", 500)], plain({ target: 3_000 })).breached).toBe(false);
  });

  it("compte la pire JOURNÉE, pas le pire trade", () => {
    const journee = [tr("2026-09-01", -400, "09:00"), tr("2026-09-01", 300, "14:00")];
    expect(evalProgress(journee, plain({ dailyLoss: 350 })).worstDay).toBe(-100);
  });
});

describe("drawdown EOD et échec du compte", () => {
  const apex = resolveObjectives(EMPTY, resolveAccountRules("apex", 50_000));

  it("ne fait pas payer un pic intraday rendu dans la séance", () => {
    // +2 000 à 10 h, −1 800 à 14 h : la clôture est à +200, le plancher n'a
    // monté que de 200. En trailing intraday il serait déjà verrouillé à 0.
    const seance = [tr("2026-09-01", 2_000, "10:00"), tr("2026-09-01", -1_800, "14:00")];
    const p = evalProgress(seance, apex);
    expect(p.peak).toBe(200);
    expect(p.floor).toBe(-1_800);
    expect(p.breached).toBe(false);
  });

  it("ne fait pas monter le plancher tant que la séance du jour n'est pas close", () => {
    // +1 500 aujourd'hui : le solde le compte, le plancher attend la clôture.
    const p = evalProgress([tr("2026-09-01", 1_500, "10:00")], apex, { today: "2026-09-01" });
    expect(p.pnl).toBe(1_500);
    expect(p.peak).toBe(0);
    expect(p.floor).toBe(-2_000);
    // Le lendemain, la même journée est close : il a monté.
    expect(evalProgress([tr("2026-09-01", 1_500, "10:00")], apex, { today: "2026-09-02" }).floor).toBe(-500);
  });

  it("fait monter le plancher avec la clôture, et le touche en séance", () => {
    // Clôture à +2 000 : plancher verrouillé à 0. Le lendemain, −2 500 le touche.
    const p = evalProgress([tr("2026-09-01", 2_000), tr("2026-09-02", -2_500)], apex);
    expect(p.breached).toBe(true);
    expect(p.failReason).toBe("drawdown");
    expect(p.failedAt).toBe("2026-09-02");
    expect(p.ddLeft).toBe(0);
  });

  it("arrête le plancher au capital de départ", () => {
    // +6 000 à la clôture : sans verrou le plancher serait à +4 000.
    const p = evalProgress([tr("2026-09-01", 6_000), tr("2026-09-02", -3_000)], apex);
    expect(p.floor).toBe(0);
    expect(p.breached).toBe(false);
    expect(p.ddLeft).toBe(3_000);
  });

  it("reste en échec même quand le P&L remonte ensuite", () => {
    const p = evalProgress([tr("2026-09-01", -2_600), tr("2026-09-02", 4_000)], apex);
    expect(p.breached).toBe(true);
    expect(p.passed).toBe(false);
    expect(p.failedAt).toBe("2026-09-01");
  });

  it("garde le drawdown statique quand le compte le demande", () => {
    // Perte journalière levée : ce cas ne parle que du plancher statique.
    const statique = plain({ maxDD: 2_500, trailing: false, dailyLoss: 0 });
    const p = evalProgress([tr("2026-09-01", 2_000), tr("2026-09-02", -2_400)], statique);
    expect(p.floor).toBe(-2_500);
    expect(p.breached).toBe(false);
  });

  it("met en échec un financé qui touche son plancher depuis le passage", () => {
    const contrat = normalizeContract({ fundedAt: "2026-09-01" });
    // Les gains d'éval (avant le passage) ne prêtent aucune marge au financé.
    const trades = [tr("2026-08-20", 3_000), tr("2026-09-02", -2_500)];
    const p = evalProgress(trades, apex, { from: contrat.fundedAt, payouts: contrat.payouts });
    expect(p.breached).toBe(true);
    const etat = payoutState(trades, contrat, apex);
    expect(etat.failed).toBe(true);
    expect(etat.eligible).toBe(false);
    expect(etat.blocker).toBe("Compte en échec");
  });

  it("déduit les retraits du solde sans faire bouger le plancher", () => {
    const contrat = normalizeContract({
      fundedAt: "2026-09-01",
      payouts: [{ date: "2026-09-03", amount: 3_000 }],
    });
    // Clôture à +6 000 : plancher verrouillé à 0. Retrait de 3 000 → +3 000.
    const trades = [tr("2026-09-02", 6_000), tr("2026-09-04", -2_000)];
    const p = evalProgress(trades, apex, { from: contrat.fundedAt, payouts: contrat.payouts });
    expect(p.pnl).toBe(1_000);
    expect(p.floor).toBe(0);
    expect(p.breached).toBe(false);
  });
});

describe("drawdown d'un financé", () => {
  it("passe tout financé en EOD trailing, même chez une firme à plancher statique", () => {
    const ftmo = resolveAccountRules("ftmo", 100_000);
    expect(resolveObjectives(EMPTY, ftmo, { funded: true }).trailing).toBe(true);
    // Un choix posé sur le compte reste le plus fort.
    expect(resolveObjectives(normalizeContract({ trailing: false }), ftmo, { funded: true }).trailing).toBe(false);
  });

  it("prend 2 000 de drawdown quand la taille du compte manque", () => {
    expect(resolveObjectives(EMPTY, resolveAccountRules(null, null), { funded: true }).maxDD).toBe(2_000);
  });

  it("bloque le plancher au capital une fois que la clôture a rattrapé les 2 000", () => {
    const obj = resolveObjectives(EMPTY, resolveAccountRules("apex", 50_000), { funded: true });
    const avant = evalProgress([tr("2026-09-02", 1_500)], obj, { from: "2026-09-01" });
    expect(avant.locked).toBe(false);
    expect(avant.floor).toBe(-500);
    // +2 600 à la clôture : sans verrou le plancher monterait à +600, soit 50 600.
    const après = evalProgress([tr("2026-09-02", 2_600), tr("2026-09-03", -1_000)], obj, { from: "2026-09-01" });
    expect(après.locked).toBe(true);
    expect(après.floor).toBe(0);
    expect(accountAxis(50_000, après, obj).floor).toBe(50_000);
  });
});

describe("bascule en type « échec »", () => {
  const trades = [
    { ...tr("2026-09-01", -2_600), account_id: "ko" },
    { ...tr("2026-09-01", 300), account_id: "ok" },
  ];
  const comptes = [
    { id: "ko", account_type: "eval", eval_account_size: "50k" },
    { id: "ok", account_type: "eval", eval_account_size: "50k" },
    { id: "live", account_type: "live" },
  ];

  it("désigne les seuls comptes vivants dont le plancher vient d'être touché", () => {
    expect(accountsToFail(comptes, trades, {}, new Map())).toEqual([{ id: "ko", from: "eval" }]);
  });

  it("ne rebascule jamais un compte déjà en échec", () => {
    const tombé = comptes.map(a => (a.id === "ko" ? { ...a, account_type: "failed" } : a));
    expect(accountsToFail(tombé, trades, {}, new Map())).toEqual([]);
    expect(isFailedAccount(tombé[0])).toBe(true);
  });

  it("ne fait plus tomber un compte sur une seule journée à −1 000", () => {
    const journée = [{ ...tr("2026-09-01", -1_200), account_id: "a" }];
    expect(accountsToFail([{ id: "a", account_type: "eval", eval_account_size: "50k" }], journée, {}, new Map())).toEqual([]);
  });

  it("rend à son type d'avant le compte que plus rien ne fait tomber", () => {
    const journée = [
      { ...tr("2026-09-01", -1_200), account_id: "dll" },
      { ...tr("2026-09-01", -2_600), account_id: "dd" },
    ];
    const tombés = [
      { id: "dll", account_type: "failed", eval_account_size: "50k" },
      { id: "dd", account_type: "failed", eval_account_size: "50k" },
      { id: "vide", account_type: "failed", eval_account_size: "50k" },
    ];
    const store = { dll: normalizeContract({ failedFrom: "funded", fundedAt: "2026-08-01" }) };
    // Le drawdown reste touché ; un compte sans trade chargé ne prouve rien.
    expect(accountsToRevive(tombés, journée, store, new Map())).toEqual([{ id: "dll", to: "funded" }]);
  });

  it("relit un compte tombé sous son type d'avant", () => {
    const contrat = normalizeContract({ failedFrom: "funded" });
    expect(contractTypeOf({ account_type: "failed" }, contrat)).toBe("funded");
    // Sans trace du type d'avant, l'éval est la lecture la plus fréquente.
    expect(contractTypeOf({ account_type: "failed" }, EMPTY)).toBe("eval");
    const store = { ko: normalizeContract({ failedFrom: "eval" }) };
    const tombé = [{ id: "ko", account_type: "failed", eval_account_size: "50k" }];
    expect(progressByAccount(tombé, trades, store, new Map()).get("ko")?.breached).toBe(true);
  });
});

describe("l'axe du compte", () => {
  const apex = resolveObjectives(EMPTY, resolveAccountRules("apex", 50_000));
  const axeDe = (trades: Array<{ date: string; exit_time?: string; pnl: number }>) =>
    accountAxis(50_000, evalProgress(trades, apex), apex);

  it("pose le plancher à « capital moins drawdown » tant qu'aucun pic n'a été fait", () => {
    const axe = axeDe([tr("2026-09-01", -300)]);
    expect(axe.floor).toBe(48_000);
    expect(axe.ceiling).toBe(53_000);
    expect(axe.current).toBe(49_700);
  });

  it("fait monter le plancher avec le pic quand le drawdown suit", () => {
    // +2 000 puis -800 : le pic reste à 2 000, le plancher a suivi.
    expect(axeDe([tr("2026-09-01", 2_000), tr("2026-09-02", -800)]).floor).toBe(50_000);
  });

  it("laisse le plancher immobile quand le drawdown est statique", () => {
    const statique = resolveObjectives(normalizeContract({ trailing: false }), resolveAccountRules("ftmo", 100_000));
    const axe = accountAxis(100_000, evalProgress([tr("2026-09-01", 4_000)], statique), statique);
    expect(axe.floor).toBe(98_000);
  });

  it("retombe en P&L pur quand la taille du compte n'est pas renseignée", () => {
    const axe = accountAxis(null, evalProgress([tr("2026-09-01", 500)], apex), apex);
    expect(axe.start).toBe(0);
    expect(axe.floor).toBe(-1_500);
  });
});

describe("retraits d'un compte financé", () => {
  const financé = normalizeContract({ fundedAt: "2026-09-01" });
  const trades = [tr("2026-08-20", 5_000), tr("2026-09-02", 1_000), tr("2026-09-03", 500)];

  it("ignore ce qui a été gagné AVANT le passage financé", () => {
    expect(payoutState(trades, financé, plain()).earned).toBe(1_500);
  });

  it("retire du disponible ce qui a déjà été sorti", () => {
    const avec = normalizeContract({
      fundedAt: "2026-09-01",
      payouts: [{ id: "p1", date: "2026-09-04", amount: 1_000 }],
    });
    const st = payoutState(trades, avec, plain());
    expect(st.withdrawn).toBe(1_000);
    expect(st.available).toBe(500);
  });

  it("bloque tant que les jours de la firme ne sont pas faits, et dit lesquels", () => {
    const st = payoutState(trades, financé, plain({ payoutDays: 5 }));
    expect(st.eligible).toBe(false);
    expect(st.available).toBe(0);
    expect(st.blocker).toBe("Encore 3 jours tradés");
  });

  it("ne compte comme gagnante qu'une journée au-dessus du seuil de la firme", () => {
    const topstep = resolveObjectives(
      normalizeContract({ fundedAt: "2026-09-01" }),
      resolveAccountRules("topstep", 50_000),
    );
    // Topstep : une journée ne compte qu'à partir de 200 $. La séance à +500 y
    // est, celle à +1 000 aussi ; il en manque donc trois sur cinq.
    const st = payoutState(trades, financé, topstep);
    expect(st.winDays).toBe(2);
    expect(st.blocker).toBe("Encore 3 jours gagnants");
  });

  it("laisse le matelas sur le compte au lieu de le proposer au retrait", () => {
    // +3 200 avec 2 600 de matelas : 600 sortent, et les 2 600 restent là —
    // demander les 3 200 ferait refuser le payout en entier.
    const st = payoutState([tr("2026-09-02", 3_200)], financé, plain({ payoutBuffer: 2_600 }));
    expect(st.buffer).toBe(2_600);
    expect(st.withdrawable).toBe(600);
    expect(st.available).toBe(600);
    expect(st.eligible).toBe(true);
  });

  it("bloque tant que le matelas n'est pas dépassé, compte en gain ou non", () => {
    const st = payoutState([tr("2026-09-02", 2_000)], financé, plain({ payoutBuffer: 2_600 }));
    expect(st.available).toBe(0);
    expect(st.blocker).toBe("Buffer à conserver pas encore dépassé");
    // Pile au niveau : le matelas est constitué, mais rien ne le dépasse — une
    // demande à 0 n'existe pas.
    const pile = payoutState([tr("2026-09-02", 2_600)], financé, plain({ payoutBuffer: 2_600 }));
    expect(pile.eligible).toBe(false);
  });

  it("compare le minimum de retrait à ce qui dépasse le matelas, pas au solde", () => {
    // 3 000 de solde passeraient le minimum de 500 ; les 400 qui dépassent le
    // matelas, non.
    const st = payoutState([tr("2026-09-02", 3_000)], financé, plain({ payoutBuffer: 2_600, payoutMin: 500 }));
    expect(st.blocker).toBe("Minimum de retrait non atteint");
    expect(st.available).toBe(0);
  });

  it("ne propose rien à retirer quand le compte est en perte", () => {
    const st = payoutState([tr("2026-09-02", -400)], financé, plain());
    expect(st.available).toBe(0);
    expect(st.blocker).toBe("Rien à retirer pour le moment");
  });
});

describe("magasin des contrats", () => {
  it("laisse le barème de la firme là où l'utilisateur n'a rien posé", () => {
    const obj = resolveObjectives(normalizeContract({ target: 4_000 }), resolveAccountRules("apex", 50_000));
    expect(obj.target).toBe(4_000);
    expect(obj.maxDD).toBe(2_000);
    expect(obj.source).toBe("custom");
  });

  it("range les retraits du plus récent au plus ancien et jette ceux sans date", () => {
    const c = normalizeContract({
      payouts: [
        { id: "a", date: "2026-07-01", amount: 100 },
        { id: "b", date: "2026-09-01", amount: 200 },
        { id: "c", amount: 300 },
      ],
    });
    expect(c.payouts.map(p => p.id)).toEqual(["b", "a"]);
  });

  it("ajoute et retire un retrait sans toucher aux autres comptes", () => {
    const s1 = withPayout({}, "acc1", { date: "2026-09-01", amount: 500 });
    const s2 = withContract(s1, "acc2", { target: 1_000 });
    const id = s1.acc1.payouts[0].id;
    const s3 = withoutPayout(s2, "acc1", id);
    expect(s3.acc1.payouts).toEqual([]);
    expect(s3.acc2.target).toBe(1_000);
  });

  it("rend un contrat vide pour un compte inconnu plutôt que rien du tout", () => {
    expect(contractOf({}, "jamais-vu").payouts).toEqual([]);
    expect(normalizeStore(null)).toBeTypeOf("object");
  });
});

describe("vue d'ensemble des payouts", () => {
  it("ne rend un état que pour les comptes financés, et retranche leurs retraits", () => {
    const accounts = [
      { id: "f1", account_type: "funded", eval_account_size: "50k" },
      { id: "e1", account_type: "eval", eval_account_size: "50k" },
    ];
    const trades = [
      { account_id: "f1", date: "2026-09-02", pnl: 2_000 },
      { account_id: "e1", date: "2026-09-02", pnl: 9_000 },
    ];
    const store = withContract(
      withPayout({}, "f1", { date: "2026-09-03", amount: 800 }),
      "f1",
      { consistencyPct: 0 },
    );
    const map = payoutsByAccount(accounts, trades, store, new Map());
    expect(map.get("f1")?.available).toBe(1_200);
    expect(map.has("e1")).toBe(false);
  });
});

describe("drawdown intraday", () => {
  const rules = { ...resolveAccountRules(null, 50_000), intraday: true };
  const obj = resolveObjectives(normalizeContract({ consistencyPct: 0 }), rules);

  it("monte le plancher avec le plus haut en séance, pas à la clôture", () => {
    // +1 500 puis −1 500 dans la même séance : l'EOD n'a rien vu monter, l'intraday si.
    const trades = [tr("2026-09-01", 1_500, "10:00"), tr("2026-09-01", -1_500, "11:00")];
    const eod = evalProgress(trades, resolveObjectives(normalizeContract({ consistencyPct: 0 }), resolveAccountRules(null, 50_000)), { today: "2026-09-01" });
    const intra = evalProgress(trades, obj, { today: "2026-09-01" });
    expect(obj.intraday).toBe(true);
    expect(eod.floor).toBe(-2_000);
    expect(intra.floor).toBe(-500);
    expect(intra.ddLeft).toBe(500);
  });

  it("fait tomber le compte sur un pic rendu en séance", () => {
    const p = evalProgress([tr("2026-09-01", 2_000, "10:00"), tr("2026-09-01", -2_000, "11:00")], obj, { today: "2026-09-05" });
    expect(p.breached).toBe(true);
    expect(p.failReason).toBe("drawdown");
  });

  it("repasse en statique quand le compte le demande", () => {
    const statique = resolveObjectives(normalizeContract({ trailing: false }), rules);
    expect(statique.intraday).toBe(false);
  });
});
