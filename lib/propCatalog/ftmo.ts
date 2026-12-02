import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * FTMO — grille relue le 2026-11-29 sur ftmo.com (Trading Objectives,
 * Futures Trading Objectives & Rules, FAQ officielle, données de tarifs de la
 * page d'accueil).
 *
 * Deux familles coexistent : les produits CFD historiques (Challenge 2-Step,
 * Challenge 1-Step, compte Instant) et FTMO Futures (comptes Growth et Pro).
 *
 * ── Les tailles CFD ──────────────────────────────────────────────────────
 * Les règles CFD sont publiées en POURCENTAGES du capital ; les montants
 * ci-dessous en sont la conversion sur les tailles du compte en USD
 * (10k → 200k, 5k → 100k pour l'Instant). Les frais, eux, sont facturés en
 * EUROS quelle que soit la devise du compte : `price` est donc en euros sur
 * ces programmes (`currency: "EUR"`), au prix public — FTMO n'a pas de code
 * promo permanent, seulement des remises de quelques jours.
 *
 * ── Ce que le schéma ne sait pas dire ────────────────────────────────────
 * Le 2-Step a DEUX phases d'évaluation (Challenge à 10 %, Verification à
 * 5 %) ; le schéma n'en a qu'une. On garde la première dans `eval` et la
 * Verification en note.
 */

/** Règles CFD en pourcentage, converties sur un capital donné. */
function pct(capital: number, p: number): number {
  return Math.round((capital * p) / 100);
}

function twoStep(capital: number, eur: number): ProgramSize {
  const eval_: PhaseRules = {
    target: pct(capital, 10),
    maxDD: pct(capital, 10),
    dailyLoss: pct(capital, 5),
    notes: [
      `Phase 2 (Verification) : cible de ${pct(capital, 5).toLocaleString("fr-FR")} $ (5 %), mêmes limites, 4 jours minimum.`,
      `Frais : ${eur} € en paiement unique, remboursés avec la première récompense.`,
    ],
  };
  return {
    size: `${capital / 1000}k`,
    capital,
    price: eur,
    monthly: false,
    eval: eval_,
    funded: { maxDD: pct(capital, 10), dailyLoss: pct(capital, 5) },
  };
}

function oneStep(capital: number, eur: number): ProgramSize {
  return {
    size: `${capital / 1000}k`,
    capital,
    price: eur,
    monthly: false,
    eval: {
      target: pct(capital, 10),
      maxDD: pct(capital, 10),
      dailyLoss: pct(capital, 3),
      notes: [`Frais : ${eur} € en paiement unique.`],
    },
    funded: { maxDD: pct(capital, 10), dailyLoss: pct(capital, 3) },
  };
}

function instant(capital: number, eur: number): ProgramSize {
  return {
    size: `${capital / 1000}k`,
    capital,
    price: eur,
    monthly: false,
    funded: {
      maxDD: pct(capital, 10),
      dailyLoss: pct(capital, 3),
      notes: [`Prix : ${eur} € en paiement unique.`],
    },
  };
}

/** Commun CFD : la limite journalière est recalculée chaque jour à minuit (Prague). */
const CFD_DAILY_NOTE =
  "La perte journalière maximale est un montant fixe (pourcentage du capital initial) retranché du solde de la veille, recalculé à 00 h 00 heure de Prague ; elle se mesure sur l'équité, latent compris.";

const CFD_FUNDED_NOTES = [
  "Compte Standard : pas d'ordre dans les 2 minutes avant et après certaines annonces, et pas de position tenue à travers une pause de marché de plus de 2 heures (nuit, week-end) ; le compte Swing en est exempté.",
  "Première récompense demandable à partir du 14e jour suivant le premier trade du compte.",
];

export const FTMO: FirmCatalog = {
  brand: "ftmo",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://ftmo.com/en/trading-objectives/",
  // Deux onglets à formule plutôt que quatre : 2-Step et 1-Step sont le même
  // Challenge CFD, Growth et Pro le même compte futures à deux réglages.
  families: {
    challenge: {
      name: "Challenge CFD",
      short: "2-Step ou 1-Step",
      tagline: "Le Challenge CFD en deux phases (drawdown fixe de 10 %) ou en une seule (drawdown trailing EOD, règle du meilleur jour).",
    },
    futures: {
      name: "Futures",
      short: "Growth ou Pro",
      tagline: "Futures : Growth, entrée moins chère et retraits à 50 % ; Pro, drawdown plus large, limite journalière dure et retraits à 100 %.",
    },
  },
  general: [
    "CFD : capital total plafonné à 400 000 $ par trader ou par stratégie, tous comptes et produits confondus (avant scaling) ; le nombre de comptes, lui, n'est pas limité.",
    "CFD : un seul compte Instant actif à la fois.",
    "CFD : trading discrétionnaire, algorithmique et EA autorisés ; un EA tiers partagé par d'autres traders peut faire dépasser le plafond d'allocation et coûter le compte FTMO.",
    "CFD : les serveurs limitent à 200 ordres simultanés et 2 000 positions par jour ; FTMO peut demander d'ajuster un EA qui les surcharge.",
    "CFD : restrictions d'annonces et d'overnight/week-end seulement sur le compte Standard une fois financé ; ni en évaluation, ni sur le compte Swing (indisponible en 1-Step).",
    "CFD : la plateforme ou le type de compte ne peut changer qu'avant le premier trade, puis après chaque récompense sur un compte FTMO.",
    "Futures : évaluations illimitées, au plus 3 comptes Sim-Funded simultanés (toutes tailles et formules confondues), soit 450 000 $ de capital simulé.",
    "Futures : la journée de trading court de 18 h 00 à 16 h 10 (heure de New York) le lendemain ; l'éligibilité est jugée à sa clôture.",
    "Futures : 10 micros comptent pour un mini ; la limite de contrats vaut pour toutes les positions cumulées.",
    "Futures : un compte Live Funded clôt les évaluations et Sim-Funded en cours ; au plus 3 comptes Live Funded.",
    "Toutes les pratiques listées dans « Forbidden Trading Practices » peuvent entraîner la résiliation du compte.",
  ],
  programs: [
    {
      id: "2-step",
      currency: "EUR",
      family: "challenge",
      variant: { track: "2-Step" },
      name: "FTMO Challenge 2-Step (CFD)",
      short: "Deux phases",
      tagline: "Le Challenge historique : deux phases, drawdown fixe de 10 %, limite journalière de 5 %.",
      common: {
        eval: {
          ddKind: "static",
          dailyLossKind: "hard",
          minDays: 4,
          notes: [
            "Le drawdown est fixe : 90 % du capital initial, il ne suit jamais le solde.",
            CFD_DAILY_NOTE,
            "Pas de limite de temps.",
          ],
        },
        funded: {
          ddKind: "static",
          dailyLossKind: "hard",
          payoutMin: 20,
          profitSplit: "80/20, porté à 90/10 si les conditions du plan de scaling ou du Premium Programme sont remplies",
          notes: [CFD_DAILY_NOTE, ...CFD_FUNDED_NOTES, "Pas de jours minimum ni de cible sur le compte FTMO."],
        },
      },
      sizes: [
        twoStep(10000, 89),
        twoStep(25000, 250),
        twoStep(50000, 345),
        twoStep(100000, 540),
        twoStep(200000, 1080),
      ],
    },
    {
      id: "1-step",
      currency: "EUR",
      family: "challenge",
      variant: { track: "1-Step" },
      name: "FTMO Challenge 1-Step (CFD)",
      short: "Une seule phase",
      tagline: "Une seule phase, drawdown trailing de fin de journée, limite journalière de 3 % et règle du meilleur jour.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "hard",
          consistencyPct: 50,
          notes: [
            "Pas de nombre minimum de jours de trading.",
            "Le plancher vaut 90 % du plus haut solde de fin de journée (ou du capital initial s'il est supérieur) et ne descend jamais ; aucun blocage publié.",
            CFD_DAILY_NOTE,
            "Meilleur jour ≤ 50 % du profit total pour les comptes commandés depuis le 12 octobre 2026 ; avant, ≤ 50 % du profit des seuls jours positifs.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "hard",
          consistencyPct: 50,
          payoutMin: 20,
          profitSplit: "90/10 dès le départ",
          notes: [
            CFD_DAILY_NOTE,
            ...CFD_FUNDED_NOTES,
            "La règle du meilleur jour s'applique aussi au compte FTMO 1-Step.",
            "Après une récompense et l'ouverture d'un nouveau compte FTMO, le plancher repart à 90 % du capital initial.",
          ],
        },
      },
      sizes: [
        oneStep(10000, 79),
        oneStep(25000, 199),
        oneStep(50000, 319),
        oneStep(100000, 499),
        oneStep(200000, 999),
      ],
    },
    {
      id: "instant",
      currency: "EUR",
      name: "Instant CFD",
      short: "Sans évaluation",
      tagline: "Compte financé dès l'achat, sans évaluation ; drawdown trailing en séance et consistance de 30 %.",
      direct: true,
      common: {
        funded: {
          // Le plancher suit le plus haut SOLDE à la clôture de chaque trade
          // gagnant : ce n'est pas la fin de journée, c'est donc « intraday »,
          // même si le latent n'entre pas dans le calcul du plus haut.
          ddKind: "intraday",
          dailyLossKind: "hard",
          consistencyPct: 30,
          payoutMin: 20,
          profitSplit: "90/10",
          notes: [
            "Le plancher (10 % sous le plus haut solde) remonte à chaque trade clôturé sur un nouveau plus haut ; il ne se bloque pas et ne se réinitialise pas après une récompense.",
            "Au-delà de 110 % du capital initial, une récompense peut à elle seule faire franchir le plancher : c'est au trader de l'éviter.",
            CFD_DAILY_NOTE,
            "Meilleur jour ≤ 30 % du profit total, mesuré à nouveau après chaque récompense.",
            ...CFD_FUNDED_NOTES,
          ],
        },
      },
      sizes: [
        instant(5000, 169),
        instant(10000, 339),
        instant(25000, 749),
        instant(50000, 1499),
        instant(100000, 2999),
      ],
    },
    {
      id: "futures-growth",
      family: "futures",
      variant: { track: "Growth" },
      name: "FTMO Futures Growth",
      short: "Entrée moins chère",
      tagline: "Futures, entrée moins chère : pas de limite journalière en évaluation, coupure douce en financé, retraits à 50 %.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: 40,
          notes: [
            "Le drawdown trailing se mesure sur l'équité et se bloque au capital initial.",
            "Consistance non tenue : pas d'échec, il faut continuer à trader jusqu'à la respecter.",
            "Aucun minimum de jours publié pour l'évaluation.",
            "Après une perte : réinitialisation payante ou attente du prochain renouvellement mensuel.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: null,
          payoutDays: 4,
          payoutMin: 20,
          profitSplit: "90/10, appliqué après plafond",
          payoutFrequency: "À chaque cycle de 4 jours qualifiants",
          notes: [
            "Retrait limité à 50 % du profit au-dessus du capital initial, dans la limite du plafond.",
            "Au moins 50 % du montant demandé doit provenir de profits nouveaux du cycle en cours.",
            "La limite journalière aplatit les positions et suspend la séance ; le compte reprend le jour suivant.",
            "Plan de scaling sur le profit de fin de journée : la taille de départ est réduite et atteint le plafond par paliers (0, 1 000, 2 000, 3 000, 4 500 $).",
          ],
        },
      },
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 119,
          monthly: true,
          activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: {
            maxDD: 2000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            qualifyingDayMin: 150,
            payoutMax: 2500,
            maxContracts: { minis: 5, micros: 50 },
            notes: ["Scaling : 2 / 3 / 5 / 5 / 5 minis."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 169,
          monthly: true,
          activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 3000,
            ddLockAt: 100000,
            dailyLoss: 2000,
            qualifyingDayMin: 300,
            payoutMax: 3000,
            maxContracts: { minis: 10, micros: 100 },
            notes: ["Scaling : 4 / 5 / 8 / 10 / 10 minis."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 229,
          monthly: true,
          activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 4500,
            ddLockAt: 150000,
            dailyLoss: 3000,
            qualifyingDayMin: 450,
            payoutMax: 4000,
            maxContracts: { minis: 15, micros: 150 },
            notes: ["Scaling : 6 / 8 / 10 / 12 / 15 minis."],
          },
        },
      ],
    },
    {
      id: "futures-pro",
      family: "futures",
      variant: { track: "Pro" },
      name: "FTMO Futures Pro",
      short: "Retraits à 100 %",
      tagline: "Futures, drawdown plus large mais limite journalière dure ; retraits à 100 % et plafonds plus hauts.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "hard",
          consistencyPct: 50,
          notes: [
            "Le drawdown trailing se mesure sur l'équité et se bloque au capital initial.",
            "Limite journalière calculée sur le solde d'ouverture de la journée ; la franchir fait échouer l'évaluation.",
            "Consistance non tenue : pas d'échec, il faut continuer à trader jusqu'à la respecter.",
            "Aucun minimum de jours publié pour l'évaluation.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "hard",
          consistencyPct: null,
          payoutDays: 5,
          payoutMin: 20,
          profitSplit: "90/10, appliqué après plafond",
          payoutFrequency: "À chaque cycle de 5 jours qualifiants",
          notes: [
            "Retrait jusqu'à 100 % du profit au-dessus du capital initial, dans la limite du plafond.",
            "Au moins 50 % du montant demandé doit provenir de profits nouveaux du cycle en cours.",
            "Franchir la limite journalière met fin au compte immédiatement et définitivement.",
            "Plan de scaling sur le profit de fin de journée : la taille de départ est réduite et atteint le plafond par paliers (0, 1 000, 2 000, 3 000, 4 500 $).",
          ],
        },
      },
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 139,
          monthly: true,
          activationFee: 0,
          eval: { target: 3000, maxDD: 3000, ddLockAt: 50000, dailyLoss: 1000, maxContracts: { minis: 5, micros: 50 } },
          funded: {
            maxDD: 3000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            qualifyingDayMin: 200,
            payoutMax: 5000,
            maxContracts: { minis: 5, micros: 50 },
            notes: ["Scaling : 2 / 3 / 5 / 5 / 5 minis."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 199,
          monthly: true,
          activationFee: 0,
          eval: { target: 6000, maxDD: 4500, ddLockAt: 100000, dailyLoss: 1500, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 4500,
            ddLockAt: 100000,
            dailyLoss: 1500,
            qualifyingDayMin: 300,
            payoutMax: 6000,
            maxContracts: { minis: 10, micros: 100 },
            notes: ["Scaling : 4 / 5 / 8 / 10 / 10 minis."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 269,
          monthly: true,
          activationFee: 0,
          eval: { target: 9000, maxDD: 6000, ddLockAt: 150000, dailyLoss: 2000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 6000,
            ddLockAt: 150000,
            dailyLoss: 2000,
            qualifyingDayMin: 500,
            payoutMax: 8000,
            maxContracts: { minis: 15, micros: 150 },
            notes: ["Scaling : 6 / 8 / 10 / 12 / 15 minis."],
          },
        },
      ],
    },
  ],
};
