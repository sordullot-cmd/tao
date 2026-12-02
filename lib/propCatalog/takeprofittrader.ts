import type { FirmCatalog, PhaseRules, ProgramSize } from "./types";

/**
 * Take Profit Trader — grille au 2026-11-30, celle des trois formules
 * Intraday, Classic et EOD vendues depuis le 23 novembre 2026.
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Le site et le help center refusent les lecteurs automatisés en HTML, mais
 * l'API publique du help center (Zendesk, /api/v2/help_center) rend les
 * articles officiels en entier : tout ce qui suit en sort, sans site tiers.
 * Articles lus : « Classic vs. EOD vs. Intraday », les trois fiches « Plan
 * Overview & Specifications », « Daily Loss Limit (DLL) », « Rule 3 » et
 * « Rule 5 », « PRO Account Rules », « PRO Account Profit Split & Withdrawal
 * Rules », « PRO+ Account Rules », « Rules for Multiple Accounts », « Trade
 * Copier Policy », « Choosing Your Platform » (mis à jour du 23 au
 * 28 novembre 2026).
 *
 * Les comptes achetés avant le 23 novembre 2026 (« Legacy » : 75k et 100k,
 * 25k à 1 500 $ de drawdown) gardent leurs anciennes règles ; ils ne sont
 * plus en vente et restent dehors.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - Phase financée = le compte PRO (simulé, 80/20). Le PRO+ (marché réel,
 *   90/10) n'est pas un achat : la firme y promeut à sa discrétion, d'où sa
 *   place en note plutôt qu'en phase.
 * - `ddLockAt` = capital de départ : le plancher cesse de monter quand il
 *   l'atteint, en Test comme en PRO, quelle que soit la formule.
 * - `payoutBuffer` = matelas au-dessus du capital ; il vaut le drawdown.
 * - `price` = abonnement MENSUEL du Test, remise du code NOFEE40 (−40 %)
 *   appliquée ; ce code offre aussi les 130 $ d'activation du PRO.
 * - Les trois formules partagent cibles, drawdowns et contrats : seuls le
 *   type de drawdown, la perte journalière, le plafond de gain journalier du
 *   PRO et le prix changent. D'où une famille à trois voies plutôt que trois
 *   onglets qui se ressembleraient trait pour trait.
 */

// Ce que le Test impose à toutes les formules.
const TEST: PhaseRules = {
  minDays: 3,
  consistencyPct: 50,
  notes: [
    "Pas de limite de temps : le Test est un abonnement mensuel qui court jusqu'à la réussite, puis s'arrête de lui-même.",
    "Dépasser 50 % de consistance ne fait pas échouer le Test : l'objectif monte jusqu'à plus de deux fois la meilleure journée.",
  ],
};

// Ce que le PRO garde d'une formule à l'autre.
const PRO: PhaseRules = {
  consistencyPct: null,
  profitSplit: "80/20 en PRO, 90/10 en PRO+",
  payoutFrequency: "Chaque jour dès le premier jour, au-dessus du matelas",
  notes: [
    "Aucun jour gagnant minimum, aucune fenêtre de retrait et aucun plafond par retrait.",
    "Matelas égal au drawdown : seul le profit au-delà se retire ; à la clôture du compte, 50 % du matelas restent retirables.",
    "Pas de scaling : la taille de position du Test vaut dès le premier jour.",
    "Le passage en PRO+ (marché réel, 90/10, sans matelas ni plafond de gain journalier) se fait sur invitation, sans seuil publié.",
    "Au moins un jour tradé par mois civil pour garder le compte actif.",
  ],
};

// La perte journalière de la formule EOD, identique dans les deux phases.
const EOD_DLL: Record<string, number> = { "25k": 500, "50k": 1000, "150k": 2500 };
const DLL_NOTE =
  "Perte journalière (latents et commissions compris) : séance coupée si le solde reste au-dessus du capital de départ, compte perdu s'il est dessous — donc perte sèche tant qu'aucun profit n'est engrangé.";

/**
 * Tailles communes : seuls le prix, le reset et la perte journalière
 * dépendent de la formule. `withDll` faux = `dailyLoss: null`, la firme
 * n'en imposant pas (et non « inconnue »).
 */
function sizes(prices: [number, number, number], withDll: boolean): ProgramSize[] {
  const base = [
    { size: "25k", capital: 25000, target: 1500, maxDD: 1000, minis: 3 },
    { size: "50k", capital: 50000, target: 3000, maxDD: 2000, minis: 6 },
    { size: "150k", capital: 150000, target: 9000, maxDD: 4500, minis: 12 },
  ];
  return base.map((b, i) => {
    const dailyLoss = withDll ? EOD_DLL[b.size] : null;
    const maxContracts = { minis: b.minis, micros: b.minis * 10 };
    return {
      size: b.size,
      capital: b.capital,
      price: prices[i],
      monthly: true,
      // Offerte par le code NOFEE40, comme le reste des prix de la grille.
      activationFee: 0,
      eval: { target: b.target, maxDD: b.maxDD, ddLockAt: b.capital, dailyLoss, maxContracts },
      funded: { maxDD: b.maxDD, ddLockAt: b.capital, dailyLoss, maxContracts, payoutBuffer: b.maxDD },
    };
  });
}

export const TAKEPROFITTRADER: FirmCatalog = {
  brand: "takeprofittrader",
  verifiedAt: "2026-11-30",
  sourceUrl: "https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40739474201501-Classic-vs-EOD-vs-Intraday-Which-Plan-Is-Right-for-You",
  families: {
    test: {
      name: "Test + PRO",
      short: "Retraits dès le jour 1",
      tagline: "Test en 3 jours minimum à 50 % de consistance, puis PRO à retraits quotidiens dès le premier jour ; Intraday, Classic ou EOD selon le drawdown voulu.",
    },
  },
  general: [
    "Aucune position la nuit : la journée va de 18 h à 17 h (heure de New York) et tout est clôturé d'office à 16 h 55 ; un produit qui ferme plus tôt doit être soldé avant sa propre clôture.",
    "En PRO et PRO+, être à plat et sans ordre de 1 minute avant à 1 minute après le FOMC, le NFP et le CPI ; le Test n'y est pas soumis.",
    "Positions opposées interdites sur un même produit ou un produit lié (ES / MES, NQ / MNQ…), y compris d'un compte à l'autre : liquidation et profit du jour perdu.",
    "Aucun robot ni algorithme : chaque ordre est passé à la main.",
    "Copie de trades permise seulement entre ses propres comptes, avec un copieur agréé (Tradesyncer, TradeCopia, Replikanto édition conformité, outils natifs des plateformes…).",
    "Toute position encore ouverte quand le marché touche sa limite de variation journalière fait perdre le compte.",
    "Cinq comptes financés actifs au plus (PRO et PRO+ confondus), dix Tests réussis activés par période de 30 jours ; Tests illimités.",
    "Commissions en Test et PRO : 4,50 $ l'aller-retour par contrat, 1,50 $ par micro.",
    "Plateforme libre selon le flux choisi : CQG (Tradovate, NinjaTrader, TradingView) ou Rithmic (R|Trader, Quantower, MotiveWave, ATAS, Bookmap…).",
  ],
  programs: [
    {
      id: "intraday",
      name: "Intraday",
      family: "test",
      variant: { track: "Intraday" },
      short: "Le moins cher",
      tagline: "Le moins cher : drawdown intraday à toutes les étapes, sans perte journalière, gain journalier du PRO plafonné à 10 000 $.",
      common: {
        eval: { ...TEST, ddKind: "intraday" },
        funded: {
          ...PRO,
          ddKind: "intraday",
          notes: [...(PRO.notes ?? []), "Gain plafonné à 10 000 $ par jour en PRO : positions fermées et séance suspendue jusqu'au lendemain ; ce n'est pas un plafond de retrait."],
        },
      },
      sizes: sizes([66, 90, 216], false),
    },
    {
      id: "classic",
      name: "Classic",
      family: "test",
      variant: { track: "Classic" },
      short: "Formule historique",
      tagline: "La formule historique : drawdown de fin de journée en Test et PRO+, intraday en PRO, sans perte journalière.",
      common: {
        eval: { ...TEST, ddKind: "eod" },
        funded: {
          ...PRO,
          ddKind: "intraday",
          notes: [
            ...(PRO.notes ?? []),
            "Le drawdown passe de fin de journée à intraday en entrant en PRO, puis redevient de fin de journée en PRO+.",
            "Gain plafonné à 10 000 $ par jour en PRO : positions fermées et séance suspendue jusqu'au lendemain ; ce n'est pas un plafond de retrait.",
          ],
        },
      },
      sizes: sizes([90, 102, 279], false),
    },
    {
      id: "eod",
      name: "EOD",
      family: "test",
      variant: { track: "EOD" },
      short: "Fin de journée partout",
      tagline: "Drawdown de fin de journée partout, en échange d'une perte journalière et d'un gain journalier du PRO plafonné à 5 000 $.",
      common: {
        eval: { ...TEST, ddKind: "eod", dailyLossKind: "hard", notes: [...(TEST.notes ?? []), DLL_NOTE] },
        funded: {
          ...PRO,
          ddKind: "eod",
          dailyLossKind: "hard",
          notes: [
            ...(PRO.notes ?? []),
            DLL_NOTE,
            "Gain plafonné à 5 000 $ par jour en PRO : positions fermées et séance suspendue jusqu'au lendemain ; ce n'est pas un plafond de retrait.",
          ],
        },
      },
      sizes: sizes([96, 125.40, 299.40], true),
    },
  ],
};
