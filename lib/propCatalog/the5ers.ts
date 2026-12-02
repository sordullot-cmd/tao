import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * The5ers — grille relue le 2026-11-30.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Les pages programmes officielles (the5ers.com/high-stakes, /hyper-growth,
 * /bootcamp) et la FAQ Bootcamp donnent les pourcentages, les tableaux de
 * scaling et les plafonds d'allocation ; elles n'affichent le prix que de la
 * taille sélectionnée par défaut. Les autres prix, et les limites réduites des
 * High Stakes 50K/100K, viennent de deux relevés tiers concordants
 * (fundedfast.com, capture du 2026-11-09 ; thegodfunded.com, novembre 2026).
 * Le calcul de la perte journalière et les montants des étapes vient de
 * tradetanto.com (mis à jour le 2026-11-22), recoupé par la page Summer Plan
 * officielle. Une valeur vue à un seul endroit, ou contradictoire entre
 * sources, est restée dehors (prix du High Stakes Classic 25K, rythme de
 * retrait hors Bootcamp).
 *
 * Prix : avec le code d'affilié habituel (−10 %, PROPINDER, sans date
 * d'expiration), relevés du 9 au 27 novembre 2026 ; la firme n'a pas de code
 * à elle. Les frais de passage en Pro du Bootcamp ne sont pas remisés.
 *
 * ── Ce qui n'est pas là ──────────────────────────────────────────────────
 * - Le Summer Plan : offre saisonnière « prolongée jusqu'à nouvel ordre »,
 *   dont la page officielle se contredit sur ses propres prix (179 $ et 249 $
 *   pour le même 1-Step) ; la cataloguer, c'est figer une promo.
 * - The5ers Futures : produit distinct, et la page officielle ne publie ni
 *   plateforme, ni limite de contrats, ni plafonds de retrait ; les tiers se
 *   contredisent sur le reste.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * Règles publiées en POURCENTAGES du capital, converties ici sur la taille en
 * dollars. Le drawdown est fixe (mesuré sur l'équité depuis le capital de
 * départ) : il ne suit jamais le solde. Le « compte financé » s'appelle chez
 * The5ers le compte Pro ; ses cibles ne servent qu'au scaling, d'où leur place
 * en note (le schéma n'a pas de cible en financé).
 */

function pct(capital: number, p: number): number {
  return Math.round((capital * p) / 100);
}

const DAILY_NOTE =
  "Perte journalière calculée sur le plus haut entre le solde et l'équité de début de journée, mesurée sur l'équité (latent compris), remise à zéro à 00 h 00 heure serveur MT5.";

const PROFITABLE_DAY_NOTE =
  "Jour profitable : au moins 0,5 % du capital initial en positions clôturées, mesuré sur le plus bas du solde et de l'équité à minuit moins le solde de la veille.";

// ── High Stakes ───────────────────────────────────────────────────────────

/*
 * New et Classic ne diffèrent que par la cible de l'étape 1 (10 % contre
 * 8 %) et le prix ; 50K et 100K ont des limites resserrées (8 % / 4 %) dans
 * les deux formules.
 */
function highStakes(capital: number, step1: number, price?: number): ProgramSize {
  const big = capital >= 50000;
  const maxDD = pct(capital, big ? 8 : 10);
  const dailyLoss = pct(capital, big ? 4 : 5);
  return {
    size: `${capital / 1000}k`,
    capital,
    price,
    monthly: false,
    eval: {
      target: pct(capital, step1),
      maxDD,
      dailyLoss,
      notes: [
        `Étape 2 : cible de ${pct(capital, 5).toLocaleString("fr-FR")} $ (5 %), mêmes limites, 3 jours profitables minimum.`,
      ],
    },
    funded: {
      maxDD,
      dailyLoss,
      notes: [`Scaling à chaque gain de ${pct(capital, 10).toLocaleString("fr-FR")} $ (10 %), avec 3 jours profitables.`],
    },
  };
}

const HS_EVAL: PhaseRules = {
  ddKind: "static",
  dailyLossKind: "hard",
  minDays: 3,
  consistencyPct: null,
  notes: [
    "Minimum de 3 jours PROFITABLES, et non de jours tradés, à chacune des deux étapes.",
    PROFITABLE_DAY_NOTE,
    DAILY_NOTE,
    "Pas de limite de temps.",
    "Réussir l'étape 1 rapporte une petite prime (Hub Credit) ; l'étape 2 rembourse les frais.",
  ],
};

const HS_FUNDED: PhaseRules = {
  ddKind: "static",
  dailyLossKind: "hard",
  profitSplit: "80/20, porté à 85/15 dès 175 000 $, 90/10 dès 250 000 $, puis 100 % plus un versement fixe dès 350 000 $",
  notes: [
    DAILY_NOTE,
    "Le compte grandit de palier en palier jusqu'à 500 000 $ ; versement fixe de 4 000 $ de 350 000 à 450 000 $, de 10 000 $ à 500 000 $.",
  ],
};

// ── Growth ────────────────────────────────────────────────────────────────

function growth(capital: number, daily: "soft" | "hard", price?: number): ProgramSize {
  const limits: PhaseRules = { maxDD: pct(capital, 6), dailyLoss: pct(capital, 3), dailyLossKind: daily };
  return {
    size: `${capital / 1000}k`,
    capital,
    price,
    monthly: false,
    eval: { ...limits, target: pct(capital, 10) },
    funded: limits,
  };
}

export const THE5ERS: FirmCatalog = {
  brand: "the5ers",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://the5ers.com/high-stakes/",
  // Trois onglets : les deux High Stakes ne diffèrent que par la cible de
  // l'étape 1, les deux Growth que par le prix et la vitesse de scaling.
  families: {
    "high-stakes": {
      name: "High Stakes",
      short: "2 étapes, New ou Classic",
      tagline: "Le challenge en deux étapes, levier 1:100 : New (cible de 10 % puis 5 %) ou Classic, plus cher, à 8 % puis 5 %.",
    },
    growth: {
      name: "Growth",
      short: "1 étape, Pro ou Hyper",
      tagline: "Une seule étape à 10 % sous un drawdown de 6 % : Pro Growth monte par paliers, Hyper Growth double le compte à chaque cible.",
    },
  },
  general: [
    "Plateforme : MetaTrader 5 (compte hedge), sur ordinateur, web et mobile.",
    "Positions tenues la nuit et le week-end autorisées ; un indice gardé le week-end subit un swap élevé.",
    "High Stakes : aucun ordre de 2 minutes avant à 2 minutes après une annonce à fort impact.",
    "Growth et Bootcamp : trading des annonces autorisé, sauf les stratégies de bracketing autour de l'annonce.",
    "Compte sans activité pendant plus de 30 jours consécutifs : expiré, le décompte partant de l'inscription.",
    "High Stakes : au plus 1 × 2.5K, 1 × 5K, 1 × 10K ou 25K et 1 × 50K ou 100K en Classic ; 3 × 2.5K, 3 × 5K, 3 × 10K, 1 × 25K et 1 × 50K ou 100K en New.",
    "Growth : 40 000 $ de capital d'évaluation au plus, toutes tailles confondues.",
    "Bootcamp : 4 comptes actifs au plus (1 × 250K, 1 × 100K, 2 × 20K), chacun avec une méthode de trading différente.",
    "Les pratiques listées dans « Prohibited Trading Practices » (FAQ officielle) peuvent entraîner la clôture du compte.",
  ],
  programs: [
    {
      id: "high-stakes-new",
      family: "high-stakes",
      variant: { track: "New" },
      name: "High Stakes New",
      short: "Cible de 10 %",
      tagline: "Deux étapes, cible de 10 % puis 5 %, drawdown fixe de 10 % (8 % dès 50K) et limite journalière de 5 % (4 % dès 50K).",
      common: { eval: HS_EVAL, funded: HS_FUNDED },
      sizes: [
        highStakes(2500, 10, 17.10),
        highStakes(5000, 10, 31.50),
        highStakes(10000, 10, 62.10),
        highStakes(25000, 10, 158.40),
        highStakes(50000, 10, 224.10),
        highStakes(100000, 10, 364.50),
      ],
    },
    {
      id: "high-stakes-classic",
      family: "high-stakes",
      variant: { track: "Classic" },
      name: "High Stakes Classic",
      short: "Cible de 8 %",
      tagline: "Les mêmes limites que New, mais une étape 1 à 8 % seulement, contre un prix plus élevé.",
      common: { eval: HS_EVAL, funded: HS_FUNDED },
      sizes: [
        highStakes(2500, 8, 19.80),
        highStakes(5000, 8, 35.10),
        highStakes(10000, 8, 70.20),
        highStakes(25000, 8),
        highStakes(50000, 8, 251.10),
        highStakes(100000, 8, 409.50),
      ],
    },
    {
      id: "pro-growth",
      family: "growth",
      variant: { track: "Pro Growth" },
      name: "Pro Growth",
      short: "Monte par paliers",
      tagline: "Une étape à 10 %, 3 jours profitables, limite journalière dure ; le compte Pro monte par paliers jusqu'à 500 000 $.",
      common: {
        eval: {
          ddKind: "static",
          dailyLossKind: "hard",
          minDays: 3,
          consistencyPct: null,
          notes: [
            "Minimum de 3 jours PROFITABLES, et non de jours tradés.",
            PROFITABLE_DAY_NOTE,
            DAILY_NOTE,
            "Franchir la limite journalière met fin au compte.",
            "Pas de limite de temps ; l'étape est validée dès la cible atteinte.",
          ],
        },
        funded: {
          ddKind: "static",
          dailyLossKind: "hard",
          profitSplit: "75/25 jusqu'à 300 000 $, 80/20 à 350 000 $, 80 à 100 % de 400 000 à 500 000 $",
          notes: [
            DAILY_NOTE,
            "Mêmes cible (10 %, pour le scaling) et limites à chaque palier ; le compte monte par paliers (5 000 → 7 500 → 10 000 $…) jusqu'à 500 000 $.",
          ],
        },
      },
      // 98/189/329 $ au-delà du 5K, d'après deux relevés de novembre 2026 ;
      // les 140/270 $ d'un troisième sont l'ancienne grille.
      sizes: [growth(5000, "hard", 46.80), growth(10000, "hard", 88.20), growth(20000, "hard", 170.10), growth(50000, "hard", 296.10)],
    },
    {
      id: "hyper-growth",
      family: "growth",
      variant: { track: "Hyper Growth" },
      name: "Hyper Growth",
      short: "Double à chaque cible",
      tagline: "Une étape à 10 % sans minimum de jours, simple pause journalière ; le compte Pro double à chaque cible, jusqu'à 4 M$.",
      common: {
        eval: {
          ddKind: "static",
          dailyLossKind: "soft",
          minDays: 0,
          consistencyPct: null,
          notes: [
            "Pas de minimum de jours ni de trades : l'étape est validée dès la cible atteinte.",
            "La limite journalière de 3 % clôt les positions et suspend le trading jusqu'à 00 h 00 heure serveur MT5 ; le compte survit.",
            "Pas de limite de temps.",
          ],
        },
        funded: {
          ddKind: "static",
          dailyLossKind: "soft",
          profitSplit: "Jusqu'à 100 % selon le palier",
          notes: [
            "La limite journalière de 3 % est une pause : positions clôturées, reprise le lendemain.",
            "Le compte double à chaque cible de 10 %, jusqu'à 4 000 000 $.",
          ],
        },
      },
      sizes: [growth(5000, "soft", 234), growth(10000, "soft", 405), growth(20000, "soft", 765)],
    },
    {
      id: "bootcamp",
      name: "Bootcamp",
      short: "3 étapes, entrée réduite",
      tagline: "Trois étapes à 6 % sans limite journalière, payées à petit prix à l'entrée et le reste à la réussite ; levier 1:30.",
      common: {
        eval: {
          ddKind: "static",
          dailyLoss: null,
          minDays: 0,
          consistencyPct: null,
          notes: [
            "Trois étapes à soldes croissants : cible de 6 % et perte maximale de 5 % du solde de chaque étape.",
            "Pas de limite journalière pendant les étapes, pas de minimum de jours, pas de limite de temps.",
            "Les frais affichés sont ceux d'entrée ; le reste est dû à l'obtention du compte Pro, et rien n'est remboursable.",
          ],
        },
        funded: {
          ddKind: "static",
          dailyLossKind: "soft",
          profitSplit: "50/50 au départ, 75/25 dès le premier palier, 80/20 à 2 M$, 100 % dès 2,5 M$",
          payoutFrequency: "Premier retrait 14 jours après l'ouverture du compte Pro, puis toutes les 2 semaines",
          notes: [
            "Perte maximale de 4 % et cible de 5 % (pour le scaling) à chaque palier, jusqu'à 4 000 000 $.",
            "La limite journalière de 3 % est une pause : positions clôturées, reprise à 00 h 00 heure serveur MT5.",
            "Le cycle de retrait repart à chaque scaling ; le palier suivant peut demander jusqu'à 48 heures.",
          ],
        },
      },
      sizes: [
        {
          size: "20k",
          capital: 20000,
          price: 19.8,
          monthly: false,
          activationFee: 50,
          eval: {
            target: 300,
            maxDD: 250,
            notes: ["Étapes à 5 000, 10 000 puis 15 000 $ : les montants affichés sont ceux de l'étape 1."],
          },
          funded: { maxDD: 800, dailyLoss: 600 },
        },
        {
          size: "100k",
          capital: 100000,
          price: 85.5,
          monthly: false,
          activationFee: 205,
          funded: { maxDD: 4000, dailyLoss: 3000 },
        },
        {
          size: "250k",
          capital: 250000,
          price: 202.5,
          monthly: false,
          activationFee: 350,
          funded: { maxDD: 10000, dailyLoss: 7500 },
        },
      ],
    },
  ],
};
