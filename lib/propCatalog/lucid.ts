import type { FirmCatalog } from "./types";

/**
 * Lucid Trading — grille au 2026-11-29, lue article par article dans le help
 * center officiel (support.lucidtrading.com), datés d'août à octobre 2026.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - `ddLockAt` = niveau où le PLANCHER se fige : Lucid l'appelle « Locked MLL
 *   Balance » (capital + 100 $), atteint quand le solde dépasse l'« Initial
 *   Trail Balance » (capital + drawdown + 100 $).
 * - `payoutBuffer` = matelas au-dessus du capital (« Required Buffer
 *   Balance » − capital).
 * - `payoutMax` = plafond du PREMIER retrait quand il évolue ; échelle en note.
 * - Prix = grille embarquée par la page d'accueil officielle (relevée le
 *   2026-12-02), moins 30 % : le code VAULT que le site affiche lui-même,
 *   stable depuis août 2026. Paiement unique, activation gratuite. Le prix de
 *   base est celui AVEC perte journalière ; la retirer, ou prendre l'EOD sur
 *   LucidDaily, coûte plus cher (`optionPrices`, remisés eux aussi).
 * - Toutes les pertes journalières Lucid sont « soft » : la séance est coupée,
 *   le compte ne tombe que sur le drawdown.
 *
 * LucidMaxx (sur invitation, passage direct en live) et LucidBlack (legacy)
 * ne s'achètent pas : ils sont volontairement absents.
 */

export const LUCID: FirmCatalog = {
  brand: "lucid",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://support.lucidtrading.com/en/",
  general: [
    "Toutes les positions doivent être fermées à 16 h 45 (heure de New York), du lundi au vendredi ; Lucid les clôture d'office, sans faire échouer le compte.",
    "Les jours fériés à horaires réduits, il faut être à plat avant la fermeture du marché ; reprise à 18 h du dimanche au jeudi.",
    "Le trading des annonces est permis sur LucidPro, LucidFlex et LucidDirect ; il est interdit sur LucidDaily (voir le programme).",
    "Les systèmes automatisés et les copieurs de trades sont autorisés, le trader restant responsable de leurs erreurs.",
    "La haute fréquence (des centaines d'ordres en quelques minutes) est interdite : avertissement, puis retrait des profits et fermeture.",
    "Microscalping : un compte est examiné si plus de 50 % des profits viennent de trades tenus 5 secondes ou moins.",
    "Hedging interdit entre comptes, y compris sur des produits corrélés (ES contre NQ) ; dans un même compte, des positions opposées sur des contrats différents restent permises.",
    "Jusqu'à 10 évaluations actives par foyer, 5 comptes financés tous programmes confondus, et 10 comptes au total.",
    "Un compte sans au moins 1 $ de gain ou de perte nette en 30 jours calendaires est considéré abandonné et supprimé.",
    "Aucun frais d'activation pour passer en financé ; évaluations payées une fois, sans abonnement.",
  ],
  programs: [
    {
      id: "flex",
      name: "LucidFlex",
      options: { dailyLoss: true },
      short: "Financé sans consistance",
      tagline: "Évaluation à 40 % de consistance, financé sans consistance ni matelas, perte journalière au choix.",
      common: {
        eval: {
          ddKind: "eod",
          consistencyPct: 40,
          minDays: 3,
          notes: [
            "Option payante « 50 % » à l'achat : consistance portée à 50 % et validation possible en 2 jours.",
            "Perte journalière au choix à l'achat (évaluation moins chère avec) ; son montant n'est pas publié dans l'article LucidFlex.",
            "Pas de limite de temps pour réussir.",
          ],
        },
        funded: {
          ddKind: "eod",
          consistencyPct: null,
          payoutDays: 5,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "Tous les 5 jours atteignant le gain minimum, avec un cycle en profit net",
          notes: [
            "Pas de matelas à conserver ; chaque retrait est limité à 50 % du profit, dans la limite du plafond de la taille, qui n'augmente pas.",
            "Le plancher se fige aussi à capital + 100 $ dès la première demande de retrait.",
            "Cinq retraits au maximum, puis passage en live.",
            "Avec la perte journalière activée, les retraits peuvent se demander en séance (« On Demand ») ; sans elle, en fin de journée.",
            "Scaling : les contrats autorisés montent par paliers de profit, recalculés à chaque clôture.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 53.20, monthly: false, optionPrices: { "no-dll": 67.90 }, eval: { target: 1250, maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 2, micros: 20 } }, funded: { maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 2, micros: 20 }, qualifyingDayMin: 100, payoutMax: 1000, notes: ["Paliers : 1 mini jusqu'à 999 $ de profit, 2 au-delà."] } },
        { size: "50k", capital: 50000, price: 88.90, monthly: false, optionPrices: { "no-dll": 123.90 }, eval: { target: 3000, maxDD: 2000, ddLockAt: 50100, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, maxContracts: { minis: 4, micros: 40 }, qualifyingDayMin: 150, payoutMax: 2000, notes: ["Paliers : 2 minis jusqu'à 999 $, 3 jusqu'à 1 999 $, 4 au-delà."] } },
        { size: "100k", capital: 100000, price: 150.50, monthly: false, optionPrices: { "no-dll": 195.30 }, eval: { target: 6000, maxDD: 3000, ddLockAt: 100100, maxContracts: { minis: 6, micros: 60 } }, funded: { maxDD: 3000, ddLockAt: 100100, maxContracts: { minis: 6, micros: 60 }, qualifyingDayMin: 200, payoutMax: 2500, notes: ["Paliers : 3 minis jusqu'à 999 $, 4 jusqu'à 1 999 $, 5 jusqu'à 2 999 $, 6 au-delà."] } },
        { size: "150k", capital: 150000, price: 226.10, monthly: false, optionPrices: { "no-dll": 265.30 }, eval: { target: 9000, maxDD: 4500, ddLockAt: 150100, maxContracts: { minis: 10, micros: 100 } }, funded: { maxDD: 4500, ddLockAt: 150100, maxContracts: { minis: 10, micros: 100 }, qualifyingDayMin: 250, payoutMax: 3000, notes: ["Paliers : 4 minis jusqu'à 999 $, 5 jusqu'à 1 999 $, 6 jusqu'à 2 999 $, 8 jusqu'à 4 499 $, 10 au-delà."] } },
      ],
    },
    {
      id: "pro",
      name: "LucidPro",
      options: { dailyLoss: true },
      short: "Évaluation en un jour",
      tagline: "Évaluation en un jour sans consistance, financé à consistance de 40 % avec matelas, taille pleine d'emblée.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "soft",
          minDays: 1,
          // L'article consistance dit qu'elle ne s'applique « qu'au stade
          // financé » : aucune en évaluation.
          consistencyPct: null,
          notes: ["Pas de limite de temps pour réussir."],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 40,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "N'importe quel jour une fois l'objectif de cycle, la consistance et le matelas atteints",
          notes: [
            "Pas de scaling : taille maximale dès le premier jour.",
            "La consistance porte sur le profit du cycle et repart de zéro à chaque retrait.",
            "Perte journalière optionnelle à l'achat ; au-dessus de l'Initial Trail Balance, elle devient 60 % du plus haut profit de clôture et ne redescend jamais.",
            "Comptes achetés ou réinitialisés avant le 28/11/2025 : consistance de 35 % et 100 % des 10 000 premiers $.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 81.20, monthly: false, optionPrices: { "no-dll": 95.90 }, eval: { target: 1250, maxDD: 1000, ddLockAt: 25100, dailyLoss: null, maxContracts: { minis: 2, micros: 20 } }, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: null, maxContracts: { minis: 2, micros: 20 }, payoutMax: 1000, payoutBuffer: 1100, notes: ["Objectif de profit par cycle : 250 $.", "Plafond de 1 000 $ au 1er retrait, puis 1 500 $.", "L'article financé cite une perte journalière fixe optionnelle de 600 $, celui dédié à la perte journalière n'en mentionne aucune en 25k."] } },
        { size: "50k", capital: 50000, price: 126, monthly: false, optionPrices: { "no-dll": 156.10 }, eval: { target: 3000, maxDD: 2000, ddLockAt: 50100, dailyLoss: 1200, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1200, maxContracts: { minis: 4, micros: 40 }, payoutMax: 2000, payoutBuffer: 2100, notes: ["Objectif de profit par cycle : 500 $.", "Plafond de 2 000 $ au 1er retrait, puis 2 500 $."] } },
        { size: "100k", capital: 100000, price: 190.40, monthly: false, optionPrices: { "no-dll": 225.40 }, eval: { target: 6000, maxDD: 3000, ddLockAt: 100100, dailyLoss: 1800, maxContracts: { minis: 6, micros: 60 } }, funded: { maxDD: 3000, ddLockAt: 100100, dailyLoss: 1800, maxContracts: { minis: 6, micros: 60 }, payoutMax: 2500, payoutBuffer: 3100, notes: ["Objectif de profit par cycle : 750 $.", "Plafond de 2 500 $ au 1er retrait, puis 3 000 $."] } },
        { size: "150k", capital: 150000, price: 255.50, monthly: false, optionPrices: { "no-dll": 300.30 }, eval: { target: 9000, maxDD: 4500, ddLockAt: 150100, dailyLoss: 2700, maxContracts: { minis: 10, micros: 100 } }, funded: { maxDD: 4500, ddLockAt: 150100, dailyLoss: 2700, maxContracts: { minis: 10, micros: 100 }, payoutMax: 3000, payoutBuffer: 4600, notes: ["Objectif de profit par cycle : 1 000 $.", "Plafond de 3 000 $ au 1er retrait, puis 3 500 $."] } },
      ],
    },
    {
      id: "daily",
      name: "LucidDaily",
      options: { dd: ["eod"], dailyLoss: true },
      short: "Retraits quotidiens",
      tagline: "Évaluation à 50 % de consistance, financé à retraits quotidiens sans plafond au-dessus du matelas, news interdites.",
      common: {
        eval: {
          // Drawdown intraday par défaut (évaluation moins chère) ; l'EOD est
          // une option payante à l'achat.
          ddKind: "intraday",
          dailyLossKind: "soft",
          consistencyPct: 50,
          notes: [
            "Drawdown EOD disponible en option payante à l'achat, valable aussi pour le financé.",
            "Perte journalière fixe au choix à l'achat (activée ou non pour les deux phases) ; elle ne suit pas le drawdown.",
            "Pas de limite de temps pour réussir.",
          ],
        },
        funded: {
          ddKind: "intraday",
          dailyLossKind: "soft",
          consistencyPct: null,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "Chaque jour, dès que le solde dépasse le matelas et que le profit depuis le dernier retrait est positif",
          notes: [
            "Montant maximal d'un retrait : tout le profit au-dessus du matelas.",
            "Trader une annonce américaine à fort impact est une faute éliminatoire : être à plat de 1 minute avant à 1 minute après.",
            "Avec la perte journalière activée, plusieurs retraits par séance sont possibles.",
            "Atteindre le profit journalier maximal de la taille fait passer automatiquement le compte en live.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 50.40, monthly: false, optionPrices: { "no-dll": 65.10, "eod": 60.20, "eod-no-dll": 80.50 }, eval: { target: 1250, maxDD: 1000, ddLockAt: 25100, dailyLoss: 600, maxContracts: { minis: 2, micros: 20 } }, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: 600, maxContracts: { minis: 2, micros: 20 }, payoutBuffer: 1100, notes: ["Passage en live à 6 000 $ de profit journalier."] } },
        { size: "50k", capital: 50000, price: 65.80, monthly: false, optionPrices: { "no-dll": 90.30, "eod": 85.40, "eod-no-dll": 115.50 }, eval: { target: 3000, maxDD: 2000, ddLockAt: 50100, dailyLoss: 1200, maxContracts: { minis: 4, micros: 40 } }, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1200, maxContracts: { minis: 4, micros: 40 }, payoutBuffer: 2100, notes: ["Passage en live à 8 000 $ de profit journalier."] } },
        { size: "100k", capital: 100000, price: 110.60, monthly: false, optionPrices: { "no-dll": 150.50, "eod": 140, "eod-no-dll": 180.60 }, eval: { target: 6000, maxDD: 3000, ddLockAt: 100100, dailyLoss: 1800, maxContracts: { minis: 6, micros: 60 } }, funded: { maxDD: 3000, ddLockAt: 100100, dailyLoss: 1800, maxContracts: { minis: 6, micros: 60 }, payoutBuffer: 3100, notes: ["Passage en live à 10 000 $ de profit journalier."] } },
        { size: "150k", capital: 150000, price: 160.30, monthly: false, optionPrices: { "no-dll": 210, "eod": 200.20, "eod-no-dll": 250.60 }, eval: { target: 9000, maxDD: 4500, ddLockAt: 150100, dailyLoss: 2700, maxContracts: { minis: 10, micros: 100 } }, funded: { maxDD: 4500, ddLockAt: 150100, dailyLoss: 2700, maxContracts: { minis: 10, micros: 100 }, payoutBuffer: 4600, notes: ["Passage en live à 12 000 $ de profit journalier."] } },
      ],
    },
    {
      id: "direct",
      name: "LucidDirect",
      short: "Sans évaluation",
      tagline: "Financé d'emblée, sans évaluation : objectifs de profit et consistance de 20 % pour chaque retrait.",
      direct: true,
      common: {
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 20,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "N'importe quel jour une fois l'objectif de profit et la consistance atteints",
          notes: [
            "Pas de scaling : taille maximale dès le premier jour.",
            "Objectif de profit et consistance repartent de zéro après chaque retrait.",
            "Au-dessus de l'Initial Trail Balance, la perte journalière devient 60 % du plus haut profit de clôture et ne redescend jamais.",
          ],
        },
      },
      sizes: [
        { size: "25k", capital: 25000, price: 230.30, monthly: false, funded: { maxDD: 1000, ddLockAt: 25100, dailyLoss: null, maxContracts: { minis: 2, micros: 20 }, payoutMax: 1000, notes: ["Objectif de profit : 1 500 $ avant le 1er retrait, 1 250 $ ensuite.", "Plafond de 1 000 $ à chaque retrait."] } },
        { size: "50k", capital: 50000, price: 360.50, monthly: false, funded: { maxDD: 2000, ddLockAt: 50100, dailyLoss: 1200, maxContracts: { minis: 4, micros: 40 }, payoutMax: 2000, notes: ["Objectif de profit : 3 000 $ avant le 1er retrait, 2 500 $ ensuite.", "Plafond de 2 000 $ aux retraits 1 à 3, puis 2 500 $ aux retraits 4 et 5."] } },
        { size: "100k", capital: 100000, price: 490, monthly: false, funded: { maxDD: 3500, ddLockAt: 100100, dailyLoss: 2100, maxContracts: { minis: 6, micros: 60 }, payoutMax: 2500, notes: ["Objectif de profit : 6 000 $ avant le 1er retrait, 3 500 $ ensuite.", "Plafond de 2 500 $ aux retraits 1 à 3, puis 3 000 $ aux retraits 4 et 5."] } },
        { size: "150k", capital: 150000, price: 585.20, monthly: false, funded: { maxDD: 5000, ddLockAt: 150100, dailyLoss: 3000, maxContracts: { minis: 10, micros: 100 }, payoutMax: 3000, notes: ["Objectif de profit : 9 000 $ avant le 1er retrait, 4 500 $ ensuite.", "Plafond de 3 000 $ aux retraits 1 à 3, puis 3 500 $ aux retraits 4 et 5."] } },
      ],
    },
  ],
};
