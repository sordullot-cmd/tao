import type { FirmCatalog } from "./types";

/**
 * TradeDay — grille relue le 2026-11-29 sur tradeday.com (cartes de prix) et
 * le help center officiel (tradeday.freshdesk.com).
 *
 * Trois produits sont vendus, en quatre tailles chacun : Quick Pay Intraday,
 * Quick Pay EOD et Fast Pass EOD. Le type de drawdown de la carte ne vaut que
 * pour l'ÉVALUATION : en Funded Sim, Quick Pay passe toujours en intraday,
 * même acheté en EOD (article « rules for Funded Sim and Funded Live »).
 * C'est pour cela que les deux Quick Pay partagent le même `common.funded`.
 *
 * Prix : le prix public barré moins 50 %, le niveau des codes d'affiliés
 * hors grosse promo (DGT, TDNEW). SALE60 (−60 %) est la promo de fin
 * d'année, écartée. Paiement unique : la page
 * « How it works » dit « No subscription required - one-time fee only », même
 * si un vieil article parle encore d'abonnement mensuel.
 *
 * Plancher trailing : l'article « maximum drawdown rule » dit qu'il suit le
 * compte « jusqu'à atteindre le solde de départ » (exemple : 100k, plancher
 * figé à 100 000 $ quand le solde touche 103 000 $). D'où `ddLockAt` = capital,
 * et non capital + 100 comme ailleurs. L'article est générique : on l'applique
 * aux deux phases faute de règle contraire.
 */
export const TRADEDAY: FirmCatalog = {
  brand: "tradeday",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://www.tradeday.com/#pricing",
  families: {
    "quick-pay": { name: "Quick Pay", short: "Retrait dès le jour 1", tagline: "Retrait possible dès le premier jour financé ; drawdown de l'évaluation au choix." },
  },
  general: [
    "Seule règle éliminatoire : ne jamais toucher le drawdown maximum ; il n'y a pas de perte journalière maximale.",
    "Interdit de trader les publications économiques de tier 1 (FOMC, CPI, NFP…) : aucune position ni ordre de 2 minutes avant à 2 minutes après, les positions ouvertes sont liquidées automatiquement.",
    "Toutes les positions doivent être fermées 10 minutes avant la clôture du produit ; la liquidation automatique n'a lieu qu'à 15 h 50 CT, c'est au trader de connaître la clôture de son produit.",
    "Une position peut passer la nuit, mais doit être fermée avant la clôture de la séance suivante ; un financé qui garde une position à la clôture reçoit un avertissement.",
    "Un écart accidentel aux horaires, au tier 1 ou à la limite de contrats ne fait pas échouer le compte ; l'abus répété le fait perdre et les gains concernés sont retenus.",
    "Les financés ne peuvent pas trader à moins de 2 % d'une limite de prix (price limit), sous peine de perdre le compte.",
    "Bots ou systèmes automatiques achetés à un tiers interdits, de même que plusieurs traders utilisant le même bot.",
    "Plus de 200 trades par jour et le scalping haute fréquence automatisé sont interdits.",
    "Hedging interdit, y compris en positions opposées sur le même produit entre deux comptes.",
    "VPN ou VPS pour masquer sa localisation interdits ; pas de multi-comptes sous d'autres identités.",
    "Jusqu'à 10 comptes à la fois, dont 5 Funded Sim et 5 Funded Live au maximum, tous chez un seul broker.",
    "Le copy trading est autorisé pour copier ses trades depuis un compte personnel tenu ailleurs.",
    "Aucun frais d'activation en financé ; un Funded Live paie les données de marché professionnelles (156 $ par mois et par bourse).",
    "Un Funded Sim devient Funded Live à la 5e demande de retrait (ou plus tôt à la discrétion de TradeDay), avec un partage 90/10.",
    "Perdre un Funded Live impose 3 mois d'attente avant de reprendre une évaluation.",
  ],
  programs: [
    {
      id: "quick-pay-intraday",
      name: "Quick Pay Intraday",
      family: "quick-pay",
      // Le choix ne porte que sur l'évaluation : le financé est intraday dans
      // les deux cas.
      variant: { dd: "intraday" },
      short: "Retrait dès le jour 1",
      tagline: "Drawdown intraday dès l'évaluation, retrait possible dès le premier jour financé.",
      common: {
        eval: {
          ddKind: "intraday",
          dailyLoss: null,
          minDays: 5,
          consistencyPct: 30,
        },
        funded: {
          ddKind: "intraday",
          dailyLoss: null,
          consistencyPct: null,
          payoutDays: 1,
          payoutMin: 250,
          payoutBuffer: 0,
          profitSplit: "50/50 sous 4 000 $ de profit net sur le compte, 80/20 au-delà ; 90/10 en Funded Live",
          payoutFrequency: "dès le premier jour, traité en général sous 24 h",
          notes: [
            "Le drawdown se calcule sur le profit brut : il continue de suivre même après un retrait.",
            "Un retrait qui fait repasser le profit sous 4 000 $ est partagé 80/20 pour la part au-dessus du seuil et 50/50 pour le reste.",
            "Aucun plafond de retrait par cycle n'est publié.",
          ],
        },
      },
      sizes: [
        {
          size: "25k", capital: 25000, price: 49.50, monthly: false, activationFee: 0,
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25000, maxContracts: { minis: 2, micros: 20 } },
          funded: { maxDD: 1000, ddLockAt: 25000, maxContracts: { minis: 2, micros: 20 } },
        },
        {
          size: "50k", capital: 50000, price: 62, monthly: false, activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: { maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
        },
        {
          size: "100k", capital: 100000, price: 124, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 50 } },
          funded: { maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 50 } },
        },
        {
          size: "150k", capital: 150000, price: 199, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 50 } },
          funded: { maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 50 } },
        },
      ],
    },
    {
      id: "quick-pay-eod",
      name: "Quick Pay EOD",
      family: "quick-pay",
      variant: { dd: "eod" },
      short: "Éval en drawdown EOD",
      tagline: "Même produit que Quick Pay Intraday, mais drawdown de fin de journée pendant l'évaluation.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          minDays: 5,
          consistencyPct: 30,
        },
        funded: {
          // Le piège du produit : l'EOD s'arrête à l'évaluation.
          ddKind: "intraday",
          dailyLoss: null,
          consistencyPct: null,
          payoutDays: 1,
          payoutMin: 250,
          payoutBuffer: 0,
          profitSplit: "50/50 sous 4 000 $ de profit net sur le compte, 80/20 au-delà ; 90/10 en Funded Live",
          payoutFrequency: "dès le premier jour, traité en général sous 24 h",
          notes: [
            "En Funded Sim, le drawdown passe en intraday quel que soit celui de l'évaluation.",
            "Le drawdown se calcule sur le profit brut : il continue de suivre même après un retrait.",
            "Aucun plafond de retrait par cycle n'est publié.",
          ],
        },
      },
      sizes: [
        {
          size: "25k", capital: 25000, price: 62, monthly: false, activationFee: 0,
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25000, maxContracts: { minis: 2, micros: 20 } },
          funded: { maxDD: 1000, ddLockAt: 25000, maxContracts: { minis: 2, micros: 20 } },
        },
        {
          size: "50k", capital: 50000, price: 87, monthly: false, activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: { maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
        },
        {
          size: "100k", capital: 100000, price: 149, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 50 } },
          funded: { maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 50 } },
        },
        {
          size: "150k", capital: 150000, price: 220, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 50 } },
          funded: { maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 50 } },
        },
      ],
    },
    {
      id: "fast-pass-eod",
      name: "Fast Pass",
      short: "Évaluation en 3 jours",
      tagline: "Évaluation en 3 jours, drawdown EOD conservé en financé, partage 80/20 d'emblée.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          // La carte de prix dit 3 jours ; « How it works » dit « no minimum ».
          // L'article du help center consacré aux règles confirme 3 jours.
          minDays: 3,
          consistencyPct: 45,
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: 45,
          payoutDays: 5,
          payoutMin: 250,
          profitSplit: "80/20 en Funded Sim, 90/10 en Funded Live",
          notes: [
            "Taille de départ réduite en financé, puis +1 contrat par tranche de 2 000 $ de profit à la clôture.",
            "Aucune fréquence de retrait fixe n'est publiée ; TradeDay dit seulement que les demandes sont traitées aussi vite qu'en Quick Pay.",
          ],
        },
      },
      sizes: [
        {
          size: "25k", capital: 25000, price: 86.50, monthly: false, activationFee: 0,
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25000, maxContracts: { minis: 2, micros: 20 } },
          funded: {
            maxDD: 1000, ddLockAt: 25000,
            // 1 contrat au départ, plafonné à 2 minis après paliers.
            maxContracts: { minis: 1, micros: 10 },
            qualifyingDayMin: 100, payoutMax: 750,
            notes: ["Le palier de +1 contrat par 2 000 $ s'arrête à 2 minis sur ce compte."],
          },
        },
        {
          size: "50k", capital: 50000, price: 124, monthly: false, activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: { maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 2, micros: 20 }, qualifyingDayMin: 150, payoutMax: 1500 },
        },
        {
          size: "100k", capital: 100000, price: 249, monthly: false, activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 50 } },
          funded: { maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 3, micros: 30 }, qualifyingDayMin: 200, payoutMax: 1875 },
        },
        {
          size: "150k", capital: 150000, price: 362.50, monthly: false, activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 50 } },
          funded: { maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 4, micros: 40 }, qualifyingDayMin: 250, payoutMax: 2250 },
        },
      ],
    },
  ],
};
