import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * Alpha Capital Group (CFD / forex, alphacapitalgroup.uk) — grille relue le
 * 2026-11-30. À ne pas confondre avec Alpha Futures (`alphafutures`), firme
 * futures distincte.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Deux sources, toutes deux officielles :
 * - les FAQ des pages produit (/product/alpha-one, /product/alpha-pro,
 *   /product/2-step) pour les pourcentages, jours minimum, news, week-end et
 *   règles de retrait ;
 * - le catalogue de la caisse embarqué dans la page d'accueil
 *   (`__CHECKOUT_BOOT__`) pour les PRIX et les montants par taille, qu'aucune
 *   page lisible ne publie. Ses montants recoupent les pourcentages des FAQ.
 * Le help center (help.alphacapitalgroup.uk) n'a pas pu être lu : ce qu'il
 * serait seul à dire (mode de calcul exact du trailing, inactivité…) manque.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - Règles publiées en POURCENTAGES du capital, converties ici en dollars.
 * - `price` = prix de base de la caisse, celui de la cadence de retrait
 *   bi-mensuelle, moins le code officiel du mois (`CODE_OFF`) ; le prix
 *   « On-Demand » (souvent plus bas) passe en note.
 *   La page dit elle-même que la cadence « fixe le prix de base du plan ».
 * - Le 2-Step a DEUX phases d'évaluation ; le schéma n'en a qu'une : la
 *   phase 1 dans `eval`, la phase 2 en note (même choix que FTMO).
 * - Le catalogue de caisse marque certaines déclinaisons (Alpha One 6 % et
 *   12 %, Alpha Pro 10 %) comme non « publiées » alors que les pages produit
 *   les proposent au choix à l'achat : on suit les pages produit.
 * - Écartés : Alpha Direct (financement direct présent dans la caisse mais
 *   absent des pages produit, non publié) et le Free Trial (non achetable).
 */

function pct(capital: number, p: number): number {
  return Math.round((capital * p) / 100);
}

function usd(n: number): string {
  return `${n.toLocaleString("fr-FR")} $`;
}

/* La firme publie chaque mois un code officiel sur toute la gamme, toujours
   entre −20 et −30 % (ALPHA30 en septembre, ALPHA20 en décembre 2026) : on
   retient le bas de la fourchette, que l'on trouve en permanence. */
const CODE_OFF = 20;
const withCode = (n: number): number => Math.round(n * (100 - CODE_OFF)) / 100;

// Le « 2 % de profit minimum » de la cadence On-Demand est un seuil de
// PROFIT, pas un montant de retrait : il reste en note plutôt que dans
// `payoutMin`, qui fausserait la carte.
const ON_DEMAND_NOTE =
  "Cadence On-Demand : retrait demandable une fois éligible, avec règle du meilleur jour à 40 % et 2 % de profit minimum ; l'approbation n'est pas garantie.";

const NEWS_FUNDED_NOTE =
  "Compte qualifié : ni ouverture ni clôture sur les instruments concernés 5 minutes avant et après les annonces listées.";

/* ── Alpha One ──────────────────────────────────────────────────────────── */

interface OneSpec {
  target: number;
  maxDD: number;
  evalDaily: number;
  fundedDaily: number;
}

function alphaOne(
  capital: number,
  spec: OneSpec,
  price: number,
  onDemand: number,
  pfs90: number,
): ProgramSize {
  return {
    size: `${capital / 1000}k`,
    capital,
    price: withCode(price),
    monthly: false,
    eval: {
      target: pct(capital, spec.target),
      maxDD: pct(capital, spec.maxDD),
      dailyLoss: pct(capital, spec.evalDaily),
      notes: [`Prix avec le code du mois : ${withCode(price)} $ en cadence bi-mensuelle, ${withCode(onDemand)} $ en On-Demand, ${withCode(pfs90)} $ avec l'option 90 %.`],
    },
    funded: {
      maxDD: pct(capital, spec.maxDD),
      dailyLoss: pct(capital, spec.fundedDaily),
    },
  };
}

const ONE_EVAL: PhaseRules = {
  minDays: 1,
  notes: [
    // Le sens de « high-water mark » (solde ou équité, clôture ou séance)
    // n'est écrit nulle part de lisible : `ddKind` reste absent plutôt que
    // de choisir entre eod et intraday au hasard.
    "Drawdown trailing calé sur le plus haut atteint (high-water mark) ; la base exacte du calcul n'est pas publiée.",
    "La perte journalière se mesure depuis le plus haut entre le solde et l'équité de fin de journée.",
    "Une seule phase : atteindre la cible une fois, au moins 1 jour de trading, sans limite de temps.",
    "Trading des news libre et détention le week-end autorisée.",
  ],
};

const ONE_FUNDED: PhaseRules = {
  consistencyPct: 40,
  profitSplit: "80/20, ou 90/10 avec l'option payante à l'achat",
  payoutFrequency: "On-Demand, une fois éligible",
  notes: [
    "Drawdown trailing au même pourcentage qu'en évaluation.",
    ON_DEMAND_NOTE,
    NEWS_FUNDED_NOTE,
    "Détention le week-end autorisée sur le compte qualifié.",
  ],
};

/* ── 2-Step : Alpha Pro et Swing ────────────────────────────────────────── */

interface TwoStepSpec {
  target1: number;
  target2: number;
  maxDD: number;
  daily: number;
}

function twoStep(
  capital: number,
  spec: TwoStepSpec,
  price: number,
  onDemand?: number,
  pfs90?: number,
): ProgramSize {
  const priceNote =
    onDemand !== undefined
      ? `Prix avec le code du mois : ${withCode(price)} $ en cadence bi-mensuelle, ${withCode(onDemand)} $ en On-Demand, ${withCode(pfs90 ?? 0)} $ en On-Demand avec l'option 90 %.`
      : `Prix avec le code du mois : ${withCode(price)} $ (On-Demand uniquement).`;
  return {
    size: `${capital / 1000}k`,
    capital,
    price: withCode(price),
    monthly: false,
    eval: {
      target: pct(capital, spec.target1),
      maxDD: pct(capital, spec.maxDD),
      dailyLoss: pct(capital, spec.daily),
      notes: [
        `Phase 2 : cible de ${usd(pct(capital, spec.target2))} (${spec.target2} %), mêmes limites, 3 jours minimum.`,
        priceNote,
      ],
    },
    funded: {
      maxDD: pct(capital, spec.maxDD),
      dailyLoss: pct(capital, spec.daily),
    },
  };
}

const TWO_STEP_EVAL_NOTES = [
  "Drawdown fixe, mesuré depuis le capital de départ : il ne suit jamais le solde.",
  "Pas de limite de temps ; trading des news libre en évaluation.",
];

const PRO_6: TwoStepSpec = { target1: 6, target2: 6, maxDD: 6, daily: 3 };
const PRO_8: TwoStepSpec = { target1: 8, target2: 5, maxDD: 8, daily: 4 };
const PRO_10: TwoStepSpec = { target1: 10, target2: 5, maxDD: 10, daily: 5 };
const SWING: TwoStepSpec = { target1: 10, target2: 5, maxDD: 10, daily: 5 };

const PRO_COMMON: { eval: PhaseRules; funded: PhaseRules } = {
  eval: {
    ddKind: "static",
    minDays: 3,
    notes: [...TWO_STEP_EVAL_NOTES, "Détention le week-end autorisée pendant les deux phases."],
  },
  funded: {
    ddKind: "static",
    profitSplit: "80/20, ou 90/10 avec l'option payante (cadence On-Demand seulement)",
    payoutFrequency: "Bi-mensuelle ou On-Demand, choisie à l'achat et non cumulable",
    notes: [
      // La consistance ne vaut que pour l'une des deux cadences : la poser
      // dans `consistencyPct` l'imposerait à tort aux comptes bi-mensuels.
      "Cadence bi-mensuelle : 100 $ minimum, premier retrait après 5 jours de trading.",
      ON_DEMAND_NOTE,
      NEWS_FUNDED_NOTE,
      "Pas de position tenue le week-end sur le compte qualifié.",
      "Levier jusqu'à 1:100 sur le forex.",
    ],
  },
};

const PRO_DAILY_BALANCE =
  "La perte journalière se mesure sur le solde.";

export const ALPHACAPITAL: FirmCatalog = {
  brand: "alphacapital",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://alphacapitalgroup.uk/product/2-step",
  // Trois onglets : Alpha One et Alpha Pro se déclinent chacun par cible à
  // l'achat (mêmes règles à l'échelle près), Swing garde le sien parce que
  // ses règles de week-end, de news et de retrait changent tout.
  families: {
    one: {
      name: "Alpha One",
      short: "Une seule phase",
      tagline: "Une seule phase, drawdown trailing ; cible de 6, 10 ou 12 % choisie à l'achat.",
    },
    pro: {
      name: "Alpha Pro",
      short: "Deux phases, drawdown fixe",
      tagline: "Deux phases, drawdown fixe ; cible de 6, 8 ou 10 % choisie à l'achat, levier 1:100.",
    },
  },
  general: [
    "Fonds simulés uniquement ; les rémunérations sont des frais de performance sur profits éligibles, jamais garantis.",
    "Spread brut, sans commission ; instruments forex, indices et matières premières.",
    "Plateformes à l'achat : MetaTrader 5, cTrader, TradeLocker et DXtrade.",
    "Option Swap Free à l'achat : supprime les frais de swap overnight, environ +10 % sur le prix.",
    "D'après la caisse : EA autorisés sur Alpha Pro et Swing, pas sur Alpha One ; hedging, empilement de positions et martingale interdits.",
    "Croissance du capital plafonnée à 2 000 000 $ (plan de scaling).",
  ],
  programs: [
    {
      id: "alpha-one-6",
      family: "one",
      variant: { track: "6 %" },
      name: "Alpha One 6 %",
      short: "Cible la plus basse",
      tagline: "Cible de 6 %, trailing de 4 %, limite journalière de 3 % en évaluation puis 4 %.",
      common: {
        eval: ONE_EVAL,
        funded: ONE_FUNDED,
      },
      sizes: [
        alphaOne(5000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 37, 37, 41),
        alphaOne(10000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 67, 67, 74),
        alphaOne(25000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 157, 157, 173),
        alphaOne(50000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 237, 237, 261),
        alphaOne(100000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 397, 397, 437),
        alphaOne(200000, { target: 6, maxDD: 4, evalDaily: 3, fundedDaily: 4 }, 647, 647, 712),
      ],
    },
    {
      id: "alpha-one-10",
      family: "one",
      variant: { track: "10 %" },
      name: "Alpha One 10 %",
      short: "Formule de référence",
      tagline: "La formule de référence : cible de 10 %, trailing de 6 %, limite journalière de 4 %.",
      common: {
        eval: ONE_EVAL,
        funded: ONE_FUNDED,
      },
      sizes: [
        alphaOne(5000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 50, 47, 52),
        alphaOne(10000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 97, 87, 96),
        alphaOne(25000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 197, 187, 206),
        alphaOne(50000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 297, 277, 305),
        alphaOne(100000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 497, 477, 525),
        alphaOne(200000, { target: 10, maxDD: 6, evalDaily: 4, fundedDaily: 4 }, 997, 947, 1042),
      ],
    },
    {
      id: "alpha-one-12",
      family: "one",
      variant: { track: "12 %" },
      name: "Alpha One 12 %",
      short: "Drawdown le plus large",
      tagline: "Cible de 12 % contre le drawdown le plus large : trailing de 8 %, limite journalière de 5 %, jusqu'à 100k.",
      common: {
        eval: ONE_EVAL,
        funded: ONE_FUNDED,
      },
      sizes: [
        alphaOne(5000, { target: 12, maxDD: 8, evalDaily: 5, fundedDaily: 5 }, 57, 57, 63),
        alphaOne(10000, { target: 12, maxDD: 8, evalDaily: 5, fundedDaily: 5 }, 107, 107, 118),
        alphaOne(25000, { target: 12, maxDD: 8, evalDaily: 5, fundedDaily: 5 }, 217, 217, 239),
        alphaOne(50000, { target: 12, maxDD: 8, evalDaily: 5, fundedDaily: 5 }, 347, 347, 382),
        alphaOne(100000, { target: 12, maxDD: 8, evalDaily: 5, fundedDaily: 5 }, 587, 587, 646),
      ],
    },
    {
      id: "alpha-pro-6",
      family: "pro",
      variant: { track: "6 %" },
      name: "Alpha Pro 6 %",
      short: "Cibles de 6 %",
      tagline: "Deux phases à 6 %, drawdown fixe de 6 %, limite journalière de 3 % sur solde ou équité.",
      common: {
        eval: {
          ...PRO_COMMON.eval,
          notes: [
            ...PRO_COMMON.eval.notes!,
            "La perte journalière se mesure depuis le plus haut entre le solde et l'équité de fin de journée.",
          ],
        },
        funded: PRO_COMMON.funded,
      },
      sizes: [
        twoStep(5000, PRO_6, 40, 27, 30),
        twoStep(10000, PRO_6, 67, 47, 52),
        twoStep(25000, PRO_6, 137, 117, 129),
        twoStep(50000, PRO_6, 237, 217, 239),
        twoStep(100000, PRO_6, 427, 397, 437),
        twoStep(200000, PRO_6, 847, 797, 877),
      ],
    },
    {
      id: "alpha-pro-8",
      family: "pro",
      variant: { track: "8 %" },
      name: "Alpha Pro 8 %",
      short: "Cible de 8 %",
      tagline: "Phase 1 à 8 %, phase 2 à 5 %, drawdown fixe de 8 %, limite journalière de 4 %.",
      common: {
        eval: { ...PRO_COMMON.eval, notes: [...PRO_COMMON.eval.notes!, PRO_DAILY_BALANCE] },
        funded: PRO_COMMON.funded,
      },
      sizes: [
        twoStep(5000, PRO_8, 77, 37, 41),
        twoStep(10000, PRO_8, 147, 57, 63),
        twoStep(25000, PRO_8, 247, 177, 195),
        twoStep(50000, PRO_8, 357, 297, 327),
        twoStep(100000, PRO_8, 577, 527, 580),
        twoStep(200000, PRO_8, 1097, 997, 1097),
      ],
    },
    {
      id: "alpha-pro-10",
      family: "pro",
      variant: { track: "10 %" },
      name: "Alpha Pro 10 %",
      short: "Cible de 10 %",
      tagline: "Phase 1 à 10 %, phase 2 à 5 %, drawdown fixe de 10 %, limite journalière de 5 %.",
      common: {
        eval: { ...PRO_COMMON.eval, notes: [...PRO_COMMON.eval.notes!, PRO_DAILY_BALANCE] },
        funded: PRO_COMMON.funded,
      },
      sizes: [
        twoStep(5000, PRO_10, 50, 33, 36),
        twoStep(10000, PRO_10, 97, 77, 85),
        twoStep(25000, PRO_10, 197, 177, 195),
        twoStep(50000, PRO_10, 297, 267, 294),
        twoStep(100000, PRO_10, 497, 447, 492),
        twoStep(200000, PRO_10, 997, 897, 987),
      ],
    },
    {
      id: "swing",
      name: "Alpha Swing",
      short: "Week-end autorisé",
      tagline: "Deux phases (10 % puis 5 %), week-end autorisé jusqu'au compte qualifié, retraits On-Demand seulement.",
      common: {
        eval: {
          ddKind: "static",
          minDays: 3,
          notes: [...TWO_STEP_EVAL_NOTES, PRO_DAILY_BALANCE, "Levier 1:30."],
        },
        funded: {
          ddKind: "static",
          consistencyPct: 40,
          profitSplit: "80/20 (pas d'option 90 %)",
          payoutFrequency: "On-Demand uniquement",
          notes: [
            ON_DEMAND_NOTE,
            "Détention le week-end autorisée, y compris sur le compte qualifié.",
            "Un trade ouvert entre 2 minutes avant et 2 minutes après une annonce doit rester ouvert plus de 2 minutes pour compter.",
          ],
        },
      },
      sizes: [
        twoStep(5000, SWING, 70),
        twoStep(10000, SWING, 147),
        twoStep(25000, SWING, 247),
        twoStep(50000, SWING, 357),
        twoStep(100000, SWING, 577),
        twoStep(200000, SWING, 1097),
      ],
    },
  ],
};
