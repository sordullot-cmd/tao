import type { FirmCatalog, PhaseRules, PropProgram } from "./types";

/**
 * Apex Trader Funding — grille « Apex 4.0 » (produits vendus depuis le
 * 1er mars 2026), réduite à ses deux formules : EOD et intraday.
 *
 * Chaque formule existe en deux prix : avec frais d'activation du PA (à
 * payer à la réussite), ou « No Activation Fee » (évaluation plus chère,
 * activation offerte). Mêmes règles : c'est une bascule de l'onglet, pas un
 * onglet de plus (`withActivationTwin`, en bas du fichier). L'Instant Sim
 * Funding et le retour temporaire des comptes Legacy restent absents : offres
 * à durée limitée. Un compte rattaché à une clé disparue retombe sur le
 * barème générique (`findProgram` rend null).
 *
 * ── D'où viennent les chiffres ───────────────────────────────────────────
 * Le help center officiel (apextraderfunding.com/help-center) est derrière un
 * mur anti-robots : il n'a pas pu être lu directement. Les valeurs d'ÉVALUATION
 * (cible, drawdown, perte journalière, contrats, prix) sortent du configurateur
 * de la page d'accueil officielle, qui embarque la fiche produit brute. Les
 * règles du PA (paliers, safety net, plafonds de retrait) ont été recoupées
 * entre les extraits du help center remontés par la recherche et deux sites
 * tiers concordants (copilink.com vérifié le 2026-11-04, tradervana.com le
 * 2026-11-12). Ce qui n'apparaissait qu'à un seul endroit est resté dehors.
 *
 * ── Conventions de lecture ───────────────────────────────────────────────
 * - `payoutBuffer` = matelas AU-DESSUS du capital (safety net − capital).
 * - `payoutMax` = plafond du PREMIER retrait ; l'échelle complète est en note,
 *   le schéma n'ayant qu'un seul plafond.
 * - `maxContracts` du PA = plafond du dernier palier de scaling ; le compte
 *   démarre plus bas (détail en note). 10 micros comptent pour 1 mini.
 * - Prix = prix catalogue du configurateur, −50 % appliqué : le prix qu'on
 *   paie avec les coupons courants (il en passe de plus forts, jusqu'à −90 %,
 *   qui ne durent que quelques jours).
 * - Frais d'activation du PA = ceux du configurateur (Tradovate), relevés le
 *   2026-12-02. Les coupons ne s'y appliquent pas : ils restent pleins.
 */

// Règles d'évaluation partagées par EOD et intraday : la page d'accueil
// annonce « ONE DAY TO PASS » et « NO Eval consistency rules ».
const EVAL_BASE: PhaseRules = {
  minDays: 1,
  consistencyPct: null,
  notes: [
    "La perte journalière (quand il y en a une) coupe la séance sans faire échouer l'évaluation.",
  ],
};

// Règles de PA communes aux PA issus des évaluations EOD et intraday.
const PA_BASE: PhaseRules = {
  consistencyPct: 50,
  payoutDays: 5,
  payoutMin: 500,
  profitSplit: "100 %",
  payoutFrequency: "Après 5 jours qualifiants depuis le dernier retrait approuvé (au plus une fois par semaine)",
  dailyLossKind: "soft",
  notes: [
    "La consistance de 50 % se mesure sur le profit depuis le dernier retrait approuvé, et se remet à zéro à chaque retrait.",
    "Six retraits au maximum par PA.",
    "Le safety net (drawdown + 100 $) reste exigé pendant toute la vie du PA, pas seulement aux premiers retraits.",
    "Contrats et perte journalière suivent des paliers recalculés chaque jour d'après le solde de clôture de la veille ; le palier peut redescendre.",
    "Les jours qualifiants n'ont pas besoin d'être consécutifs.",
  ],
};

const APEX_BASE: FirmCatalog = {
  brand: "apex",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://apextraderfunding.com/help-center/",
  general: [
    "Toutes les positions doivent être fermées avant 16 h 59 (heure de New York) ; certains marchés ferment plus tôt, reprise à 18 h.",
    "Aucune position ne peut être conservée la nuit ni le week-end.",
    "Le trading des annonces économiques est permis dans une stratégie normale ; les stratégies qui jouent les deux côtés d'une annonce sont interdites.",
    "Le trading entièrement automatisé (bots, algorithmes, haute fréquence) est interdit.",
    "La copie de trades entre ses propres PA est permise si elle va dans le même sens ; copier un autre trader est interdit.",
    "Le hedging est interdit, y compris entre produits corrélés et entre comptes.",
    "Jusqu'à 20 Performance Accounts (PA) actifs par foyer.",
    "Un PA doit enregistrer au moins 2 jours de trading à 50 $ de profit net ou plus sur toute période glissante de 30 jours, sinon il est clôturé pour inactivité.",
    "Plateformes Tradovate, Rithmic ou WealthCharts, fixées à l'achat.",
    "Les comptes achetés avant le 1er mars 2026 (« Legacy ») gardent leurs anciennes règles ; on peut détenir un mélange de comptes Legacy et nouveaux.",
  ],
  programs: [
    {
      id: "eod",
      name: "EOD",
      // Deux onglets et non une famille à bascule : réunis, Apex n'avait plus
      // qu'un onglet, seul dans sa barre — on y lisait une firme sans choix.
      short: "Drawdown à la clôture",
      tagline: "Drawdown calculé à la clôture, perte journalière souple ; avec ou sans frais d'activation du PA.",
      common: {
        eval: {
          ...EVAL_BASE,
          ddKind: "eod",
          dailyLossKind: "soft",
          notes: [
            ...(EVAL_BASE.notes ?? []),
            "Le plancher est recalculé à la clôture mais appliqué en séance, pertes latentes comprises.",
          ],
        },
        funded: {
          ...PA_BASE,
          ddKind: "eod",
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 245,
          monthly: false,
          eval: { target: 1500, maxDD: 1000, dailyLoss: 500, maxContracts: { minis: 4, micros: 40 } },
          funded: {
            maxDD: 1000,
            dailyLoss: 500,
            maxContracts: { minis: 2, micros: 20 },
            qualifyingDayMin: 100,
            payoutMax: 1000,
            payoutBuffer: 1100,
            notes: [
              "Paliers : 1 contrat de 0 à 999 $ de profit, 2 de 1 000 à 1 999 $, 2 au-delà avec une perte journalière portée à 1 250 $.",
              "Plafond de 1 000 $ pour chacun des 6 retraits.",
            ],
          },
        },
        {
          size: "50k",
          capital: 50000,
          price: 299.50,
          monthly: false,
          eval: { target: 3000, maxDD: 2000, dailyLoss: 1000, maxContracts: { minis: 6, micros: 60 } },
          funded: {
            maxDD: 2000,
            dailyLoss: 1000,
            maxContracts: { minis: 4, micros: 40 },
            qualifyingDayMin: 250,
            payoutMax: 1500,
            payoutBuffer: 2100,
            notes: [
              "Paliers : 2 contrats de 0 à 1 499 $ de profit, 3 de 1 500 à 2 999 $, 4 de 3 000 à 5 999 $ (perte journalière 2 000 $), 4 au-delà (perte journalière 3 000 $).",
              "Plafonds des retraits 1 à 6 : 1 500, 1 500, 2 000, 2 500, 2 500, 3 000 $.",
            ],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 595,
          monthly: false,
          eval: { target: 6000, maxDD: 3000, dailyLoss: 1500, maxContracts: { minis: 8, micros: 80 } },
          funded: {
            maxDD: 3000,
            dailyLoss: 1750,
            maxContracts: { minis: 6, micros: 60 },
            qualifyingDayMin: 300,
            payoutMax: 2000,
            payoutBuffer: 3100,
            notes: [
              "Paliers : 3 contrats jusqu'à 1 999 $ de profit, 4 jusqu'à 2 999 $, 5 jusqu'à 4 999 $, 6 jusqu'à 9 999 $ (perte journalière 2 500 $), 6 au-delà (perte journalière 3 500 $).",
              "Plafonds des retraits 1 à 6 : 2 000, 2 500, 2 500, 3 000, 4 000, 4 000 $.",
            ],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 1095,
          monthly: false,
          eval: { target: 9000, maxDD: 4000, dailyLoss: 2000, maxContracts: { minis: 12, micros: 120 } },
          funded: {
            maxDD: 4000,
            dailyLoss: 2500,
            maxContracts: { minis: 10, micros: 100 },
            qualifyingDayMin: 350,
            payoutMax: 2500,
            payoutBuffer: 4100,
            notes: [
              "Paliers : 4 contrats jusqu'à 1 999 $ de profit, 5 jusqu'à 2 999 $, 7 jusqu'à 4 999 $, 10 jusqu'à 9 999 $ (perte journalière 3 000 $), 10 au-delà (perte journalière 4 000 $).",
              "Plafonds des retraits 1 à 6 : 2 500, 3 000, 3 000, 3 000, 4 000, 5 000 $.",
            ],
          },
        },
      ],
    },
    {
      id: "intraday",
      name: "Intraday",
      short: "Évaluation moins chère",
      tagline: "Drawdown qui suit le plus haut en séance, sans perte journalière en évaluation, évaluation moins chère.",
      common: {
        eval: {
          ...EVAL_BASE,
          ddKind: "intraday",
          dailyLoss: null,
          notes: ["Le plancher suit le plus haut atteint en séance, gains latents compris, tick par tick."],
        },
        funded: {
          ...PA_BASE,
          ddKind: "intraday",
          notes: [
            ...(PA_BASE.notes ?? []),
            "Contrairement à l'évaluation, le PA intraday a bien une perte journalière, par paliers identiques à ceux du PA EOD.",
          ],
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 83.50,
          monthly: false,
          eval: { target: 1500, maxDD: 1000, maxContracts: { minis: 4, micros: 40 } },
          funded: {
            maxDD: 1000,
            dailyLoss: 500,
            maxContracts: { minis: 2, micros: 20 },
            qualifyingDayMin: 100,
            payoutMax: 1000,
            payoutBuffer: 1100,
            notes: ["Plafond de 1 000 $ pour chacun des 6 retraits."],
          },
        },
        {
          size: "50k",
          capital: 50000,
          price: 124.50,
          monthly: false,
          eval: { target: 3000, maxDD: 2000, maxContracts: { minis: 6, micros: 60 } },
          funded: {
            maxDD: 2000,
            dailyLoss: 1000,
            maxContracts: { minis: 4, micros: 40 },
            qualifyingDayMin: 200,
            payoutMax: 1500,
            payoutBuffer: 2100,
            notes: ["Plafonds des retraits 1 à 6 : 1 500, 2 000, 2 500, 2 500, 3 000, 3 000 $."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 395,
          monthly: false,
          eval: { target: 6000, maxDD: 3000, maxContracts: { minis: 8, micros: 80 } },
          funded: {
            maxDD: 3000,
            dailyLoss: 1750,
            maxContracts: { minis: 6, micros: 60 },
            qualifyingDayMin: 250,
            payoutMax: 2000,
            payoutBuffer: 3100,
            notes: ["Plafonds des retraits 1 à 6 : 2 000, 2 500, 3 000, 3 000, 4 000, 4 000 $."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 595,
          monthly: false,
          eval: { target: 9000, maxDD: 4000, maxContracts: { minis: 12, micros: 120 } },
          funded: {
            maxDD: 4000,
            dailyLoss: 2500,
            maxContracts: { minis: 10, micros: 100 },
            qualifyingDayMin: 300,
            payoutMax: 2500,
            payoutBuffer: 4100,
            notes: ["Plafonds des retraits 1 à 6 : 2 500, 3 000, 3 000, 4 000, 4 000, 5 000 $."],
          },
        },
      ],
    },
  ],
};

/* ── Avec ou sans frais d'activation ─────────────────────────────────────── */

/** Frais d'activation du PA par taille, version standard. */
const ACTIVATION: Record<string, Record<string, number>> = {
  eod: { "25k": 149, "50k": 149, "100k": 149, "150k": 149 },
  intraday: { "25k": 115, "50k": 119, "100k": 139, "150k": 155 },
};

/** Prix de l'évaluation « No Activation Fee », −50 % comme les autres. */
const NO_FEE_PRICE: Record<string, Record<string, number>> = {
  eod: { "25k": 545, "50k": 595, "100k": 795, "150k": 1245 },
  intraday: { "25k": 345, "50k": 445, "100k": 645, "150k": 945 },
};

/**
 * La formule et sa jumelle sans frais d'activation, réunies sous le même
 * onglet. La version standard garde l'id d'origine : les comptes déjà rangés
 * sous « apex:eod » ne changent pas de grille.
 */
function withActivationTwin(p: PropProgram): PropProgram[] {
  const fees = ACTIVATION[p.id];
  const noFee = NO_FEE_PRICE[p.id];
  if (!fees || !noFee) return [p];
  return [
    {
      ...p,
      family: p.id,
      variant: { track: "Avec activation" },
      sizes: p.sizes.map((s) => ({ ...s, activationFee: fees[s.size] })),
    },
    {
      ...p,
      id: `${p.id}-no-fee`,
      name: `${p.name} — sans frais d'activation`,
      family: p.id,
      variant: { track: "Sans activation" },
      sizes: p.sizes.map((s) => ({ ...s, price: noFee[s.size] ?? s.price, activationFee: 0 })),
    },
  ];
}

export const APEX: FirmCatalog = {
  ...APEX_BASE,
  programs: APEX_BASE.programs.flatMap(withActivationTwin),
};
