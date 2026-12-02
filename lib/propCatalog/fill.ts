/**
 * Complétions du catalogue — ce que les grilles laissaient vide.
 *
 * Le catalogue tenait « absent = non publié » : la fiche n'affichait rien
 * plutôt qu'un chiffre deviné. À l'usage, un compte sans drawdown, sans
 * minimum de jours ou sans règle de consistance se suivait sur le repli
 * générique (2 000 EOD, 50 % de consistance) — un chiffre faux quand même,
 * mais muet sur son origine. On complète donc, en deux étages :
 *
 * 1. `FILL` ci-dessous : les valeurs que les NOTES de la grille donnent déjà
 *    en toutes lettres (« type de MLL non précisé » chez Topstep, qui est EOD
 *    sur tous ses autres comptes ; « ni drawdown en évaluation » chez
 *    Upcomers…). Rangé à part plutôt que réécrit dans chaque grille : la
 *    lecture de la firme reste intacte, et ce qui relève de la déduction se
 *    relit ici d'un coup d'œil.
 * 2. `completePhase` : les défauts qui valent pour toutes les firmes (pas de
 *    minimum de jours, pas de consistance, financé qui reprend les limites de
 *    l'évaluation). Appliqué par `programPhase`, après la fusion.
 *
 * Clé : `marque:programme` tel qu'écrit dans la grille, AVANT le dédoublement
 * des options — les variantes héritent de la complétion de leur programme.
 */

import type { DrawdownKind, PhaseRules, PropProgram, ProgramSize } from "./types";

type PhaseFill = Partial<PhaseRules>;

export const FILL: Record<string, { eval?: PhaseFill; funded?: PhaseFill }> = {
  /* « Trailing calé sur le plus haut atteint » : le plus haut d'équité, en
     séance — la mesure intraday, pas la clôture. */
  "alphacapital:alpha-one-6": { eval: { ddKind: "intraday", consistencyPct: null }, funded: { ddKind: "intraday" } },
  "alphacapital:alpha-one-10": { eval: { ddKind: "intraday", consistencyPct: null }, funded: { ddKind: "intraday" } },
  "alphacapital:alpha-one-12": { eval: { ddKind: "intraday", consistencyPct: null }, funded: { ddKind: "intraday" } },
  /* La règle du meilleur jour (40 %) n'existe qu'en cadence On-Demand ; la
     cadence bi-mensuelle, celle par défaut, n'en a pas. */
  "alphacapital:alpha-pro-6": { eval: { consistencyPct: null }, funded: { consistencyPct: null, payoutDays: 5 } },
  "alphacapital:alpha-pro-8": { eval: { consistencyPct: null }, funded: { consistencyPct: null, payoutDays: 5 } },
  "alphacapital:alpha-pro-10": { eval: { consistencyPct: null }, funded: { consistencyPct: null, payoutDays: 5 } },
  "alphacapital:swing": { eval: { consistencyPct: null } },
  /* FTMO 2-Step n'a jamais eu de règle de consistance ; sur le compte FTMO,
     la première récompense tombe au 14e jour. */
  "ftmo:2-step": { eval: { consistencyPct: null }, funded: { consistencyPct: null } },
  /* Topstep Labs : le Combine classique impose 2 jours, et le MLL de Topstep
     est EOD partout où la page le précise. */
  "topstep:static": { eval: { minDays: 2 }, funded: { consistencyPct: null } },
  "topstep:freedom": { eval: { ddKind: "eod", minDays: 2 }, funded: { ddKind: "eod", consistencyPct: null } },
  "topstep:daily-payouts-eod": { eval: { minDays: 2 } },
  "topstep:daily-payouts-static": { eval: { minDays: 2 } },
  /* « Ni perte journalière ni drawdown maximal en évaluation » : 0 et non
     absent, sinon le suivi retombait sur 2 000. */
  "upcomers:thunderbolt-legacy": { eval: { maxDD: 0 } },
  "upcomers:horizon-legacy": { eval: { maxDD: 0 } },
  /* Les cinq Ers ne mesurent aucune consistance, en aucune phase. */
  "the5ers:bootcamp": { funded: { consistencyPct: null } },
  "the5ers:high-stakes-classic": { funded: { consistencyPct: null } },
  "the5ers:high-stakes-new": { funded: { consistencyPct: null } },
  "the5ers:hyper-growth": { funded: { consistencyPct: null } },
  "the5ers:pro-growth": { funded: { consistencyPct: null } },
};

/** Le programme brut, ses phases communes complétées par `FILL`. */
export function applyFill(brand: string, p: PropProgram): PropProgram {
  const f = FILL[`${brand}:${p.id}`];
  if (!f) return p;
  const common = { ...p.common };
  for (const ph of ["eval", "funded"] as const) {
    if (!f[ph]) continue;
    /* La complétion ne prend que les champs que la grille n'a pas : une
       valeur lue chez la firme l'emporte toujours sur une déduction. */
    const own = common[ph] || {};
    const add: PhaseFill = {};
    for (const [k, v] of Object.entries(f[ph] as PhaseFill)) {
      if ((own as Record<string, unknown>)[k] === undefined) (add as Record<string, unknown>)[k] = v;
    }
    common[ph] = { ...own, ...add };
  }
  return { ...p, common };
}

/**
 * Une taille de l'évaluation qui ne publie ni cible ni drawdown les reprend
 * d'une voisine du même programme, à l'échelle du capital — l'approximation
 * de `scaleFromNearest` (lib/propFirmRules), au niveau du programme.
 */
function scaledFromSibling(program: PropProgram, size: ProgramSize | null, key: "target" | "maxDD", phase: "eval" | "funded"): number | undefined {
  if (!size) return undefined;
  const others = program.sizes
    .filter((s) => s !== size && s[phase]?.[key] != null && s.capital > 0)
    .sort((a, b) => Math.abs(a.capital - size.capital) - Math.abs(b.capital - size.capital));
  const ref = others[0];
  if (!ref) return undefined;
  return Math.round((ref[phase]![key] as number) * (size.capital / ref.capital));
}

/**
 * Les défauts communs à toutes les firmes, posés là où la phase fusionnée
 * reste muette :
 *
 * - minimum de jours : 0 — les grilles l'écrivent quand il existe, et leurs
 *   notes disent « aucun minimum » partout ailleurs ;
 * - consistance et perte journalière : `null`, « la firme n'en impose pas » ;
 * - type de drawdown : EOD, le cas de presque toutes les firmes futures ;
 * - financé : drawdown et perte journalière repris de l'évaluation — c'est la
 *   règle des firmes qui le précisent (« repris de l'évaluation »).
 */
export function completePhase(
  merged: PhaseRules,
  phase: "eval" | "funded",
  ctx: { program: PropProgram; size: ProgramSize | null; evalRules: PhaseRules | null },
): PhaseRules {
  const out: PhaseRules = { ...merged };
  const ev = ctx.evalRules;
  if (out.maxDD === undefined) {
    out.maxDD = (phase === "funded" ? ev?.maxDD : undefined) ?? scaledFromSibling(ctx.program, ctx.size, "maxDD", phase);
    if (out.maxDD === undefined) delete out.maxDD;
  }
  if (phase === "eval" && out.target === undefined) {
    const t = scaledFromSibling(ctx.program, ctx.size, "target", "eval");
    if (t !== undefined) out.target = t;
  }
  if (out.dailyLoss === undefined) {
    if (phase === "funded" && ev && ev.dailyLoss !== undefined) {
      out.dailyLoss = ev.dailyLoss;
      if (out.dailyLossKind === undefined && ev.dailyLossKind) out.dailyLossKind = ev.dailyLossKind;
    } else {
      out.dailyLoss = null;
    }
  }
  if (out.ddKind === undefined) out.ddKind = (phase === "funded" ? ev?.ddKind : undefined) ?? ("eod" as DrawdownKind);
  if (out.minDays === undefined) out.minDays = 0;
  if (out.consistencyPct === undefined) out.consistencyPct = null;
  return out;
}
