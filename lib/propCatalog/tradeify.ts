import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * Tradeify — grille au 2026-11-29.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Le help center officiel (help.tradeify.co) refuse les lecteurs automatisés ;
 * ses articles n'ont été lus qu'à travers les extraits de recherche. Les
 * tableaux ont été recoupés avec deux sites tiers concordants (copilink.com,
 * vérifié le 2026-11-04 ; tradervana.com, vérifié le 2026-10-26) et la page
 * officielle tradeify.co/select-plan. Une valeur vue à un seul endroit est
 * restée dehors (ex. retrait minimum du Growth).
 *
 * Prix : grille embarquée par la page d'accueil officielle (relevée le
 * 2026-12-02), moins 30 % : le code mensuel du site (DEC en décembre, SEP
 * en septembre…) change de nom mais revient à ce taux. Les −45 % de
 * décembre sur les 25K sont une vente, écartés. Paiement unique, sans
 * activation. Le Select est au prix de sa consistance par défaut (40 %).
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - `ddLockAt` = niveau où le PLANCHER se fige (capital + 100 $). Tradeify
 *   le fige quand le solde de clôture atteint capital + drawdown + 100 $, ou
 *   dès la première demande de retrait si elle vient avant.
 * - `payoutBuffer` = matelas au-dessus du capital.
 * - `payoutMax` = plafond du PREMIER retrait quand il évolue ; échelle en note.
 * - Les règles valent pour les comptes achetés après les refontes du
 *   12 septembre 2025 (Growth, Lightning) et du 1er septembre 2026 (plafonds
 *   Select) ; les comptes plus anciens gardent d'autres chiffres.
 */

// Ce que les deux voies financées du Select (Flex et Daily) partagent.
const SELECT_EVAL: PhaseRules = {
  ddKind: "eod",
  dailyLoss: null,
  consistencyPct: 40,
  minDays: 3,
  notes: [
    "Option payante « 50 % » à l'achat : consistance portée à 50 % et validation possible en 2 jours.",
    "Le drawdown se calcule à la clôture mais s'applique en séance, et ne se fige jamais pendant l'évaluation.",
    "La voie financée (Flex ou Daily) se choisit APRÈS la réussite, et ce choix est définitif pour le compte.",
  ],
};

const SELECT_FUNDED: PhaseRules = {
  ddKind: "eod",
  consistencyPct: null,
  payoutMin: 250,
  profitSplit: "90/10",
  notes: [
    "Taille de position progressive : le compte démarre réduit et monte au plafond une fois un palier de profit de clôture atteint ; le palier ne redescend pas.",
    "Après le premier retrait, chaque cycle doit être en profit net pour redemander.",
    "Une seule demande de retrait ouverte à la fois par compte.",
  ],
};

/*
 * Le 300K est vendu à part (« permanent plan ») mais c'est le même Select :
 * une taille de plus dans chaque voie, plutôt que deux onglets à une seule
 * carte. Il a SA perte journalière en évaluation, que les autres tailles
 * n'ont pas — d'où les valeurs posées ici, par-dessus le commun.
 * Règles V2 (achats depuis le 27 août 2026). Prix absent : 349 $ chez un
 * tiers, 570 $ dans un extrait officiel plus ancien.
 */
const SELECT_300K_EVAL: PhaseRules = {
  target: 14000, maxDD: 8000, dailyLoss: 4000, dailyLossKind: "soft",
  notes: ["300K : pas de reset ; 5 achats au maximum par période glissante de 30 jours, 3 comptes 300K financés au plus."],
};

const SELECT_300K_FLEX: ProgramSize = {
  size: "300k",
  capital: 300000,
  price: 367.5,
  monthly: false,
  eval: SELECT_300K_EVAL,
  funded: { maxDD: 8000, dailyLoss: 4000, dailyLossKind: "soft", qualifyingDayMin: 750, payoutMax: 10000, notes: ["300K : chaque retrait est plafonné à 10 000 $."] },
};

const SELECT_300K_DAILY: ProgramSize = {
  size: "300k",
  capital: 300000,
  price: 367.5,
  monthly: false,
  eval: SELECT_300K_EVAL,
  funded: { maxDD: 6000, dailyLoss: 3000, payoutMax: 4000, payoutBuffer: 6100, notes: ["300K : la moitié de chaque retrait doit être du profit neuf depuis le précédent ; 4 000 $ au plus par jour."] },
};

export const TRADEIFY: FirmCatalog = {
  brand: "tradeify",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://help.tradeify.co/en/collections/11501721-accounts-rules",
  families: {
    select: {
      name: "Select",
      short: "Voie Flex ou Daily",
      tagline: "Évaluation à 40 % de consistance en 3 jours minimum ; voie financée Flex (tous les 5 jours gagnants) ou Daily (retraits quotidiens).",
    },
  },
  general: [
    "Toutes les positions doivent être fermées avant 16 h 45 (heure de New York), plus tôt les jours fériés écourtés ; la clôture automatique ne fait pas échouer le compte.",
    "Aucune position ne peut être conservée la nuit ni le week-end.",
    "Le trading des annonces économiques est autorisé sans restriction particulière.",
    "Les algorithmes ne sont admis que si la stratégie appartient exclusivement au trader, n'est pas partagée et n'est pas de la haute fréquence.",
    "La copie de trades n'est permise qu'entre ses propres comptes et dans le même sens ; copier d'autres personnes est interdit.",
    "Le hedging est interdit, dans un compte comme entre comptes, y compris entre produits corrélés (ES contre NQ).",
    "Au moins 50 % des trades et 50 % des profits doivent venir de positions tenues plus de 10 secondes pour qu'un retrait soit accordé.",
    "Cinq comptes financés au maximum par foyer, tous programmes confondus ; jusqu'à 15 évaluations par période de 30 jours.",
    "Au moins un trade par semaine (lundi à vendredi) sur chaque compte, sinon clôture possible pour inactivité après un avertissement.",
    "Aucun frais d'activation pour passer en financé ; évaluations payées une fois, sans abonnement.",
    "Plateforme (Tradovate, Rithmic ou WealthCharts) choisie à l'achat et non modifiable.",
  ],
  programs: [
    {
      id: "growth",
      name: "Growth",
      short: "Évaluation en 1 jour",
      tagline: "Évaluation en 1 jour sans consistance, financé avec consistance de 35 % et retraits tous les 5 jours gagnants.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "soft",
          minDays: 1,
          consistencyPct: null,
          notes: [
            "Le drawdown se calcule à la clôture mais s'applique en séance : le toucher un instant fait échouer le compte.",
            "Jusqu'à 5 comptes Growth financés activés par jour.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 35,
          payoutDays: 5,
          profitSplit: "90/10",
          payoutFrequency: "Tous les 5 jours gagnants",
          notes: [
            "Drawdown, perte journalière et contrats repris de l'évaluation ; pas de scaling, taille pleine dès le premier jour.",
            "Une fois le compte à +6 % de profit, la perte journalière est relevée au montant du drawdown à partir de la séance suivante.",
            "La consistance ne bloque que la demande de retrait, pas le trading.",
          ],
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 69.30,
          monthly: false,
          eval: { target: 1500, maxDD: 1000, dailyLoss: 600, maxContracts: { minis: 1, micros: 10 } },
          funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: 600, maxContracts: { minis: 1, micros: 10 }, qualifyingDayMin: 100, payoutMax: 1000, notes: ["Plafond de 1 000 $ à chaque retrait."] },
        },
        {
          size: "50k",
          capital: 50000,
          price: 101.50,
          monthly: false,
          eval: { target: 3000, maxDD: 2000, dailyLoss: 1250, maxContracts: { minis: 4, micros: 40 } },
          funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1250, maxContracts: { minis: 4, micros: 40 }, qualifyingDayMin: 150, payoutMax: 1500, notes: ["Plafonds : 1 500, 2 000, 2 500 $, puis 3 000 $ à partir du 4e retrait."] },
        },
        {
          size: "100k",
          capital: 100000,
          price: 178.50,
          monthly: false,
          eval: { target: 6000, maxDD: 3500, dailyLoss: 2500, maxContracts: { minis: 8, micros: 80 } },
          funded: { maxDD: 3500, ddLockAt: 100100, dailyLoss: 2500, maxContracts: { minis: 8, micros: 80 }, qualifyingDayMin: 200, payoutMax: 2000, notes: ["Plafonds : 2 000, 2 500, 3 000 $, puis 4 000 $ à partir du 4e retrait."] },
        },
        {
          size: "150k",
          capital: 150000,
          price: 258.30,
          monthly: false,
          eval: { target: 9000, maxDD: 5000, dailyLoss: 3750, maxContracts: { minis: 12, micros: 120 } },
          funded: { maxDD: 5000, ddLockAt: 150100, dailyLoss: 3750, maxContracts: { minis: 12, micros: 120 }, qualifyingDayMin: 250, payoutMax: 2500, notes: ["Plafonds : 2 500, 3 000, 4 000 $, puis 5 000 $ à partir du 4e retrait."] },
        },
      ],
    },
    {
      id: "select-flex",
      name: "Select — Flex",
      family: "select",
      variant: { track: "Flex" },
      formerIds: ["select-300k-flex"],
      short: "Financé sans DLL",
      tagline: "Évaluation à 40 % de consistance en 3 jours minimum, financé sans perte journalière, retraits tous les 5 jours gagnants.",
      common: {
        eval: SELECT_EVAL,
        funded: {
          ...SELECT_FUNDED,
          dailyLoss: null,
          payoutDays: 5,
          payoutFrequency: "Tous les 5 jours gagnants (non consécutifs)",
          notes: [
            ...(SELECT_FUNDED.notes ?? []),
            "Chaque retrait est limité à 50 % du profit total, dans la limite du plafond de la taille.",
            "Plafonds réduits si l'évaluation a été achetée avec l'option 50 % : 2 000 $ (50k), 3 000 $ (100k), 4 000 $ (150k).",
          ],
        },
      },
      // Prix du Select standard (40 %) : seuls les extrêmes (109 et 369 $)
      // figurent dans l'extrait officiel, le détail vient d'un site tiers.
      sizes: [
        { size: "25k", capital: 25000, price: 76.30, monthly: false, eval: { target: 1500, maxDD: 1000, maxContracts: { minis: 1, micros: 10 } }, funded: { maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 2, micros: 20 }, qualifyingDayMin: 100, payoutMax: 1250, notes: ["Démarre à 1 mini / 10 micros, 2 minis à partir de 1 500 $ de profit."] } },
        { size: "50k", capital: 50000, price: 115.50, monthly: false, eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, maxContracts: { minis: 4, micros: 40 }, qualifyingDayMin: 150, payoutMax: 2500, notes: ["Démarre à 2 minis, 4 minis à partir de 2 000 $ de profit."] } },
        { size: "100k", capital: 100000, price: 185.50, monthly: false, eval: { target: 6000, maxDD: 3000, maxContracts: { minis: 8, micros: 80 } }, funded: { maxDD: 3000, ddLockAt: 100100, maxContracts: { minis: 8, micros: 80 }, qualifyingDayMin: 200, payoutMax: 3500, notes: ["Démarre à 3 minis, 8 minis à partir de 3 000 $ de profit."] } },
        { size: "150k", capital: 150000, price: 258.30, monthly: false, eval: { target: 9000, maxDD: 4500, maxContracts: { minis: 12, micros: 120 } }, funded: { maxDD: 4500, ddLockAt: 150100, maxContracts: { minis: 12, micros: 120 }, qualifyingDayMin: 250, payoutMax: 4500, notes: ["Démarre à 3 minis, 12 minis à partir de 4 500 $ de profit."] } },
        SELECT_300K_FLEX,
      ],
    },
    {
      id: "select-daily",
      name: "Select — Daily",
      family: "select",
      variant: { track: "Daily" },
      formerIds: ["select-300k-daily"],
      short: "Retraits quotidiens",
      tagline: "Même évaluation que le Select Flex, financé avec perte journalière, matelas et retraits quotidiens.",
      common: {
        eval: SELECT_EVAL,
        funded: {
          ...SELECT_FUNDED,
          dailyLossKind: "soft",
          payoutFrequency: "Chaque jour, dès que le solde dépasse le matelas",
          notes: [
            ...(SELECT_FUNDED.notes ?? []),
            "Pas de jours qualifiants : on peut demander après n'importe quelle séance.",
            "Chaque demande est limitée à 2 fois le profit réalisé depuis le dernier retrait.",
            "Le plancher se fige à capital + 100 $ quand le solde de clôture atteint le matelas.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 76.30, monthly: false, eval: { target: 1500, maxDD: 1000, maxContracts: { minis: 1, micros: 10 } }, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 }, payoutMax: 600, payoutBuffer: 1100 } },
        { size: "50k", capital: 50000, price: 115.50, monthly: false, eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 }, payoutMax: 1250, payoutBuffer: 2100 } },
        { size: "100k", capital: 100000, price: 185.50, monthly: false, eval: { target: 6000, maxDD: 3000, maxContracts: { minis: 8, micros: 80 } }, funded: { maxDD: 2500, ddLockAt: 100100, dailyLoss: 1250, maxContracts: { minis: 8, micros: 80 }, payoutMax: 1750, payoutBuffer: 2600 } },
        { size: "150k", capital: 150000, price: 258.30, monthly: false, eval: { target: 9000, maxDD: 4500, maxContracts: { minis: 12, micros: 120 } }, funded: { maxDD: 3500, ddLockAt: 150100, dailyLoss: 1750, maxContracts: { minis: 12, micros: 120 }, payoutMax: 2500, payoutBuffer: 3600 } },
        SELECT_300K_DAILY,
      ],
    },
    {
      id: "lightning",
      name: "Lightning Funded",
      short: "Sans évaluation",
      tagline: "Financé d'emblée, sans évaluation : un objectif de profit débloque chaque retrait.",
      direct: true,
      common: {
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          payoutMin: 1000,
          profitSplit: "90/10",
          notes: [
            "Consistance progressive : 20 % au 1er retrait, 25 % au 2e, 30 % ensuite (le champ affiche celle du 1er).",
            "Aucun jour minimum : c'est l'objectif de profit qui débloque la demande, pas le montant retiré ; il repart de zéro après chaque retrait.",
            "Pas de reset possible, seulement un rachat.",
          ],
          consistencyPct: 20,
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 241.50, monthly: false, funded: { maxDD: 1000, dailyLoss: null, maxContracts: { minis: 1, micros: 10 }, payoutMax: 1000, notes: ["Objectif de profit : 1 500 $ avant le 1er retrait.", "Plafond de 1 000 $ à chaque retrait."] } },
        { size: "50k", capital: 50000, price: 344.40, monthly: false, funded: { maxDD: 2000, dailyLoss: 1250, maxContracts: { minis: 4, micros: 40 }, payoutMax: 2000, notes: ["Objectif de profit : 3 000 $ avant le 1er retrait.", "Plafond de 2 000 $ aux retraits 1 à 3, puis 2 500 $."] } },
        { size: "100k", capital: 100000, price: 462, monthly: false, funded: { maxDD: 4000, dailyLoss: 2500, maxContracts: { minis: 8, micros: 80 }, payoutMax: 2500, notes: ["Objectif de profit : 6 000 $ avant le 1er retrait.", "Plafond de 2 500 $ aux retraits 1 à 3, puis 3 000 $."] } },
        { size: "150k", capital: 150000, price: 557.20, monthly: false, funded: { maxDD: 5250, dailyLoss: 3000, maxContracts: { minis: 12, micros: 120 }, payoutMax: 3000, notes: ["Objectif de profit : 9 000 $ avant le 1er retrait.", "Plafond de 3 000 $ aux retraits 1 à 3, puis 3 500 $."] } },
      ],
    },
    // Offre en édition limitée (V2 en vente jusqu'au 10 décembre 2026), lue
    // surtout chez un tiers ; la page d'accueil officielle confirme le
    // principe (une étape, drawdown statique, retraits quotidiens, 80 % + 10 %
    // vers un fonds live, passage en live après 12 000 $ de retraits).
    {
      id: "miami",
      name: "Inter Miami",
      options: { dailyLoss: true },
      short: "Édition limitée",
      tagline: "Évaluation en une étape à drawdown statique, en micros seulement, retraits quotidiens.",
      common: {
        eval: {
          ddKind: "static",
          dailyLossKind: "soft",
          consistencyPct: null,
          notes: [
            "Réussite dès que l'objectif est atteint une fois, sans jour minimum.",
            "La perte journalière est optionnelle.",
            "10 évaluations au plus par version, achat en lot impossible, une personne par foyer.",
          ],
        },
        funded: {
          // Drawdown, perte journalière et contrats du financé ne sont pas
          // publiés séparément : on ne les recopie pas depuis l'évaluation.
          ddKind: "static",
          profitSplit: "80 % au trader, 10 % versés à son fonds live",
          payoutFrequency: "Chaque jour, au-dessus du minimum de la taille",
          notes: [
            "12 000 $ au total sur l'ensemble des comptes Miami ; le profit au-delà est perdu, et le trader passe en live.",
            "Trois comptes Miami financés au plus, comptés dans la limite de 5 comptes financés du foyer.",
          ],
        },
      },
      sizes: [
        { size: "10k", capital: 10000, price: 79.10, monthly: false, optionPrices: { "no-dll": 133.70 }, eval: { target: 1000, maxDD: 500, dailyLoss: 300, maxContracts: { micros: 10 } }, funded: { payoutMin: 200 } },
        { size: "25k", capital: 25000, price: 153.30, monthly: false, optionPrices: { "no-dll": 257.60 }, eval: { target: 2000, maxDD: 1000, dailyLoss: 600, maxContracts: { micros: 20 } }, funded: { payoutMin: 400 } },
        { size: "50k", capital: 50000, price: 263.20, monthly: false, optionPrices: { "no-dll": 439.60 }, eval: { target: 3500, maxDD: 1500, dailyLoss: 900, maxContracts: { micros: 30 } }, funded: { payoutMin: 600 } },
      ],
    },
  ],
};
