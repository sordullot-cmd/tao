import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * Earn2Trade — grille au 2026-11-30.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Le help center (help.earn2trade.com) refuse les lecteurs automatisés, et les
 * pages produit n'affichent en HTML que la première taille de chaque
 * programme. Les valeurs de TOUTES les tailles (cible, drawdown, perte
 * journalière, contrats, prix, échelle de la Career Path) sortent de la fiche
 * produit embarquée dans le JavaScript officiel de earn2trade.com, recoupée
 * avec ce que les pages trader-career-path et gauntlet-mini affichent (TCP25,
 * GAU50) et avec deux sites tiers concordants pour GAU100 à GAU200. Seul le
 * plafond de contrats du GAU100/150/200 diverge chez les tiers (12/15/16) : on
 * garde la fiche officielle (8/12/15).
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - Après la réussite, le trader choisit un compte LiveSim (simulé, drawdown
 *   EOD, frais d'activation retenus sur le premier retrait) ou Live (capital
 *   réel, drawdown trailing en séance, frais de données mensuels). Même
 *   évaluation, choix fait APRÈS : d'où deux jumeaux par programme plutôt
 *   qu'une option d'achat, qui aurait aussi changé le drawdown de l'évaluation.
 * - `ddKind: "intraday"` traduit le « Trailing Drawdown » du Live, que le site
 *   oppose à l'« EOD Drawdown » du LiveSim et de l'évaluation.
 * - `profitSplit` reprend le partage par paliers tel qu'affiché (50 % sous un
 *   seuil propre à la taille, 80 % au-delà).
 * - `maxContracts` = plafond de l'échelle de progression ; le site ne dit pas
 *   s'il compte en minis seulement, les micros restent absents.
 * - Prix = abonnement mensuel avec le code habituel (−50 % : GETACCESS sur
 *   le site, et le niveau constant des codes d'affiliés toute l'année ; les
 *   −60 % du Black Friday sont écartés). La remise ne couvre que le premier
 *   mois et le premier renouvellement.
 * - Pas de `ddLockAt` : le niveau où le plancher se fige n'apparaît que chez
 *   des tiers.
 */

// Ce que les évaluations TCP et Gauntlet partagent mot pour mot : le site
// affiche le même bloc de règles pour les deux.
const EVAL: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "hard",
  consistencyPct: 30,
  notes: [
    "Pas de minimum de jours : la réussite tombe dès que la cible est atteinte avec 30 % de consistance, ce qui impose de fait au moins 4 journées gagnantes.",
    "Le drawdown se mesure sur le plus haut solde de clôture mais s'applique en séance, gains latents compris.",
    "Dépasser l'échelle de contrats verrouille le compte jusqu'à la séance suivante, sans le faire échouer.",
  ],
};

const FUNDED_COMMON: PhaseRules = {
  consistencyPct: null,
  payoutDays: 5,
  payoutMin: 100,
  payoutFrequency: "Chaque semaine : demande avant 14 h CT le vendredi, versement le mercredi suivant",
  notes: [
    "Ni consistance ni matelas exigés pour retirer : 5 journées gagnantes depuis la dernière demande et 100 $ net suffisent.",
    "Une journée ne compte comme gagnante qu'au-dessus du minimum de la taille.",
  ],
};

const LIVESIM: PhaseRules = {
  ...FUNDED_COMMON,
  ddKind: "eod",
  notes: [
    ...(FUNDED_COMMON.notes ?? []),
    "Les 139 $ d'activation ne sont pas payés d'avance : ils sont retenus sur le premier retrait réussi.",
    "Trois comptes LiveSim au plus en même temps.",
  ],
};

const LIVE: PhaseRules = {
  ...FUNDED_COMMON,
  ddKind: "intraday",
  notes: [
    ...(FUNDED_COMMON.notes ?? []),
    "Capital réel : pas de frais d'activation, mais les données de marché sont à la charge du trader (140 $ par bourse et par mois sur Rithmic, 156 $ sur NinjaTrader).",
    "Un seul compte Live à la fois.",
  ],
};

/*
 * Une taille n'a qu'une source de vérité : l'évaluation et les deux voies
 * financées en dérivent, la voie ne changeant que le type de drawdown et les
 * frais. Recopier les chiffres dans quatre programmes, c'était quatre endroits
 * à tenir d'accord à la prochaine refonte.
 */
interface Row {
  size: string;
  capital: number;
  price: number;
  target: number;
  maxDD: number;
  dailyLoss: number;
  contracts: number;
  dayMin: number;
  splitAt: number;
  /** Échelle de la Career Path, absente du Gauntlet. */
  ladder?: string;
}

function size(r: Row, track: "livesim" | "live"): ProgramSize {
  // Pas de toLocaleString : son séparateur (espace fine insécable ou non)
  // dépend du moteur, et le texte doit ressembler aux notes écrites à la main.
  const money = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, " ")} $`;
  return {
    size: r.size,
    capital: r.capital,
    price: r.price,
    monthly: true,
    ...(track === "livesim" ? { activationFee: 139 } : {}),
    eval: { target: r.target, maxDD: r.maxDD, dailyLoss: r.dailyLoss, maxContracts: { minis: r.contracts } },
    funded: {
      maxDD: r.maxDD,
      dailyLoss: r.dailyLoss,
      maxContracts: { minis: r.contracts },
      qualifyingDayMin: r.dayMin,
      profitSplit: `50 % jusqu'à ${money(r.splitAt)}, 80 % au-delà`,
      ...(r.ladder ? { notes: [r.ladder] } : {}),
    },
  };
}

const TCP: Row[] = [
  {
    size: "25k", capital: 25000, price: 75, target: 1750, maxDD: 1500, dailyLoss: 550, contracts: 2, dayMin: 100, splitAt: 1500,
    ladder: "Échelle : 1 750 $ retirés font passer à un Live 50k (cible 3 000 $, DD trailing 2 000 $, DLL 1 100 $, 4 contrats), puis 100k (6 000 $, 3 500 $, 2 200 $, 8), puis 200k (11 000 $, plancher fixe à 194 000 $, 4 400 $, 15).",
  },
  {
    size: "50k", capital: 50000, price: 95, target: 3000, maxDD: 2000, dailyLoss: 1100, contracts: 4, dayMin: 150, splitAt: 2250,
    ladder: "Échelle : 3 000 $ retirés font passer à un Live 100k (cible 6 000 $, DD trailing 3 500 $, DLL 2 200 $, 8 contrats), puis 200k (11 000 $, 6 000 $, 4 400 $, 15), puis 400k (40 000 $, plancher fixe à 388 000 $, 8 800 $, 20).",
  },
  {
    size: "100k", capital: 100000, price: 175, target: 6000, maxDD: 3500, dailyLoss: 2200, contracts: 8, dayMin: 200, splitAt: 3000,
    ladder: "Échelle : 6 000 $ retirés font passer à un Live 150k (cible 9 000 $, DD trailing 4 500 $, DLL 3 300 $, 12 contrats), puis 200k (11 000 $, 6 000 $, 4 400 $, 15), puis 400k (40 000 $, plancher fixe à 388 000 $, 8 800 $, 20).",
  },
];

const GAU: Row[] = [
  { size: "50k", capital: 50000, price: 85, target: 3000, maxDD: 2000, dailyLoss: 1100, contracts: 4, dayMin: 150, splitAt: 2250 },
  { size: "100k", capital: 100000, price: 157.5, target: 6000, maxDD: 3500, dailyLoss: 2200, contracts: 8, dayMin: 200, splitAt: 3000 },
  { size: "150k", capital: 150000, price: 187.5, target: 9000, maxDD: 4500, dailyLoss: 3300, contracts: 12, dayMin: 250, splitAt: 4000 },
  { size: "200k", capital: 200000, price: 275, target: 11000, maxDD: 6000, dailyLoss: 4400, contracts: 15, dayMin: 350, splitAt: 5000 },
];

const TCP_EVAL: PhaseRules = {
  ...EVAL,
  notes: [...(EVAL.notes ?? []), "Un reset gratuit à chaque renouvellement de l'abonnement."],
};

const TCP_FUNDED_NOTE = "Retirer la cible de la marche fait monter au compte Live suivant : la carrière va jusqu'à 200k (TCP25) ou 400k (TCP50, TCP100), toujours en capital réel.";

export const EARN2TRADE: FirmCatalog = {
  brand: "earn2trade",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://www.earn2trade.com/trader-career-path",
  families: {
    tcp: {
      name: "Trader Career Path",
      short: "Échelle jusqu'à 400k",
      tagline: "Évaluation à 30 % de consistance, puis un compte financé qui monte d'une taille à chaque cible retirée, jusqu'à 400k.",
    },
    gauntlet: {
      name: "Gauntlet Mini",
      short: "Financé en 4 jours",
      tagline: "Évaluation en une étape jusqu'à 200k, financé en 4 jours au plus tôt, compte de taille fixe sans échelle.",
    },
  },
  general: [
    "Toutes les positions et ordres doivent être fermés de 15 h 50 à 17 h (heure de Chicago) ; bétail dès 13 h 05, céréales aussi de 7 h 45 à 8 h 30 et dès 13 h 20.",
    "Aucune position ne peut donc être conservée la nuit ni le week-end, ni pendant les jours fériés de la bourse.",
    "Le trading des annonces économiques est autorisé sans restriction.",
    "Uniquement des futures du CME, COMEX, NYMEX et CBOT.",
    "Cinq évaluations au plus en même temps, trois comptes LiveSim, un compte Live.",
    "Évaluations par abonnement mensuel, renouvelé tous les 30 jours jusqu'à la réussite ou la résiliation, sans limite de temps.",
    "Plateformes gratuites : NinjaTrader, Tradovate, TradingView, R Trader Pro, Finamark, BlackArrow et DeepCharts, sur les flux Rithmic, BlackArrow ou dxFeed.",
  ],
  programs: [
    {
      id: "tcp-livesim",
      name: "Trader Career Path — LiveSim",
      family: "tcp",
      variant: { track: "LiveSim" },
      short: "Financé simulé, DD EOD",
      tagline: "Évaluation à 30 % de consistance, financé simulé à drawdown EOD, avant de monter en Live par l'échelle.",
      common: {
        eval: TCP_EVAL,
        funded: { ...LIVESIM, notes: [...(LIVESIM.notes ?? []), TCP_FUNDED_NOTE] },
      },
      sizes: TCP.map((r) => size(r, "livesim")),
    },
    {
      id: "tcp-live",
      name: "Trader Career Path — Live",
      family: "tcp",
      variant: { track: "Live" },
      short: "Capital réel, DD trailing",
      tagline: "Même évaluation, financé en capital réel à drawdown trailing en séance, sans frais d'activation.",
      common: {
        eval: TCP_EVAL,
        funded: { ...LIVE, notes: [...(LIVE.notes ?? []), TCP_FUNDED_NOTE] },
      },
      sizes: TCP.map((r) => size(r, "live")),
    },
    {
      id: "gauntlet-livesim",
      name: "Gauntlet Mini — LiveSim",
      family: "gauntlet",
      variant: { track: "LiveSim" },
      short: "Financé simulé, DD EOD",
      tagline: "Évaluation en une étape, financé simulé à drawdown EOD, de taille fixe.",
      common: { eval: EVAL, funded: LIVESIM },
      sizes: GAU.map((r) => size(r, "livesim")),
    },
    {
      id: "gauntlet-live",
      name: "Gauntlet Mini — Live",
      family: "gauntlet",
      variant: { track: "Live" },
      short: "Capital réel, DD trailing",
      tagline: "Même évaluation, financé en capital réel à drawdown trailing en séance, sans frais d'activation.",
      common: { eval: EVAL, funded: LIVE },
      sizes: GAU.map((r) => size(r, "live")),
    },
  ],
};
