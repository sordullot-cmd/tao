import type { FirmCatalog, PhaseRules } from "./types";

/**
 * FundedNext Futures — grille au 2026-11-30. La branche futures seulement :
 * les comptes CFD de FundedNext obéissent à d'autres règles et n'ont rien à
 * faire ici.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * La page officielle fundednext.com/futures embarque la fiche produit brute de
 * chaque taille (cible, drawdown, perte journalière, contrats, plafond de
 * retrait, partage, prix) : c'est la source des valeurs par taille. Le reste
 * (verrou du drawdown, jours de référence, matelas, échelle des plafonds,
 * règles générales) vient des articles du help center officiel
 * (helpfutures.fundednext.com), lus directement le même jour.
 *
 * Deux désaccords entre sources officielles, tranchés ainsi :
 * - Plafonds de retrait du Rapid : la fiche produit affiche 850 / 1 250 /
 *   2 500 $, le help center 600 / 1 000 / 2 000 $ aux retraits 1 à 3 puis les
 *   chiffres de la fiche aux retraits 4 et 5. La fiche ne montre donc que le
 *   haut de l'échelle ; `payoutMax` garde le plafond du premier retrait.
 * - L'article d'ensemble du Rapid annonce encore d'anciens prix (159,98 $…)
 *   et d'anciens plafonds (800 / 1 200 $) : écarté au profit de la fiche
 *   produit et des deux articles « All Rules » plus récents.
 *
 * ── Ce qui est volontairement absent ─────────────────────────────────────
 * - Legacy : encore documenté au help center, mais retiré de la vente (la
 *   page produit renvoie à l'accueil, qui ne propose plus que Flex, Rapid et
 *   Direct).
 * - Bolt et l'ancien Rapid : plus vendus depuis le 10 juillet 2026.
 * - FNL:006 : produit expérimental de la section « Labs », une seule taille ;
 *   un essai, pas une offre installée.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - `ddLockAt` = solde où le plancher se fige : capital + 100 $ pour les
 *   trois programmes. Le premier retrait le fige aussi d'office.
 * - `payoutBuffer` = matelas au-dessus du capital (niveau publié − capital).
 * - `payoutMax` = plafond du PREMIER retrait ; l'échelle est en note.
 * - `price` = prix du PREMIER achat avec le code habituel de la firme
 *   (FNFLEX, RAPID, FNDIRECT, affichés sans date de fin sur les pages
 *   produit), relevé au centre d'aide le 2026-11-24. Le Rapid 25k reste à
 *   79,99 $ : les 64,99 $ affichés fin novembre sont une remise du Black
 *   Friday. Aux achats suivants, la remise tombe vers −40 %.
 */

// Le drawdown EOD de FundedNext : recalculé à la clôture, mais une perte
// latente qui touche le plancher en séance fait tomber le compte.
const EOD_NOTE = "Le plancher se recalcule à la clôture mais s'applique en séance : une perte latente qui l'atteint fait tomber le compte.";

// Ce que les deux voies du Rapid partagent en évaluation.
const RAPID_EVAL: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "soft",
  consistencyPct: null,
  minDays: 1,
  notes: [
    EOD_NOTE,
    "La voie (Pro ou Daily) se choisit à l'achat et ne peut plus changer, ni en évaluation ni en financé.",
    "La perte journalière, quand il y en a une, suit le plus haut solde de clôture comme le drawdown.",
  ],
};

const RAPID_FUNDED: PhaseRules = {
  ddKind: "eod",
  dailyLossKind: "soft",
  payoutMin: 250,
  profitSplit: "90/10",
  notes: [
    "Au moins 500 $ de profit dans le cycle en cours avant toute demande.",
  ],
};

export const FUNDEDNEXT: FirmCatalog = {
  brand: "fundednext",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://fundednext.com/futures",
  families: {
    rapid: {
      name: "Rapid",
      short: "Réussite en 1 jour",
      tagline: "Réussite en 1 jour, sans consistance en évaluation ; voie Pro (retraits tous les 3 jours) ou Daily (retraits quotidiens avec matelas).",
    },
  },
  general: [
    "Toutes les positions doivent être fermées avant 15 h 10 (heure de Chicago) ; la clôture automatique s'en charge sinon, reprise à 17 h.",
    "Aucune position ne peut être conservée la nuit ni le week-end ; les jours de séance écourtée, fermer soi-même, la clôture automatique peut ne pas jouer.",
    "La haute fréquence est interdite ; les algorithmes sont admis mais surveillés et traités comme de la HFT s'ils en ont la cadence.",
    "La copie n'est permise que de ses propres trades, entre ses comptes FundedNext ou vers d'autres firmes au même nom ; signaux et trading de groupe sont interdits.",
    "Le hedging inversé et le hedging coordonné entre titulaires sont interdits, de même que le trading à moins de 2 % des limites de prix du CME.",
    "Micro-scalping (trades fermés en moins de 10 secondes) : à 40 % du profit du cycle, cette part est retirée du retrait, et la validation de l'évaluation est suspendue.",
    "Cinq comptes financés actifs au plus par foyer, dix ouverts par mois ; les évaluations sont limitées à 750 000 $ de capital cumulé.",
    "Un compte sans trade pendant 30 jours calendaires est clôturé (7 jours pour un compte Direct).",
    "Chaque compte financé est clôturé après son 5e retrait.",
    "Un retrait se demande en fin de journée, un jour sans trade ouvert : trader ce jour-là reporte la demande au lendemain.",
    "Paiement unique, sans abonnement ni frais d'activation ; le reset n'existe qu'en évaluation.",
    "Plateformes : Tradovate, NinjaTrader et TradingView (par Tradovate).",
  ],
  programs: [
    {
      id: "flex",
      name: "Flex",
      short: "Le moins cher",
      tagline: "Le moins cher, sans perte journalière ni matelas : consistance de 40 % en évaluation seulement, 95 % des gains.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: 40,
          notes: [
            EOD_NOTE,
            "Une journée au-delà de 40 % de la cible ne fait pas échouer : la cible remonte à cette journée ÷ 0,40.",
            "Aucun jour minimum publié, mais la consistance impose de fait au moins 3 jours.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: null,
          payoutDays: 5,
          payoutMin: 250,
          profitSplit: "95/5",
          payoutFrequency: "Après 5 jours de référence dans le cycle",
          notes: [
            "Au moins 500 $ de profit dans le cycle en cours avant toute demande.",
            "Chaque retrait est limité à 50 % du profit accumulé, dans la limite du plafond de la taille.",
            "Le premier retrait fige le plancher à capital + 100 $.",
          ],
        },
      },
      sizes: [
        { size: "50k", capital: 50000, price: 74.99, monthly: false, eval: { target: 2500, maxDD: 1500, ddLockAt: 50100, maxContracts: { minis: 3, micros: 30 } }, funded: { maxDD: 1500, ddLockAt: 50100, maxContracts: { minis: 3, micros: 30 }, qualifyingDayMin: 200, payoutMax: 1500 } },
        { size: "100k", capital: 100000, price: 144.99, monthly: false, eval: { target: 5000, maxDD: 2500, ddLockAt: 100100, maxContracts: { minis: 5, micros: 50 } }, funded: { maxDD: 2500, ddLockAt: 100100, maxContracts: { minis: 5, micros: 50 }, qualifyingDayMin: 200, payoutMax: 2500 } },
        { size: "150k", capital: 150000, price: 259.99, monthly: false, eval: { target: 8000, maxDD: 4000, ddLockAt: 150100, maxContracts: { minis: 8, micros: 80 } }, funded: { maxDD: 4000, ddLockAt: 150100, maxContracts: { minis: 8, micros: 80 }, qualifyingDayMin: 250, payoutMax: 4000 } },
      ],
    },
    {
      id: "rapid-pro",
      name: "Rapid — Pro",
      family: "rapid",
      variant: { track: "Pro" },
      /*
       * La perte journalière est une OPTION d'achat (qui baisse le prix de 20,
       * 40 ou 50 $). FundedNext vend la formule sans par défaut, mais
       * `expandOptions` part du programme AVEC : les montants sont donc
       * déclarés par taille, et la variante « rapid-pro-no-dll » les efface.
       */
      options: { dailyLoss: true },
      short: "Retraits tous les 3 jours",
      tagline: "Réussite en 1 jour, retraits tous les 3 jours sous consistance de 40 %, perte journalière en option.",
      common: {
        eval: {
          ...RAPID_EVAL,
          notes: [
            ...(RAPID_EVAL.notes ?? []),
            "Sans perte journalière par défaut ; l'option la pose sur les deux phases contre une remise de 20 $ (25k), 40 $ (50k) ou 50 $ (100k), et ne se retire plus ensuite.",
          ],
        },
        funded: {
          ...RAPID_FUNDED,
          consistencyPct: 40,
          payoutFrequency: "Tous les 3 jours",
          notes: [
            ...(RAPID_FUNDED.notes ?? []),
            "La consistance ne bloque que la demande de retrait, pas le trading : on continue jusqu'à ce que la meilleure journée retombe sous 40 % du total.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 79.99, monthly: false, eval: { target: 1500, maxDD: 1000, ddLockAt: 25100, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 } }, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 }, payoutMax: 600, notes: ["Plafond de 600 $ aux retraits 1 à 3, puis 850 $."] } },
        { size: "50k", capital: 50000, price: 149.99, monthly: false, eval: { target: 3000, maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 }, payoutMax: 1000, notes: ["Plafond de 1 000 $ aux retraits 1 à 3, puis 1 250 $."] } },
        { size: "100k", capital: 100000, price: 249.99, monthly: false, eval: { target: 5000, maxDD: 2500, ddLockAt: 100100, dailyLoss: 1250, maxContracts: { minis: 6, micros: 60 } }, funded: { maxDD: 2500, ddLockAt: 100100, dailyLoss: 1250, maxContracts: { minis: 6, micros: 60 }, payoutMax: 2000, notes: ["Plafond de 2 000 $ aux retraits 1 à 3, puis 2 500 $."] } },
      ],
    },
    {
      id: "rapid-daily",
      name: "Rapid — Daily",
      family: "rapid",
      // La perte journalière est imposée ici : le déclarer aligne la bascule
      // de l'onglet, où Pro sans perte journalière n'a pas d'équivalent Daily.
      variant: { track: "Daily", dailyLoss: true },
      short: "Retraits quotidiens",
      tagline: "Même évaluation que le Rapid Pro avec perte journalière imposée ; retraits quotidiens au-dessus d'un matelas, sans consistance.",
      common: {
        eval: RAPID_EVAL,
        funded: {
          ...RAPID_FUNDED,
          consistencyPct: null,
          payoutFrequency: "Chaque jour, dès que le solde de clôture atteint le matelas",
          notes: [
            ...(RAPID_FUNDED.notes ?? []),
            "Seul le profit au-dessus du matelas (capital + drawdown + 100 $) se retire ; le matelas reste sur le compte.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 79.99, monthly: false, eval: { target: 1500, maxDD: 1000, ddLockAt: 25100, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 } }, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 }, payoutMax: 600, payoutBuffer: 1100, notes: ["Plafond de 600 $ aux retraits 1 à 3, puis 850 $."] } },
        { size: "50k", capital: 50000, price: 149.99, monthly: false, eval: { target: 3000, maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 }, payoutMax: 1000, payoutBuffer: 2100, notes: ["Plafond de 1 000 $ aux retraits 1 à 3, puis 1 250 $."] } },
        { size: "100k", capital: 100000, price: 249.99, monthly: false, eval: { target: 5000, maxDD: 2500, ddLockAt: 100100, dailyLoss: 1250, maxContracts: { minis: 6, micros: 60 } }, funded: { maxDD: 2500, ddLockAt: 100100, dailyLoss: 1250, maxContracts: { minis: 6, micros: 60 }, payoutMax: 2000, payoutBuffer: 2600, notes: ["Plafond de 2 000 $ aux retraits 1 à 3, puis 2 500 $."] } },
      ],
    },
    {
      id: "direct",
      name: "Direct",
      short: "Sans évaluation",
      tagline: "Financé d'emblée, sans évaluation ni objectif de profit, sous une consistance perpétuelle de 20 %.",
      direct: true,
      common: {
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 20,
          profitSplit: "90/10",
          payoutFrequency: "Par cycle, dès que le matelas et la consistance sont tenus",
          notes: [
            EOD_NOTE,
            "Consistance « perpétuelle » : la meilleure journée JAMAIS réalisée sur le compte doit rester sous 20 % du profit du cycle en cours, d'un retrait à l'autre.",
            "Le premier retrait fige le plancher à capital + 100 $.",
            "Pas de reset ; le compte compte dans la limite des 5 comptes financés dès l'achat.",
            "Au moins un trade par semaine, sinon clôture pour inactivité au 7e jour calendaire.",
          ],
        },
      },
      sizes: [
        { size: "50k", capital: 50000, price: 144.99, monthly: false, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 3, micros: 30 }, payoutMin: 800, payoutMax: 1200, payoutBuffer: 2100 } },
        { size: "100k", capital: 100000, price: 309.99, monthly: false, funded: { maxDD: 3500, ddLockAt: 100100, dailyLoss: 2000, maxContracts: { minis: 6, micros: 60 }, payoutMin: 1500, payoutMax: 2000, payoutBuffer: 3600 } },
        { size: "150k", capital: 150000, price: 399.99, monthly: false, funded: { maxDD: 5000, ddLockAt: 150100, dailyLoss: 3000, maxContracts: { minis: 8, micros: 80 }, payoutMin: 2000, payoutMax: 2500, payoutBuffer: 5100 } },
      ],
    },
  ],
};
