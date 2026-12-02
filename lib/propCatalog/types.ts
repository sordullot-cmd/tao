/**
 * Catalogue des programmes de prop firms — le vocabulaire commun.
 *
 * ── Pourquoi un catalogue à trois étages ─────────────────────────────────
 * Une firme ne vend pas « un 50k » : elle vend un 50k DANS un programme
 * (Alpha Futures : Zero, Standard, Advanced, Direct), et deux 50k de la même
 * firme n'ont ni la même cible, ni le même drawdown, ni la même règle de
 * consistance. L'ancien barème (lib/propFirmRules) s'arrêtait à la taille, ce
 * qui revenait à prêter au compte Direct les règles de l'évaluation Standard.
 *
 * Firme → programme → taille, chaque taille portant ses DEUX phases (éval et
 * financé) : c'est l'arbre que l'utilisateur parcourt à la création, et celui
 * que la fiche « Règles » d'un compte relit.
 *
 * ── Ce que ce catalogue N'EST PAS ────────────────────────────────────────
 * Un contrat. Les firmes réécrivent leurs grilles plusieurs fois par an ;
 * `verifiedAt` dit de quand date la lecture, et la fiche l'affiche. Une valeur
 * inconnue reste ABSENTE (`undefined`) plutôt que devinée : la fiche écrit
 * « non publié » au lieu d'un chiffre faux affiché avec autorité.
 */

/** Comment le plancher se déplace. */
export type DrawdownKind =
  /** Suit le plus haut de fin de journée — le cas le plus courant en futures. */
  | "eod"
  /** Suit le plus haut atteint EN SÉANCE, gains latents compris. */
  | "intraday"
  /** Fixe, mesuré depuis le capital de départ. */
  | "static";

/** Les règles d'UNE phase (évaluation ou financé) d'une taille donnée. */
export interface PhaseRules {
  /** Cible de profit (évaluation). Absent en financé. */
  target?: number;
  /** Perte maximale tolérée, en dollars. */
  maxDD?: number;
  ddKind?: DrawdownKind;
  /**
   * SOLDE du compte auquel le plancher trailing cesse de monter — le plus
   * souvent le capital de départ (le plancher s'y fige une fois atteint).
   * C'est un solde et non un profit : les grilles l'écrivent ainsi, et la
   * fiche l'affiche tel quel. Absent = ne se bloque jamais / non publié.
   */
  ddLockAt?: number;
  /** Perte journalière maximale. `null` = la firme n'en impose pas. */
  dailyLoss?: number | null;
  /**
   * `soft` : la séance est coupée, le compte survit. `hard` : le compte tombe.
   * Toute la différence entre une mauvaise journée et un compte perdu.
   */
  dailyLossKind?: "soft" | "hard";
  /** Jours tradés minimum avant de valider (éval) ou de retirer (financé). */
  minDays?: number;
  /**
   * Part maximale du profit total que peut représenter la meilleure journée,
   * en %. `null` = pas de règle de consistance.
   */
  consistencyPct?: number | null;
  /** Taille de position maximale. */
  maxContracts?: { minis?: number; micros?: number };
  /** Jours qualifiants avant un retrait (financé). */
  payoutDays?: number;
  /** Gain minimum pour qu'une journée soit qualifiante. */
  qualifyingDayMin?: number;
  /** Montant minimum d'un retrait. */
  payoutMin?: number;
  /** Plafond d'un retrait (souvent par demande, parfois par cycle). */
  payoutMax?: number;
  /** Matelas qui doit rester sur le compte avant tout retrait. */
  payoutBuffer?: number;
  /** Partage des gains, ex. « 90/10 » ou « 100 % des 10 000 premiers, puis 90 % ». */
  profitSplit?: string;
  /** Rythme des retraits, ex. « tous les 5 jours qualifiants ». */
  payoutFrequency?: string;
  /** Ce qui ne rentre dans aucun champ, une phrase par règle. */
  notes?: string[];
}

export interface ProgramSize {
  /** Libellé de taille tel que stocké en base (`eval_account_size`) : « 50k ». */
  size: string;
  /** Capital en dollars. */
  capital: number;
  /**
   * Prix de l'évaluation (ou du compte direct), dans la devise du programme
   * (`PropProgram.currency`, le dollar par défaut), s'il est connu —
   * celui qu'on paie VRAIMENT, remise du code promo de la firme déjà
   * appliquée. L'assistant n'affiche ni prix barré ni code : un seul prix.
   */
  price?: number;
  /**
   * Prix des variantes nées des options d'achat (`PropProgram.options`), par
   * suffixe de variante : « no-dll », « eod », « eod-no-dll ». Une variante
   * absente garde `price`.
   */
  optionPrices?: Record<string, number>;
  /** Abonnement mensuel (vrai) ou paiement unique (faux). */
  monthly?: boolean;
  /** Frais d'activation du compte financé. */
  activationFee?: number;
  /** Absent pour un programme à financement direct. */
  eval?: PhaseRules;
  funded?: PhaseRules;
}

export interface PropProgram {
  /** Identifiant stable, unique DANS la firme : « advanced ». */
  id: string;
  name: string;
  /**
   * Deux à quatre mots pour l'onglet du programme (« Sans évaluation ») : la
   * `tagline` complète ne tient pas sous un nom d'onglet, elle s'affiche
   * dessous pour le programme actif. Tirés de la tagline, jamais d'ailleurs.
   */
  short?: string;
  /** Une phrase qui dit ce qui distingue ce programme des autres de la firme. */
  tagline?: string;
  /**
   * Devise de facturation des prix du programme ; absente = dollar. FTMO
   * facture ses produits CFD en euros : les convertir à la saisie figerait
   * un taux de change dans la grille.
   */
  currency?: "EUR";
  /** Financement direct : pas d'évaluation, le compte part financé. */
  direct?: boolean;
  /**
   * Règles communes à toutes les tailles, par phase. Une taille ne déclare que
   * ce qui diffère : la fusion se fait dans `programPhase` (lib/propCatalog).
   */
  common?: { eval?: PhaseRules; funded?: PhaseRules };
  sizes: ProgramSize[];
  /**
   * Options choisies À L'ACHAT dans un même programme. `dd` liste les
   * drawdowns proposés EN PLUS de celui du commun ; `dailyLoss: true` dit que
   * la perte journalière peut être retirée. Le catalogue dédouble le programme
   * en une variante par combinaison (lib/propCatalog, `expandOptions`) : le
   * compte garde ainsi une clé qui désigne ses VRAIES règles, sans champ de
   * plus dans le contrat.
   */
  options?: { dd?: DrawdownKind[]; dailyLoss?: boolean };
  /**
   * Programmes jumeaux réunis sous un même onglet, qui ne diffèrent que par
   * `variant` (Apex EOD / intraday). Le nom de l'onglet vient de
   * `FirmCatalog.families`, ou du programme lui-même pour une famille née
   * d'`options`.
   */
  family?: string;
  /** La position du programme sur les bascules de sa famille. */
  variant?: ProgramVariant;
  /**
   * Ids qu'a portés ce programme (ex. un programme fondu dans un autre). Un
   * compte rangé sous l'ancienne clé retrouve ainsi sa grille au lieu de
   * retomber sur le barème par taille.
   */
  formerIds?: string[];
}

/** Ce qui distingue deux membres d'une même famille. */
export interface ProgramVariant {
  /**
   * La formule, quand une firme vend deux déclinaisons proches sous un même
   * nom (Select Flex / Daily, Challenge 2-Step / 1-Step). Libellé affiché tel
   * quel : c'est un nom de produit, il ne se traduit pas.
   */
  track?: string;
  dd?: DrawdownKind;
  /** Vrai : avec perte journalière ; faux : sans. */
  dailyLoss?: boolean;
}

/** L'en-tête d'onglet d'une famille déclarée par la firme. */
export interface ProgramFamily {
  name: string;
  short?: string;
  tagline?: string;
}

export interface FirmCatalog {
  /** Identifiant de marque — celui de lib/brokers/platforms (`topstep`, `alphafutures`…). */
  brand: string;
  programs: PropProgram[];
  /** En-têtes des familles de programmes jumeaux, par `PropProgram.family`. */
  families?: Record<string, ProgramFamily>;
  /**
   * Règles valables pour TOUS les comptes de la firme (news, overnight,
   * algos, copy trading, inactivité…) : la fiche les sépare de celles du
   * compte, c'est la distinction « spécifique ou non au compte ».
   */
  general?: string[];
  /** Jour où la grille a été relue, `AAAA-MM-JJ`. */
  verifiedAt: string;
  /** Page officielle de la grille, pour vérifier soi-même. */
  sourceUrl?: string;
}
