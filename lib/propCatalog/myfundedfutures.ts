import type { FirmCatalog } from "./types";

/**
 * MyFundedFutures (MFFU) — grille relue le 2026-11-29 sur myfundedfutures.com
 * (pages /plans/*) et surtout sur le help center officiel
 * (help.myfundedfutures.com), dont les fiches « A Comprehensive Look » par
 * taille sont plus précises et plus cohérentes que les pages de vente : ces
 * dernières mélangent par endroits EOD et intraday, ou affichent deux jeux de
 * limites de contrats. En cas de conflit, on suit le help center et on le dit.
 *
 * Programmes vendus : Signature (ex-Studio), Builder, Rapid (intraday en
 * financé), Rapid EOD, Pro (refondu le 23 novembre 2026) et sa variante
 * Pro One Day. Paiement unique, sans activation, pour tous.
 *
 * Prix : le prix de référence affiché moins 40 %, la remise du code CLUB de
 * la bannière officielle (sans date de fin, au même niveau depuis septembre
 * 2026). Deux exceptions, moins sûres :
 * - Signature : le prix remisé que la page d'accueil affiche elle-même
 *   (−50 % sur 125 / 233 / 467 $), sans code ni date annoncés ;
 * - Pro One Day : 379 $ moins 40 %, d'un seul relevé (saveonpropfirms,
 *   décembre 2026) ; d'autres le décrivent comme une option du Pro.
 *
 * Plancher : le compte financé démarre à un solde AFFICHÉ de 0 $ et le plancher
 * se bloque à +100 $. Ramené au capital nominal du catalogue, cela donne
 * `ddLockAt` = capital + 100.
 */
export const MYFUNDEDFUTURES: FirmCatalog = {
  brand: "myfundedfutures",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://help.myfundedfutures.com/en/",
  families: {
    rapid: { name: "Rapid", short: "Retraits quotidiens", tagline: "Retraits quotidiens à 90/10 ; drawdown du financé en séance ou à la clôture." },
  },
  general: [
    "Séance de 18 h 00 à 16 h 10 (heure de New York) ; toute position encore ouverte est fermée automatiquement à 16 h 10 les jours normaux, aucune position ne passe la nuit.",
    "Les jours fériés, la liquidation automatique n'a pas lieu à la clôture anticipée : c'est au trader de fermer, sous peine de perdre le compte.",
    "News de tier 1 : autorisées en évaluation et sur Builder, interdites en Sim Funded Rapid et Pro (être à plat, sans ordre, de 2 minutes avant à 2 minutes après).",
    "Algos et automatisation permis s'ils sont réglés par le trader lui-même et n'exploitent pas les fills du simulateur ; le haute fréquence est interdit.",
    "Copier les trades d'un autre trader, ou partager l'appareil d'un autre trader, est interdit.",
    "Hedging interdit sous toutes ses formes, y compris en coordination avec d'autres comptes.",
    "Interdit d'empiler des ordres limites au même prix ou de profiter de fills irréalistes sur des contrats ou des heures illiquides.",
    "Jusqu'à 10 évaluations actives à la fois.",
    "Sim Funded : 5 comptes actifs au maximum en 25k/50k (avec des plafonds par programme), ramenés à 3 au total dès qu'un compte 100k ou 150k est détenu.",
    "Un compte financé sans aucun trade pendant 7 jours calendaires est fermé.",
    "Aucun frais d'activation et paiement unique, sans renouvellement, sur tous les programmes.",
  ],
  programs: [
    {
      id: "signature",
      name: "Signature",
      short: "Petits comptes micros",
      tagline: "Petits comptes en micros, drawdown statique, retrait à tout moment.",
      common: {
        eval: {
          ddKind: "static",
          dailyLoss: null,
          consistencyPct: null,
          // Jours minimum : la page de vente dit 1, le help center « aucun » —
          // champ laissé vide.
        },
        funded: {
          ddKind: "static",
          dailyLoss: null,
          consistencyPct: null,
          payoutBuffer: 0,
          profitSplit: "80/20 en Sim Funded, 90/10 en Live",
          payoutFrequency: "à tout moment, positions fermées",
          notes: [
            "Le plancher est fixé à l'ouverture et ne bouge jamais ; le Sim Funded démarre à un solde affiché de 0 $.",
            "Un seul compte Signature actif par trader.",
            "Passage en Live possible après 5 retraits approuvés ou 5 000 $ demandés ; le Live démarre à 40 % du total demandé (2 000 $ au plus), drawdown EOD bloqué à +100 $.",
          ],
        },
      },
      // Prix non retenus : 75/140/280 $ au help center, 125/233/467 $ barrés
      // sur la page de vente.
      sizes: [
        {
          size: "5k", capital: 5000, price: 62.50, monthly: false, activationFee: 0,
          eval: { target: 500, maxDD: 250, maxContracts: { minis: 0, micros: 5 } },
          funded: { maxDD: 250, maxContracts: { minis: 0, micros: 5 }, payoutMin: 100, notes: ["Profit journalier plafonné à 2 500 $ en Sim Funded."] },
        },
        {
          size: "10k", capital: 10000, price: 116.50, monthly: false, activationFee: 0,
          eval: { target: 1000, maxDD: 500, maxContracts: { minis: 0, micros: 10 } },
          funded: { maxDD: 500, maxContracts: { minis: 0, micros: 10 }, payoutMin: 250, notes: ["Profit journalier plafonné à 5 000 $ en Sim Funded."] },
        },
        {
          size: "20k", capital: 20000, price: 233.50, monthly: false, activationFee: 0,
          eval: { target: 2000, maxDD: 1000, maxContracts: { minis: 0, micros: 20 } },
          funded: { maxDD: 1000, maxContracts: { minis: 0, micros: 20 }, payoutMin: 250, notes: ["Profit journalier plafonné à 10 000 $ en Sim Funded."] },
        },
      ],
    },
    {
      id: "builder",
      name: "Builder",
      short: "Puis passage en Live",
      tagline: "Évaluation en 1 jour avec perte journalière souple, 5 retraits simulés puis passage en Live.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "soft",
          minDays: 1,
          consistencyPct: null,
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 50,
          payoutDays: 2,
          profitSplit: "80/20",
          payoutFrequency: "demande possible 48 h après le premier trade, puis par cycle d'au moins 2 jours de trading",
          notes: [
            "La consistance de 50 % se mesure sur le cycle de retrait et repart à zéro après chaque retrait approuvé.",
            "Premier retrait : le profit net doit dépasser le buffer du montant minimum ; ensuite, ce même montant depuis le dernier retrait.",
            "5 retraits simulés au maximum, puis passage en Live (80/20, retraits quotidiens dès 250 $, un seul compte Live).",
            "Une perte du compte Live entraîne 21 jours sans Sim Funded, sans évaluation ni reset.",
            "Toutes les positions doivent être fermées avant la fin de séance, sinon la plateforme les ferme.",
          ],
        },
      },
      sizes: [
        {
          size: "25k", capital: 25000, price: 63, monthly: false, activationFee: 0,
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25100, dailyLoss: 600, maxContracts: { minis: 2, micros: 20 } },
          funded: {
            maxDD: 1000, ddLockAt: 25100, dailyLoss: 600, maxContracts: { minis: 2, micros: 20 },
            payoutMin: 250, payoutMax: 1000, payoutBuffer: 1100,
            notes: ["Jusqu'à 2 comptes Builder 25k en Sim Funded par trader."],
          },
        },
        {
          size: "50k", capital: 50000, price: 92, monthly: false, activationFee: 0,
          eval: {
            target: 3000, maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 },
            notes: ["Option à l'achat (125 $) : drawdown réduit à 1 500 $, seule différence avec la version par défaut."],
          },
          funded: {
            maxDD: 2000, ddLockAt: 50100, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 },
            payoutMin: 500, payoutMax: 2000, payoutBuffer: 2100,
            notes: [
              "Avec l'option drawdown 1 500 $, le buffer descend à 1 600 $.",
              "Un seul compte Builder 50k en Sim Funded par trader.",
            ],
          },
        },
        {
          size: "100k", capital: 100000, price: 169, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100100, dailyLoss: 1750, maxContracts: { minis: 6, micros: 60 } },
          funded: {
            maxDD: 3000, ddLockAt: 100100, dailyLoss: 1750, maxContracts: { minis: 6, micros: 60 },
            payoutMin: 1000, payoutMax: 3000, payoutBuffer: 3100,
            notes: ["En Live, la taille tombe à 3 minis / 30 micros."],
          },
        },
        {
          size: "150k", capital: 150000, price: 239, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150100, dailyLoss: 2500, maxContracts: { minis: 9, micros: 90 } },
          funded: {
            maxDD: 4500, ddLockAt: 150100, dailyLoss: 2500, maxContracts: { minis: 9, micros: 90 },
            payoutMin: 1500, payoutBuffer: 4600,
            notes: [
              "Plafond de retrait par cycle non retenu : 4 500 $ selon le help center, 3 500 $ selon la page de vente.",
              "En Live, la taille tombe à 4 minis / 40 micros.",
            ],
          },
        },
      ],
    },
    {
      id: "rapid",
      name: "Rapid",
      family: "rapid",
      // Le drawdown du FINANCÉ : c'est lui que l'option change.
      variant: { dd: "intraday" },
      short: "Retraits quotidiens",
      tagline: "Retraits quotidiens à 90/10, mais drawdown intraday en financé.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          minDays: 2,
          consistencyPct: 50,
        },
        funded: {
          // Le help center est net : EOD en évaluation, intraday trailing en
          // Sim Funded (sur le plus haut d'équité, gains latents compris).
          ddKind: "intraday",
          dailyLoss: null,
          consistencyPct: null,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "quotidienne, toutes les 24 h ; premier retrait 24 h après le premier trade",
          notes: [
            "News de tier 1 interdites en Sim Funded.",
            "Aucun plafond de retrait n'est publié.",
            "Jusqu'à 3 comptes Rapid 25k et 3 Rapid 50k en Sim Funded.",
          ],
        },
      },
      // Prix par taille non publiés (seul un « à partir de » est affiché).
      sizes: [
        {
          size: "25k", capital: 25000, price: 87, monthly: false, activationFee: 0,
          // Seule la fiche 25k écrit le blocage du plancher en évaluation.
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 3, micros: 30 } },
          funded: { maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 3, micros: 30 }, payoutBuffer: 1100 },
        },
        {
          size: "50k", capital: 50000, price: 125, monthly: false, activationFee: 0,
          eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 5, micros: 50 } },
          funded: { maxDD: 2000, ddLockAt: 50100, maxContracts: { minis: 5, micros: 50 }, payoutBuffer: 2100 },
        },
        {
          size: "100k", capital: 100000, price: 214, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, maxContracts: { minis: 8, micros: 80 } },
          funded: { maxDD: 3000, ddLockAt: 100100, maxContracts: { minis: 8, micros: 80 }, payoutBuffer: 3100 },
        },
        {
          size: "150k", capital: 150000, price: 278, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, maxContracts: { minis: 10, micros: 100 } },
          funded: { maxDD: 4500, ddLockAt: 150100, maxContracts: { minis: 10, micros: 100 }, payoutBuffer: 4600 },
        },
      ],
    },
    {
      id: "rapid-eod",
      name: "Rapid EOD",
      family: "rapid",
      variant: { dd: "eod" },
      short: "Quotidien, drawdown EOD",
      tagline: "Les retraits quotidiens de Rapid avec un drawdown de fin de journée, en 25k et 50k.",
      common: {
        eval: {
          ddKind: "eod",
          // Version par défaut ; une variante « avec DLL » existe (voir notes).
          dailyLoss: null,
          minDays: 4,
          consistencyPct: 30,
          notes: [
            "Variante « avec DLL » choisie à l'achat, sans retour possible : perte journalière souple de 500 $ (25k) ou 1 000 $ (50k), remise à zéro à 18 h ET, dans les deux phases.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: null,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "quotidienne",
          notes: [
            "Aucun plafond par retrait.",
            "News de tier 1 interdites en Sim Funded.",
            "Variante « avec DLL » : perte journalière souple de 500 $ (25k) ou 1 000 $ (50k).",
          ],
        },
      },
      sizes: [
        {
          size: "25k", capital: 25000, price: 97, monthly: false, activationFee: 0,
          eval: { target: 1500, maxDD: 1000, maxContracts: { minis: 2, micros: 20 } },
          funded: {
            maxDD: 1000, ddLockAt: 25100, maxContracts: { minis: 2, micros: 20 }, payoutBuffer: 1100,
            notes: ["Après le premier retrait, 250 $ de profit net depuis le dernier retrait sont exigés pour en demander un autre."],
          },
        },
        {
          size: "50k", capital: 50000, price: 165, monthly: false, activationFee: 0,
          // La page de vente affiche 3/30 et 4/40 ; le help center dit 3/30.
          eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 3, micros: 30 } },
          funded: {
            maxDD: 2000, ddLockAt: 50100, maxContracts: { minis: 3, micros: 30 }, payoutBuffer: 2100,
            notes: ["Après le premier retrait, 500 $ de profit net depuis le dernier retrait sont exigés pour en demander un autre."],
          },
        },
      ],
    },
    {
      id: "pro",
      name: "Pro",
      short: "Retraits bimensuels",
      tagline: "Retraits bimensuels jusqu'à 100 000 $ par trader, plancher figé après le premier retrait.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          minDays: 2,
          consistencyPct: 50,
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: null,
          payoutMin: 1000,
          profitSplit: "80/20",
          payoutFrequency: "premier retrait 14 jours calendaires après le premier trade, buffer dégagé ; ensuite toutes les deux semaines",
          notes: [
            "Le plancher suit les plus hauts de fin de journée jusqu'au premier retrait approuvé, puis se fige définitivement à capital + 100 $.",
            "Plafond de 100 000 $ de retraits simulés par trader ; au-delà, les gains sont perdus et le compte part en revue pour le Live.",
            "Pas de nombre minimum de jours en financé.",
            "News de tier 1 interdites en Sim Funded.",
            "Un seul Sim Funded Pro actif par taille (50k, 100k et 150k peuvent coexister).",
            "Grille refondue le 23 novembre 2026 : les comptes achetés avant gardent l'ancien drawdown statique.",
          ],
        },
      },
      sizes: [
        {
          size: "50k", capital: 50000, price: 159, monthly: false, activationFee: 0,
          eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 3, micros: 30 } },
          // Micros en financé : le help center écrit « 3 minis / 3 micros »
          // (6/6, 9/9 pour les autres tailles), probable coquille — non retenu.
          funded: { maxDD: 2000, maxContracts: { minis: 3 }, payoutBuffer: 2100 },
        },
        {
          size: "100k", capital: 100000, price: 241, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, maxContracts: { minis: 6, micros: 60 } },
          funded: { maxDD: 3000, maxContracts: { minis: 6 }, payoutBuffer: 3100 },
        },
        {
          size: "150k", capital: 150000, price: 334, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, maxContracts: { minis: 9, micros: 90 } },
          funded: { maxDD: 4500, maxContracts: { minis: 9 }, payoutBuffer: 4600 },
        },
      ],
    },
    {
      // Variante décrite dans la fiche « Redesigned Pro Plan » du help center
      // mais absente de la page de vente /plans/pro : à reconfirmer.
      id: "pro-one-day",
      name: "Pro One Day",
      short: "Évaluation en un jour",
      tagline: "Évaluation Pro passable en un jour, sans consistance, cible plus haute.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          minDays: 1,
          consistencyPct: null,
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: null,
          payoutMin: 1000,
          profitSplit: "80/20",
          payoutFrequency: "premier retrait 14 jours calendaires après le premier trade, buffer dégagé ; ensuite toutes les deux semaines",
          notes: [
            "Une fois financé, le compte suit les règles du Pro 50k.",
            "Le plancher se fige définitivement à 50 100 $ après le premier retrait approuvé.",
          ],
        },
      },
      sizes: [
        {
          size: "50k", capital: 50000, price: 227, monthly: false, activationFee: 0,
          eval: { target: 4000, maxDD: 2000, maxContracts: { minis: 3, micros: 30 } },
          funded: { maxDD: 2000, maxContracts: { minis: 3 }, payoutBuffer: 2100 },
        },
      ],
    },
  ],
};
