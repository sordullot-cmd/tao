import type { FirmCatalog } from "./types";

/**
 * Topstep — grille relue le 2026-11-29 sur le centre d'aide officiel
 * (help.topstep.com : Trading Combine Parameters, Express Funded Account
 * Parameters, Payout Policy, Maximum Loss Limit, Pricing, Topstep Labs).
 *
 * La phase « financée » décrite ici est l'Express Funded Account (XFA), le
 * compte simulé qui suit la Combine. Le Live Funded Account (LFA) vient
 * ensuite, sur invitation de l'équipe Risque : il n'a pas d'entrée propre dans
 * le schéma et n'apparaît qu'en notes.
 *
 * L'XFA démarre à un solde de 0 $ (la taille n'est que le pouvoir d'achat) ;
 * pour rester comparable, le plancher est exprimé ici comme sur la Combine :
 * `ddLockAt` = capital correspond au « MLL bloqué à 0 $ » de Topstep.
 *
 * Les programmes Labs (combines statiques, Freedom, Daily Payouts+) sont des
 * « drops » expérimentaux, mais la page Labs les dit achetables à tout moment :
 * on les inclut. Les Challenges à gain fixe (Starter, 1,5K, 3K, 6K, 9K…)
 * sont écartés : ils se ferment après un paiement forfaitaire et n'ont pas de
 * compte financé au sens du schéma.
 */
export const TOPSTEP: FirmCatalog = {
  brand: "topstep",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://help.topstep.com/en/articles/8284197-trading-combine-parameters",
  families: {
    "daily-payouts": { name: "Daily Payouts+", short: "Retraits quotidiens", tagline: "Retraits quotidiens possibles en XFA, drawdown EOD ou fixe au choix." },
  },
  general: [
    "Toutes les positions doivent être fermées à 15 h 10 (heure de Chicago) chaque jour de semaine ; l'aplatissement commence dès 15 h 08. Ni overnight ni week-end : c'est un programme de day trading.",
    "Produits : contrats à terme du CME Group (indices, devises, énergie, métaux, taux, agricoles, micros crypto MBT/MET) ; pas de forex au comptant.",
    "Interdit de tenir une position à moins de 2 % de la limite de variation (price limit) d'un produit.",
    "Annonces : il est interdit d'entrer volontairement sa taille maximale juste avant une publication majeure programmée ; certains produits ont des plafonds réduits autour des annonces de niveau 1 (article « Risk Adjustments »).",
    "Couverture entre comptes interdite (positions opposées sur le même instrument ou un instrument corrélé, ex. MES/ES) en Combine, XFA et LFA ; les récidives mènent à la fermeture sans paiement.",
    "Le copy trading n'est pas interdit en soi, mais le trader reste responsable des positions opposées qu'un copieur créerait.",
    "Logiciels, IA, systèmes ultra-rapides ou saisie de masse sont interdits dès qu'ils procurent un avantage déloyal ou exploitent les remplissages simulés.",
    "Interdits aussi : l'empilement de comptes (griller un compte puis recommencer sur un autre), le trading pour le compte d'autrui, le trading coordonné et l'usage d'un VPN ou proxy.",
    "Au plus 5 XFA actifs à la fois (Combines classiques et Labs confondus) ; un titulaire de LFA ou de compte Pro ne peut plus activer d'XFA.",
    "Un XFA sans activité pendant plus de 30 jours peut être fermé.",
    "Le Daily Loss Limit est une coupure de séance (positions aplaties, reprise à 17 h, heure de Chicago) et non une violation ; le MLL, lui, est une limite dure qui compte le latent.",
    "Retraits demandables du dimanche 17 h au vendredi 17 h (heure de Chicago), hors jours fériés ; minimum 125 $.",
    "Après l'XFA, le Live Funded Account permet des retraits de 50 % du solde sans plafond, puis des retraits quotidiens après 30 jours gagnants (150 $ et plus) en LFA.",
  ],
  programs: [
    {
      id: "combine",
      name: "Trading Combine",
      options: { dailyLoss: true },
      short: "L'évaluation classique",
      tagline: "L'évaluation classique, drawdown trailing de fin de journée, abonnement mensuel.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "soft",
          minDays: 2,
          // Topstep ne mesure pas la meilleure journée contre le profit total
          // mais contre la CIBLE (55 % de la cible) : c'est proche une fois la
          // cible atteinte, d'où la valeur, mais la nuance est dans les notes.
          consistencyPct: 55,
          notes: [
            "Consistance : la meilleure journée doit rester sous 55 % de la cible de profit ; la dépasser n'élimine pas, elle relève la cible.",
            "Le Daily Loss Limit est optionnel, choisi à l'achat et figé ensuite ; il suit le compte en XFA. Sans lui, pas de limite journalière.",
            "Pas de limite de temps pour réussir.",
            "Le MLL se met à jour en fin de journée mais est surveillé en temps réel ; il se bloque définitivement au solde de départ.",
            "Deux formules : standard (frais d'activation de 149 $ à l'XFA) ou sans frais d'activation, plus chère par mois (95 / 149 / 229 $) ; le choix est définitif.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: null,
          payoutDays: 5,
          qualifyingDayMin: 150,
          payoutMin: 125,
          profitSplit: "90/10",
          payoutFrequency: "Tous les 5 jours gagnants de 150 $ et plus (voie standard) ; tous les 3 jours tradés sous consistance 40 % (voie consistance)",
          notes: [
            "Deux voies de retrait, choisies une fois pour toutes : standard (5 jours gagnants de 150 $+, plafonds ci-dessous) ou consistance (3 jours tradés, meilleur jour ≤ 40 % du profit net, plafonds plus élevés).",
            "Chaque retrait est limité à 50 % du solde, dans la limite du plafond de la taille.",
            "Après le premier retrait, le MLL passe définitivement à 0 $ : le compte se ferme si le solde y retombe.",
            "Le nombre de jours et le calcul de consistance repartent de zéro après chaque retrait.",
            "Plafonds doublés (offre limitée) pour les Combines achetées avec Daily Loss Limit depuis le 2 juin.",
            "Plan de scaling : la taille autorisée dépend du solde ; les paliers par taille ne sont pas publiés dans l'article de paramètres.",
            "Back2Funded : jusqu'à 2 réactivations payantes après une perte de MLL (599 / 699 / 829 $).",
            "Les clients inscrits au nouveau tableau de bord avant le 12 janvier 2026 gardent 100 % de leurs 10 000 premiers dollars de gains.",
          ],
        },
      },
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 49,
          monthly: true,
          activationFee: 149,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, dailyLoss: 1000, maxContracts: { minis: 5, micros: 50 } },
          funded: {
            maxDD: 2000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            maxContracts: { minis: 5, micros: 50 },
            payoutMax: 2000,
            notes: ["Plafond voie consistance : 3 000 $ (avec DLL à l'achat : 4 000 $ standard, 6 000 $ consistance)."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 99,
          monthly: true,
          activationFee: 149,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, dailyLoss: 2000, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 3000,
            ddLockAt: 100000,
            dailyLoss: 2000,
            maxContracts: { minis: 10, micros: 100 },
            payoutMax: 3000,
            notes: ["Plafond voie consistance : 4 000 $ (avec DLL à l'achat : 6 000 $ standard, 8 000 $ consistance)."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 199,
          monthly: true,
          activationFee: 149,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, dailyLoss: 3000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 4500,
            ddLockAt: 150000,
            dailyLoss: 3000,
            maxContracts: { minis: 15, micros: 150 },
            payoutMax: 5000,
            notes: ["Plafond voie consistance : 6 000 $ (avec DLL à l'achat : 10 000 $ standard, 12 000 $ consistance)."],
          },
        },
      ],
    },
    {
      id: "static",
      name: "Static Drawdown Combine (Labs)",
      // Un Combine à drawdown fixe : même onglet que le Trading Combine, la
      // différence se lit sur la bascule de drawdown. Sa limite journalière est
      // obligatoire, d'où `dailyLoss: true` sans option.
      family: "combine",
      variant: { dd: "static", dailyLoss: true },
      short: "Drawdown fixe",
      tagline: "Drawdown fixe qui ne suit jamais le solde, paiement unique, limite journalière obligatoire.",
      common: {
        eval: {
          ddKind: "static",
          dailyLossKind: "soft",
          consistencyPct: 55,
          notes: [
            "Consistance : la meilleure journée doit rester sous 55 % de la cible de profit.",
            "Daily Loss Limit obligatoire.",
            "Compte valable 90 jours ; fermé après 30 jours sans trade.",
            "Programme Labs : jusqu'à 5 achats par trader (la page dit tantôt « par trader », tantôt « par mois »).",
          ],
        },
        funded: {
          ddKind: "static",
          dailyLossKind: "soft",
          profitSplit: "90/10",
          notes: [
            "Voie standard (sans consistance) ou voie consistance (40 %), avec le même plafond de retrait par demande.",
            "Le MLL statique passe à 0 $ après le premier retrait.",
          ],
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 75,
          monthly: false,
          activationFee: 0,
          eval: { target: 2000, maxDD: 1000, dailyLoss: 500, maxContracts: { minis: 2, micros: 20 } },
          funded: {
            maxDD: 1000,
            dailyLoss: 500,
            maxContracts: { minis: 2, micros: 20 },
            payoutMax: 4000,
            notes: ["Pas de scaling : 2 minis disponibles d'emblée."],
          },
        },
        {
          size: "50k",
          capital: 50000,
          price: 149,
          monthly: false,
          activationFee: 0,
          eval: { target: 4000, maxDD: 2000, dailyLoss: 1000, maxContracts: { minis: 4, micros: 40 } },
          funded: {
            maxDD: 2000,
            dailyLoss: 1000,
            maxContracts: { minis: 4, micros: 40 },
            payoutMax: 8000,
            notes: ["Scaling par paliers 2 / 3 / 4 contrats."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 199,
          monthly: false,
          activationFee: 0,
          eval: { target: 8000, maxDD: 4000, dailyLoss: 2000, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 4000,
            dailyLoss: 2000,
            maxContracts: { minis: 10, micros: 100 },
            payoutMax: 10000,
            notes: ["Scaling par paliers 3 / 4 / 5 / 10 contrats."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 279,
          monthly: false,
          activationFee: 0,
          eval: { target: 12000, maxDD: 6000, dailyLoss: 3000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 6000,
            dailyLoss: 3000,
            maxContracts: { minis: 15, micros: 150 },
            payoutMax: 12000,
            notes: ["Scaling par paliers 3 / 4 / 5 / 10 / 15 contrats."],
          },
        },
      ],
    },
    {
      id: "freedom",
      name: "Freedom 250K",
      short: "Grand compte 250K",
      tagline: "Grand compte à paiement unique, voie de retrait standard seulement.",
      sizes: [
        {
          size: "250k",
          capital: 250000,
          price: 499,
          monthly: false,
          activationFee: 0,
          eval: {
            target: 15000,
            maxDD: 10000,
            dailyLoss: 5000,
            dailyLossKind: "soft",
            consistencyPct: 55,
            maxContracts: { minis: 25, micros: 250 },
            notes: [
              // La page Labs ne qualifie pas le MLL de ce programme (statique
              // ou trailing), contrairement aux combines « Static » : ddKind absent.
              "Type de MLL non précisé par la page Labs.",
              "Daily Loss Limit obligatoire ; consistance mesurée contre la cible (55 %).",
              "Compte valable 90 jours ; fermé après 30 jours sans trade.",
            ],
          },
          funded: {
            maxDD: 10000,
            dailyLoss: 5000,
            dailyLossKind: "soft",
            maxContracts: { minis: 25, micros: 250 },
            payoutMax: 25000,
            profitSplit: "90/10",
            notes: [
              "Voie de retrait standard uniquement.",
              "Le MLL passe à 0 $ après le premier retrait.",
              "Scaling de 3 contrats (solde sous 1 500 $) à 25 contrats (au-delà de 8 000 $).",
              "En LFA, la taille du compte est la moyenne des XFA éligibles.",
            ],
          },
        },
      ],
    },
    {
      id: "daily-payouts-eod",
      name: "Daily Payouts+ Combine — EOD (Labs)",
      family: "daily-payouts",
      variant: { dd: "eod" },
      short: "Retraits quotidiens",
      tagline: "Retraits quotidiens possibles en XFA, drawdown trailing de fin de journée.",
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 119,
          monthly: false,
          activationFee: 0,
          eval: {
            target: 3000,
            maxDD: 2000,
            ddKind: "eod",
            dailyLoss: 1000,
            dailyLossKind: "soft",
            consistencyPct: 55,
            maxContracts: { minis: 5, micros: 50 },
            notes: [
              "Daily Loss Limit obligatoire ; compte valable 90 jours, fermé après 30 jours sans trade.",
              "5 comptes au total par trader, versions EOD et statique confondues, sans renouvellement quand un compte se ferme.",
            ],
          },
          funded: {
            maxDD: 2000,
            ddKind: "eod",
            dailyLoss: 1000,
            dailyLossKind: "soft",
            consistencyPct: null,
            maxContracts: { minis: 5, micros: 50 },
            profitSplit: "90/10",
            payoutFrequency: "Au choix à chaque demande : un retrait par jour (voie quotidienne) ou tous les 5 jours gagnants",
            notes: [
              "Voie quotidienne : matelas de 2 000 $ de profit exigé, retrait de 250 $ à 1 500 $, un par jour de bourse ; en prendre un fixe le MLL à 0 $.",
              "Voie 5 jours gagnants : 5 jours de 150 $ et plus depuis le dernier retrait, jusqu'à 50 % du solde, 4 000 $ au plus.",
              "Tout retrait remet à zéro le compte des 5 jours gagnants ; les gains du jour sont figés à 16 h (heure de Chicago).",
              "Scaling identique à celui de l'XFA 50k standard.",
            ],
          },
        },
      ],
    },
    {
      id: "daily-payouts-static",
      name: "Daily Payouts+ Combine — Static (Labs)",
      family: "daily-payouts",
      variant: { dd: "static" },
      short: "Quotidien, drawdown fixe",
      tagline: "Retraits quotidiens possibles en XFA, drawdown fixe.",
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 149,
          monthly: false,
          activationFee: 0,
          eval: {
            target: 4000,
            maxDD: 2000,
            ddKind: "static",
            dailyLoss: 1000,
            dailyLossKind: "soft",
            consistencyPct: 55,
            maxContracts: { minis: 5, micros: 50 },
            notes: [
              "Daily Loss Limit obligatoire ; compte valable 90 jours, fermé après 30 jours sans trade.",
              "5 comptes au total par trader, versions EOD et statique confondues, sans renouvellement quand un compte se ferme.",
            ],
          },
          funded: {
            maxDD: 2000,
            ddKind: "static",
            dailyLoss: 1000,
            dailyLossKind: "soft",
            consistencyPct: null,
            maxContracts: { minis: 5, micros: 50 },
            profitSplit: "90/10",
            payoutFrequency: "Au choix à chaque demande : un retrait par jour (voie quotidienne) ou tous les 5 jours gagnants",
            notes: [
              "Voie quotidienne : matelas de 2 000 $ de profit exigé, retrait de 250 $ à 1 500 $, un par jour de bourse ; en prendre un fixe le MLL à 0 $.",
              "Voie 5 jours gagnants : 5 jours de 150 $ et plus depuis le dernier retrait, jusqu'à 50 % du solde, 8 000 $ au plus.",
              "Tout retrait remet à zéro le compte des 5 jours gagnants ; les gains du jour sont figés à 16 h (heure de Chicago).",
              "Scaling identique à celui de l'XFA 50k standard.",
            ],
          },
        },
      ],
    },
  ],
};
