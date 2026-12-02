import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * Upcomers — grille relue le 2026-11-30 sur le help center officiel
 * (help.upcomers.com, collections « Futures Programs », « Futures Trading
 * Rules » et « Futures Payouts ») et la page upcomers.com/challenge-plans.
 *
 * ── Pourquoi seulement les futures ───────────────────────────────────────
 * Upcomers vend trois gammes : CFD (une quinzaine de challenges nommés —
 * Thunderbolt, Ash, Phoenix, Odyssey, Nexus, Supernova…), perpétuels sur
 * Hyperliquid, et futures CME sur Upcomers X / Volumetrica. Seule la gamme
 * futures est décrite ici : c'est celle dont les comptes se journalisent comme
 * les autres firmes du catalogue, et mêler quinze produits CFD en pourcentage
 * aux quatre programmes futures aurait noyé ces derniers. Les homonymes CFD
 * (Thunderbolt, Horizon, Vanguard, Apex existent aussi en CFD) ont d'AUTRES
 * règles : ne pas les rattacher à ces grilles.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - Les règles sont publiées en POURCENTAGES du capital ; les montants sont
 *   leur conversion, recoupée avec les exemples chiffrés des articles.
 * - `ddLockAt` = capital : le plancher EOD se fige au solde de départ.
 * - `payoutMax` = plafond du PREMIER retrait ; l'échelle complète est en note.
 * - « Legacy » n'est PAS une offre retirée : c'est le nom commercial de
 *   l'option « perte journalière désactivée » vendue aujourd'hui au checkout
 *   (25k à 150k). Elle change aussi le drawdown, d'où une variante complète
 *   plutôt qu'une simple `options.dailyLoss`.
 * - Prix absents : ils ne s'affichent qu'au checkout (et varient avec le
 *   partage choisi), aucune page officielle lisible ne les publie.
 * - Les comptes Thunderbolt Classic achetés avant le 29 octobre 2026 gardent
 *   une consistance de 20 % et aucun jour minimum en financé.
 */

/** Règle en pourcentage, convertie sur un capital donné. */
function pct(capital: number, p: number): number {
  return Math.round((capital * p) / 100);
}

function label(capital: number): string {
  return `${capital / 1000}k`;
}

function usd(n: number): string {
  return `${n.toLocaleString("fr-FR")} $`;
}

/** Plafond de contrats : identique en évaluation et en financé. */
const CONTRACTS: Record<number, { minis: number; micros: number }> = {
  25000: { minis: 3, micros: 30 },
  50000: { minis: 5, micros: 50 },
  100000: { minis: 10, micros: 100 },
  150000: { minis: 15, micros: 150 },
  200000: { minis: 20, micros: 200 },
  300000: { minis: 30, micros: 300 },
  400000: { minis: 40, micros: 400 },
  500000: { minis: 50, micros: 500 },
};

const ALL_SIZES = [25000, 50000, 100000, 150000, 200000, 300000, 400000, 500000];
/** L'option sans perte journalière n'est vendue que jusqu'au 150k. */
const LEGACY_SIZES = [25000, 50000, 100000, 150000];

/** Thunderbolt et Horizon partagent la même échelle : retraits 1 à 3, puis 4+. */
const ONE_STEP_CAPS: Record<number, [number, number]> = {
  25000: [500, 1000],
  50000: [800, 1750],
  100000: [1250, 2500],
  150000: [1750, 3000],
  200000: [1750, 3000],
  300000: [1750, 3000],
  400000: [1750, 3000],
  500000: [1750, 3000],
};

/** Vanguard et Apex : retraits 1, 2, 3, 4, puis 5+. */
const INSTANT_CAPS: Record<number, number[]> = {
  25000: [500, 750, 750, 750, 1000],
  50000: [750, 1000, 1000, 1500, 1500],
  100000: [1200, 2000, 2000, 2000, 3000],
  150000: [1500, 2500, 2500, 2500, 3500],
  200000: [3000, 3000, 3000, 3500, 3500],
  300000: [3000, 3000, 3000, 3500, 3500],
  400000: [3000, 3000, 3000, 3500, 3500],
  500000: [3000, 3000, 3000, 3500, 3500],
};

const SPLIT = "80, 90 ou 100 % au choix à l'achat (90 % par défaut)";

/** La perte max par trade ne touche que le financé ; elle tue un compte même gagnant. */
function tradeLossNote(capital: number): string {
  return `Perte maximale par trade de ${usd(pct(capital, 1.5))} (1,5 % du capital), en perte réalisée : la dépasser peut clôturer le compte même bénéficiaire.`;
}

function oneStepCapsNote(capital: number): string {
  const [first, later] = ONE_STEP_CAPS[capital];
  return `Plafonds de retrait : ${usd(first)} pour les retraits 1 à 3, puis ${usd(later)} à partir du 4e.`;
}

function instantCapsNote(capital: number): string {
  const c = INSTANT_CAPS[capital];
  return `Plafonds de retrait : ${c.slice(0, 4).map(usd).join(", ")}, puis ${usd(c[4])} à partir du 5e.`;
}

/*
 * Commun des deux évaluations en une étape (Classic) : 4 % EOD qui se fige au
 * capital, 3 % par jour en évaluation, 2 % une fois financé.
 */
const ONE_STEP_EVAL: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "hard",
  notes: [
    "Le plancher se recalcule à 17 h (New York) sur le plus haut solde de clôture, mais l'équité latente est comparée en continu : le toucher en séance fait échouer le compte.",
    "La perte journalière part du plus haut entre solde et équité à 17 h ; l'atteindre ferme les positions et fait échouer le compte.",
    "Pas de limite de temps pour réussir.",
  ],
};

const ONE_STEP_FUNDED: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "hard",
  payoutMin: 50,
  profitSplit: SPLIT,
  payoutFrequency: "À la demande, dès les conditions remplies",
  notes: [
    "Un retrait ne fait pas redescendre le plancher : il entame directement la marge restante.",
    "Retrait minimum de 50 $ de profit brut, avant partage ; l'envoi depuis le solde de gains a son propre minimum (45 $) et ses frais.",
  ],
};

/** Taille Classic d'un programme en une étape. */
function oneStepClassic(capital: number, funded: (capital: number) => PhaseRules): ProgramSize {
  return {
    size: label(capital),
    capital,
    monthly: false,
    eval: {
      target: pct(capital, 6),
      maxDD: pct(capital, 4),
      ddLockAt: capital,
      dailyLoss: pct(capital, 3),
      maxContracts: CONTRACTS[capital],
    },
    funded: {
      maxDD: pct(capital, 4),
      ddLockAt: capital,
      dailyLoss: pct(capital, 2),
      maxContracts: CONTRACTS[capital],
      qualifyingDayMin: pct(capital, 0.5),
      payoutMax: ONE_STEP_CAPS[capital][0],
      ...funded(capital),
    },
  };
}

/** Taille Legacy : rien en évaluation hors la cible, 3 % puis 2,5 % EOD en financé. */
function oneStepLegacy(capital: number, funded: (capital: number) => PhaseRules): ProgramSize {
  const ddPct = capital <= 50000 ? 3 : 2.5;
  return {
    size: label(capital),
    capital,
    monthly: false,
    eval: {
      target: pct(capital, 6),
      dailyLoss: null,
      maxContracts: CONTRACTS[capital],
    },
    funded: {
      maxDD: pct(capital, ddPct),
      ddLockAt: capital,
      dailyLoss: null,
      maxContracts: CONTRACTS[capital],
      qualifyingDayMin: pct(capital, 0.5),
      payoutMax: ONE_STEP_CAPS[capital][0],
      ...funded(capital),
    },
  };
}

/*
 * Ce qui distingue Thunderbolt d'Horizon tient au financé : seuil de profit,
 * jours qualifiants et consistance. Les fonctions rendent les notes de taille
 * (plafonds, perte par trade) qui s'ajoutent à celles du commun.
 */
function thunderboltFunded(capital: number): PhaseRules {
  return {
    notes: [
      `Retrait possible dès ${usd(pct(capital, 1))} de profit (1 %) depuis le précédent, sur au moins 3 jours à ${usd(pct(capital, 0.5))} chacun.`,
      oneStepCapsNote(capital),
      tradeLossNote(capital),
    ],
  };
}

function horizonFunded(capital: number): PhaseRules {
  return {
    notes: [
      `Retrait possible dès ${usd(pct(capital, 3))} de profit (3 %) depuis le précédent, sur au moins 5 jours à ${usd(pct(capital, 0.5))} chacun.`,
      oneStepCapsNote(capital),
      tradeLossNote(capital),
    ],
  };
}

const THUNDERBOLT_EVAL: PhaseRules = {
  ...ONE_STEP_EVAL,
  minDays: 1,
  consistencyPct: null,
};

const THUNDERBOLT_FUNDED: PhaseRules = {
  ...ONE_STEP_FUNDED,
  payoutDays: 3,
  consistencyPct: 35,
  notes: [
    ...(ONE_STEP_FUNDED.notes ?? []),
    "La consistance de 35 % ne fait que retenir le retrait tant qu'une journée pèse trop ; elle ne fait pas échouer le compte.",
  ],
};

const HORIZON_EVAL: PhaseRules = {
  ...ONE_STEP_EVAL,
  minDays: 2,
  consistencyPct: null,
  notes: [
    ...(ONE_STEP_EVAL.notes ?? []),
    "Chacun des 2 jours minimum doit finir à au moins 0,5 % de profit.",
  ],
};

const HORIZON_FUNDED: PhaseRules = {
  ...ONE_STEP_FUNDED,
  payoutDays: 5,
  consistencyPct: null,
};

/** Le Legacy en évaluation : seule la cible compte, plus aucun plancher. */
const LEGACY_EVAL_NOTE =
  "Ni perte journalière ni drawdown maximal en évaluation : seule la cible de 6 % compte, mais les contrôles sur positions ouvertes s'appliquent toujours.";

/** Vanguard : le drawdown et la perte journalière baissent avec la taille. */
function vanguardSize(capital: number): ProgramSize {
  const ddPct = capital <= 100000 ? 4 : capital === 150000 ? 3.5 : 3;
  const dailyPct = capital === 25000 ? null : capital <= 100000 ? 2.5 : 2;
  return {
    size: label(capital),
    capital,
    monthly: false,
    funded: {
      maxDD: pct(capital, ddPct),
      ddLockAt: capital,
      dailyLoss: dailyPct === null ? null : pct(capital, dailyPct),
      maxContracts: CONTRACTS[capital],
      payoutMax: INSTANT_CAPS[capital][0],
      notes: [
        `Chaque retrait demande ${usd(pct(capital, 6))} de profit (6 %) depuis le précédent.`,
        instantCapsNote(capital),
        tradeLossNote(capital),
      ],
    },
  };
}

/** Apex : 3 % EOD partout, perte journalière à partir du 50k. */
function apexSize(capital: number): ProgramSize {
  const dailyPct = capital === 25000 ? null : capital <= 100000 ? 2 : 1.8;
  return {
    size: label(capital),
    capital,
    monthly: false,
    funded: {
      maxDD: pct(capital, 3),
      ddLockAt: capital,
      dailyLoss: dailyPct === null ? null : pct(capital, dailyPct),
      maxContracts: CONTRACTS[capital],
      qualifyingDayMin: pct(capital, 0.5),
      payoutMax: INSTANT_CAPS[capital][0],
      notes: [
        `Chaque retrait demande ${usd(pct(capital, 6))} de profit (6 %) et 5 jours à ${usd(pct(capital, 0.5))} depuis le précédent.`,
        instantCapsNote(capital),
        tradeLossNote(capital),
      ],
    },
  };
}

const INSTANT_FUNDED: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "hard",
  payoutMin: 50,
  profitSplit: SPLIT,
  payoutFrequency: "À la demande, dès les conditions remplies",
  notes: [
    "Pas d'évaluation : KYC et contrat de trader signés, le compte part directement financé.",
    "Le plancher se recalcule à 17 h (New York) sur le plus haut solde de clôture et se fige au capital ; l'équité latente est comparée en continu.",
    "Un retrait ne fait pas redescendre le plancher : il entame directement la marge restante.",
  ],
};

export const UPCOMERS: FirmCatalog = {
  brand: "upcomers",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://help.upcomers.com/en/articles/15729211-futures-programs-overview",
  families: {
    thunderbolt: {
      name: "Thunderbolt",
      short: "Validation en 1 jour",
      tagline: "Évaluation en une étape validable en 1 jour, financé à 35 % de consistance et retraits dès 1 % de profit.",
    },
    horizon: {
      name: "Horizon",
      short: "Sans consistance",
      tagline: "Évaluation en une étape sans consistance dans aucune phase, retraits à la demande dès 3 % et 5 jours qualifiants.",
    },
  },
  general: [
    "Toutes les positions sont fermées automatiquement à 16 h 50 (New York), vendredi compris : rien ne passe la pause quotidienne ni le week-end, et cette clôture n'est pas une infraction.",
    "La journée de trading et la perte journalière se réinitialisent à 17 h (New York), pas à minuit.",
    "Le trading des annonces économiques est autorisé, sans fenêtre à plat imposée ; le slippage subi n'est pas remboursé.",
    "Les robots, EA et indicateurs sont admis s'ils respectent les règles ; la haute fréquence, l'arbitrage de latence et le scalping de moins de 30 secondes sont interdits.",
    "Hedging interdit, même dans un seul compte ; martingale, grilles et paris « tout ou rien » aussi.",
    "La copie de trades n'est permise qu'entre ses propres comptes ; copier un tiers, trader en groupe ou suivre des signaux vaut un bannissement définitif.",
    "Plus de 200 trades et 2 000 opérations d'ordres dans une même journée signalent le compte pour hyperactivité.",
    "Un compte sans trade clôturé pendant 14 jours calendaires est fermé, compteur lancé dès l'achat ; un ordre en attente ne compte pas.",
    "Comptes simulés sur prix CME réels (indices, métaux, énergie, crypto) ; aucun passage en compte réel n'est prévu.",
    "Paiement unique, sans abonnement ni frais d'activation ; le partage choisi à l'achat (80, 90 ou 100 %) change le prix.",
    "Plateformes : Upcomers X ou Volumetrica, avec graphiques TradingView ou DeepCharts.",
  ],
  programs: [
    {
      id: "thunderbolt-classic",
      name: "Thunderbolt Classic",
      family: "thunderbolt",
      variant: { dailyLoss: true },
      short: "Validation en 1 jour",
      tagline: "Évaluation en une étape à 6 %, validable en 1 jour, 4 % EOD et 3 % par jour (2 % en financé).",
      common: { eval: THUNDERBOLT_EVAL, funded: THUNDERBOLT_FUNDED },
      sizes: ALL_SIZES.map((c) => oneStepClassic(c, thunderboltFunded)),
    },
    {
      id: "thunderbolt-legacy",
      name: "Thunderbolt Legacy",
      family: "thunderbolt",
      variant: { dailyLoss: false },
      short: "Sans perte journalière",
      tagline: "Le même Thunderbolt sans perte journalière ni drawdown en évaluation, plus cher, de 25k à 150k.",
      common: {
        eval: { ...THUNDERBOLT_EVAL, notes: [LEGACY_EVAL_NOTE, "Pas de limite de temps pour réussir."] },
        funded: THUNDERBOLT_FUNDED,
      },
      sizes: LEGACY_SIZES.map((c) => oneStepLegacy(c, thunderboltFunded)),
    },
    {
      id: "horizon-classic",
      name: "Horizon Classic",
      family: "horizon",
      variant: { dailyLoss: true },
      short: "Sans consistance",
      tagline: "Évaluation en une étape à 6 % sans consistance, 4 % EOD et 3 % par jour (2 % en financé).",
      common: { eval: HORIZON_EVAL, funded: HORIZON_FUNDED },
      sizes: ALL_SIZES.map((c) => oneStepClassic(c, horizonFunded)),
    },
    {
      id: "horizon-legacy",
      name: "Horizon Legacy",
      family: "horizon",
      variant: { dailyLoss: false },
      short: "Sans perte journalière",
      tagline: "Le même Horizon sans perte journalière ni drawdown en évaluation, de 25k à 150k.",
      common: {
        eval: {
          ...HORIZON_EVAL,
          notes: [LEGACY_EVAL_NOTE, "Chacun des 2 jours minimum doit finir à au moins 0,5 % de profit."],
        },
        funded: HORIZON_FUNDED,
      },
      sizes: LEGACY_SIZES.map((c) => oneStepLegacy(c, horizonFunded)),
    },
    {
      id: "vanguard",
      name: "Vanguard",
      direct: true,
      short: "Financement instantané",
      tagline: "Financement instantané jusqu'à 500k, sans jour minimum, retraits à 6 % de profit et 20 % de consistance.",
      common: {
        funded: {
          ...INSTANT_FUNDED,
          payoutDays: 0,
          consistencyPct: 20,
          notes: [
            ...(INSTANT_FUNDED.notes ?? []),
            "Aucun jour minimum, même avant le premier retrait ; la consistance de 20 % retient le retrait sans faire échouer le compte.",
          ],
        },
      },
      sizes: ALL_SIZES.map(vanguardSize),
    },
    {
      id: "apex",
      name: "Apex",
      direct: true,
      short: "Instantané sans consistance",
      tagline: "Financement instantané sans consistance jusqu'à 200k, 3 % EOD, retraits à 6 % de profit et 5 jours qualifiants.",
      common: {
        funded: {
          ...INSTANT_FUNDED,
          payoutDays: 5,
          consistencyPct: null,
          notes: [
            ...(INSTANT_FUNDED.notes ?? []),
            "Les comptes achetés avant le 17 novembre 2026 gardent le partage de 80 % fixé à l'achat.",
          ],
        },
      },
      sizes: [25000, 50000, 100000, 150000, 200000].map(apexSize),
    },
  ],
};
