import type { FirmCatalog } from "./types";

/**
 * Alpha Futures — grille relue le 2026-11-29 sur le centre d'aide officiel
 * (help.alpha-futures.com, collection « Trading Rules and Parameters »).
 *
 * Des sites tiers datés de juillet 2026 annoncent le Standard « retiré le
 * 1er mai 2026 » : c'est périmé, la fiche officielle du Standard (27/07/2026)
 * annonce son retour. Quatre programmes sont donc vendus : Zero, Standard,
 * Advanced et Direct (lancé le 7 juillet 2026).
 *
 * `ddLockAt` est écrit comme le NIVEAU DE SOLDE où le plancher se fige : la
 * fiche MLL dit qu'il « cesse de suivre au solde de départ » sur tous les
 * comptes, donc ddLockAt = capital (et non capital + 100 $ comme ailleurs).
 *
 * Aucune fiche ne publie de nombre minimum de jours tradés pour Standard,
 * Advanced ou Direct : `minDays` reste absent plutôt que deviné. Le buffer de
 * retrait n'est publié nulle part non plus.
 */
export const ALPHAFUTURES: FirmCatalog = {
  brand: "alphafutures",
  verifiedAt: "2026-11-29",
  sourceUrl: "https://help.alpha-futures.com/en/collections/9730678-trading-rules-and-parameters",
  general: [
    "Toutes les positions doivent être fermées avant 16 h 20 (heure de New York) chaque jour ; ce qui reste ouvert est clôturé d'office, donc pas de position overnight ni le week-end.",
    "Produits autorisés : contrats du CME Group (CME, CBOT, NYMEX, COMEX) ; les cryptos MBT et MET comptent chacune comme un contrat mini entier.",
    "Robots, IA et trading entièrement automatisé sont interdits sur tous les comptes ; le semi-automatique n'est toléré que si chaque ordre est placé, suivi et géré à la main.",
    "Les systèmes haute fréquence sont proscrits, en particulier au-delà de 100 trades par jour.",
    "Le copy trading est permis entre ses propres comptes seulement (un seul utilisateur, seul titulaire) ; le trading de groupe, inversé ou automatisé est interdit.",
    "Couverture interdite : être long sur un compte et court sur un autre, ou long NQ / court MNQ sur le même compte.",
    "Micro-scalping sanctionné : trades de moins de 10 ticks et de moins de 2 minutes, surtout s'ils forment l'essentiel (50 % et plus) des gains.",
    "Interdits aussi : le « tout ou rien » à levier maximal, le spam du carnet d'ordres, l'exploitation de l'absence de glissement et les ordres limites en double au même prix.",
    "VPN interdit (VPS autorisé) ; un seul identifiant par personne et un seul utilisateur par foyer.",
    "Inactivité : il faut passer au moins un trade par fenêtre de 10 jours de bourse, en évaluation comme en compte qualifié, sinon les données du compte sont archivées.",
    "Nombre de comptes qualifiés : 5 en Zero, 5 en Direct, 5 en Standard (3 pour les comptes ouverts avant le 27/07/2026), 3 en Advanced — et tout titulaire d'un Advanced qualifié est plafonné à 3 comptes.",
    "Aucune restriction d'annonces en évaluation ; en compte qualifié, la règle dépend du programme (voir les notes de chaque programme).",
    "Le MLL est mesuré en continu, équité flottante comprise : le toucher liquide le compte (évaluation à réinitialiser, compte qualifié clôturé).",
  ],
  // Ordre des onglets : Standard d'abord, le programme qu'on achète le plus.
  // Promos : −50 % avec le code TAO, −40 % seulement sur Zero.
  programs: [
    {
      id: "standard",
      promoPct: 50,
      promoCode: "TAO",
      name: "Standard",
      short: "Sans limite journalière en éval",
      tagline: "Pas de limite journalière en évaluation, consistance 50 % puis 40 % en qualifié.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: 50,
          notes: ["Seule cause d'échec : toucher le MLL. La consistance non tenue empêche seulement de valider."],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 40,
          payoutDays: 5,
          qualifyingDayMin: 200,
          payoutMin: 500,
          profitSplit: "90/10 dès le départ, sans palier",
          payoutFrequency: "Tous les 5 jours gagnants (non consécutifs), jusqu'à 4 retraits par mois, sans date imposée",
          notes: [
            "Chaque retrait est limité à 50 % du profit du compte, dans la limite du plafond de la taille.",
            "Le MLL ne retombe pas à zéro au premier retrait : il reste au niveau atteint.",
            "La consistance se calcule depuis la dernière demande de retrait ; la dépasser n'élimine pas, elle bloque le retrait.",
            "Le Daily Loss Guard (coupure de séance, compte conservé) n'existe qu'en compte qualifié.",
            "Plan de scaling en compte qualifié : la taille autorisée monte avec le profit (ex. 50k : 2 minis sous 1 500 $, 3 de 1 500 à 2 000 $, 5 au-delà de 2 000 $).",
            "Annonces : aucun ordre dans les 2 minutes avant et après une annonce à fort impact (dossier rouge ForexFactory), 4 minutes pour un discours ; première infraction = avertissement et profits annulés, la suivante = compte perdu.",
          ],
        },
      },
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 129,
          monthly: true,
          activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: {
            maxDD: 2000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            maxContracts: { minis: 5, micros: 50 },
            payoutMax: 3000,
            notes: ["Réinitialisation de l'évaluation : 109 $."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 239,
          monthly: true,
          activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 3000,
            ddLockAt: 100000,
            dailyLoss: 2000,
            maxContracts: { minis: 10, micros: 100 },
            payoutMax: 4000,
            notes: ["Réinitialisation de l'évaluation : 199 $."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 349,
          monthly: true,
          activationFee: 0,
          eval: { target: 9000, maxDD: 4500, ddLockAt: 150000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 4500,
            ddLockAt: 150000,
            dailyLoss: 3000,
            maxContracts: { minis: 15, micros: 150 },
            payoutMax: 5000,
            notes: ["Réinitialisation de l'évaluation : 289 $."],
          },
        },
      ],
    },
    {
      id: "advanced",
      promoPct: 50,
      promoCode: "TAO",
      name: "Advanced",
      short: "Payouts sans consistance",
      tagline: "Cible plus haute et drawdown plus serré, mais ni limite journalière, ni consistance en qualifié, ni scaling.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: 40,
          notes: ["Seule cause d'échec : toucher le MLL. La consistance non tenue empêche seulement de valider."],
        },
        funded: {
          ddKind: "eod",
          dailyLoss: null,
          consistencyPct: null,
          payoutDays: 5,
          qualifyingDayMin: 200,
          payoutMin: 1000,
          payoutMax: 15000,
          profitSplit: "90/10 dès le départ, sans palier",
          payoutFrequency: "Tous les 5 jours gagnants (non consécutifs), jusqu'à 4 retraits par mois, sans date imposée",
          notes: [
            "Chaque retrait est limité à 50 % du profit du compte.",
            "Pas de Daily Loss Guard imposé ; on peut en régler un soi-même dans la plateforme.",
            "Pas de plan de scaling : la taille maximale est disponible d'emblée.",
            "Aucune restriction d'annonces, mais le « tout ou rien » pendant les publications à forte volatilité reste une pratique interdite.",
          ],
        },
      },
      sizes: [
        {
          size: "50k",
          capital: 50000,
          price: 209,
          monthly: true,
          activationFee: 0,
          eval: { target: 4000, maxDD: 1750, ddLockAt: 50000, maxContracts: { minis: 5, micros: 50 } },
          funded: {
            maxDD: 1750,
            ddLockAt: 50000,
            maxContracts: { minis: 5, micros: 50 },
            notes: ["Réinitialisation de l'évaluation : 189 $."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 349,
          monthly: true,
          activationFee: 0,
          eval: { target: 8000, maxDD: 3500, ddLockAt: 100000, maxContracts: { minis: 10, micros: 100 } },
          funded: {
            maxDD: 3500,
            ddLockAt: 100000,
            maxContracts: { minis: 10, micros: 100 },
            notes: ["Réinitialisation de l'évaluation : 319 $."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 489,
          monthly: true,
          activationFee: 0,
          eval: { target: 12000, maxDD: 5250, ddLockAt: 150000, maxContracts: { minis: 15, micros: 150 } },
          funded: {
            maxDD: 5250,
            ddLockAt: 150000,
            maxContracts: { minis: 15, micros: 150 },
            notes: ["Réinitialisation de l'évaluation : 449 $."],
          },
        },
      ],
    },
    {
      id: "zero",
      promoPct: 40,
      promoCode: "TAO",
      name: "Zero",
      short: "Sans consistance",
      tagline: "Évaluation sans règle de consistance, mais avec Daily Loss Guard et des retraits plafonnés bas.",
      common: {
        eval: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: null,
          notes: [
            "La fiche indique qu'on peut valider en une seule journée : pas de minimum de jours publié.",
            "Le Daily Loss Guard vaut 2 % du capital de départ ; l'atteindre aplatit les positions et bloque le compte jusqu'à 18 h (New York), sans le faire échouer. Il compte le latent, le réalisé et les frais simulés.",
          ],
        },
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 40,
          payoutDays: 5,
          qualifyingDayMin: 200,
          payoutMin: 200,
          profitSplit: "90/10 dès le départ, sans palier",
          payoutFrequency: "Tous les 5 jours gagnants (non consécutifs), jusqu'à 4 retraits par mois, sans date imposée",
          notes: [
            "Chaque retrait est limité à 50 % du profit du compte, dans la limite du plafond de la taille.",
            "Le MLL ne retombe pas à zéro au premier retrait : il reste au niveau atteint.",
            "La consistance se calcule depuis la dernière demande de retrait ; la dépasser n'élimine pas, elle bloque le retrait.",
            "Plan de scaling en compte qualifié : la taille autorisée monte avec le profit (ex. 50k : 1 mini sous 1 500 $, 2 de 1 500 à 2 000 $, 3 au-delà).",
            "Annonces : aucun ordre dans les 2 minutes avant et après une annonce à fort impact (dossier rouge ForexFactory), 4 minutes pour un discours ; première infraction = avertissement et profits annulés, la suivante = compte perdu.",
            // La fiche Zero donne un seul montant de Daily Loss Guard par taille,
            // sans distinguer les phases ; la fiche Daily Loss Guard ne parle que
            // des évaluations Zero. On l'étend au qualifié faute de démenti.
            "Le Daily Loss Guard est publié sans distinction de phase ; son maintien en compte qualifié n'est pas confirmé explicitement.",
          ],
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 89,
          monthly: true,
          activationFee: 0,
          eval: { target: 1500, maxDD: 1000, ddLockAt: 25000, dailyLoss: 500, maxContracts: { minis: 1, micros: 10 } },
          funded: {
            maxDD: 1000,
            ddLockAt: 25000,
            dailyLoss: 500,
            maxContracts: { minis: 1, micros: 10 },
            payoutMax: 1000,
            notes: ["Réinitialisation de l'évaluation : 79 $."],
          },
        },
        {
          size: "50k",
          capital: 50000,
          price: 169,
          monthly: true,
          activationFee: 0,
          eval: { target: 3000, maxDD: 2000, ddLockAt: 50000, dailyLoss: 1000, maxContracts: { minis: 3, micros: 30 } },
          funded: {
            maxDD: 2000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            maxContracts: { minis: 3, micros: 30 },
            payoutMax: 1500,
            notes: ["Réinitialisation de l'évaluation : 149 $."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 279,
          monthly: true,
          activationFee: 0,
          eval: { target: 6000, maxDD: 3000, ddLockAt: 100000, dailyLoss: 2000, maxContracts: { minis: 6, micros: 60 } },
          funded: {
            maxDD: 3000,
            ddLockAt: 100000,
            dailyLoss: 2000,
            maxContracts: { minis: 6, micros: 60 },
            payoutMax: 2500,
            notes: ["Réinitialisation de l'évaluation : 249 $."],
          },
        },
      ],
    },
    {
      id: "direct",
      promoPct: 50,
      promoCode: "TAO",
      name: "Direct",
      short: "Sans évaluation",
      tagline: "Compte qualifié immédiat contre un paiement unique, retraits soumis à une cible et à une consistance de 20 %.",
      direct: true,
      common: {
        funded: {
          ddKind: "eod",
          dailyLossKind: "soft",
          consistencyPct: 20,
          payoutMin: 500,
          profitSplit: "90/10",
          payoutFrequency: "Dès que la cible de retrait et la consistance sont tenues, jusqu'à 4 retraits par mois",
          notes: [
            // Pas de jours gagnants ici : la fiche remplace cette condition par
            // une cible de retrait, que le schéma n'a pas de champ pour porter.
            "Pas de jours gagnants requis : chaque retrait demande d'atteindre une cible de profit (plus haute pour le premier) ; elle repart de zéro après chaque retrait, sans report du surplus.",
            "Pas de plan de scaling.",
            "Annonces : aucun ordre dans les 2 minutes avant et après une annonce à fort impact (dossier rouge ForexFactory), 4 minutes pour un discours ; première infraction = avertissement et profits annulés, la suivante = compte perdu.",
          ],
        },
      },
      sizes: [
        {
          size: "25k",
          capital: 25000,
          price: 349,
          monthly: false,
          funded: {
            maxDD: 1000,
            ddLockAt: 25000,
            dailyLoss: 500,
            maxContracts: { minis: 2, micros: 20 },
            payoutMax: 1000,
            notes: ["Cible de retrait : 1 500 $ pour le premier, 1 000 $ pour les suivants."],
          },
        },
        {
          size: "50k",
          capital: 50000,
          price: 519,
          monthly: false,
          funded: {
            maxDD: 2000,
            ddLockAt: 50000,
            dailyLoss: 1000,
            maxContracts: { minis: 4, micros: 40 },
            payoutMax: 2000,
            notes: ["Cible de retrait : 3 000 $ pour le premier, 2 000 $ pour les suivants."],
          },
        },
        {
          size: "100k",
          capital: 100000,
          price: 689,
          monthly: false,
          funded: {
            maxDD: 3000,
            ddLockAt: 100000,
            dailyLoss: 2000,
            maxContracts: { minis: 8, micros: 80 },
            payoutMax: 2500,
            notes: ["Cible de retrait : 6 000 $ pour le premier, 4 000 $ pour les suivants."],
          },
        },
        {
          size: "150k",
          capital: 150000,
          price: 859,
          monthly: false,
          funded: {
            maxDD: 4500,
            ddLockAt: 150000,
            dailyLoss: 3000,
            maxContracts: { minis: 10, micros: 100 },
            payoutMax: 3000,
            notes: ["Cible de retrait : 9 000 $ pour le premier, 6 000 $ pour les suivants."],
          },
        },
      ],
    },
  ],
};
