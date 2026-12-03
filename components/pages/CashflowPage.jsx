"use client";

/**
 * Cashflow — le flux d'argent d'une fenêtre : ce qui est RÉELLEMENT entré et
 * sorti, lu sur les relevés.
 *
 * Cette page a un temps porté aussi le prévisionnel (l'ancienne page « Budget »),
 * pour que le prévu et le réalisé soient sous les yeux en même temps. En pratique
 * c'était une page entière posée sous une autre : le plan est reparti dans sa
 * page, et il n'en reste ici qu'un renvoi, en bas, là où la question « et par
 * rapport à ce que je m'étais fixé ? » se pose.
 *
 * L'ordre de lecture est celui d'une réponse, du plus général au plus précis :
 *
 *   1. LE FLUX. Un diagramme de Sankey : les sources à gauche, ce qui a été
 *      encaissé au centre, les postes à droite, et le reste (ou le découvert)
 *      comme dernière branche. C'est la seule figure qui dise d'un coup d'où
 *      vient l'argent ET où il va — un anneau ne sait faire que la seconde
 *      moitié. Les proportions se lisent dans l'épaisseur des rubans.
 *   2. LE DÉTAIL DE CE QUI SORT, en deux colonnes : les postes à gauche,
 *      dépliables sur leurs opérations ; les enseignes qui pèsent le plus à
 *      droite, logo compris. Les deux répondent à la même question par ses deux
 *      bouts — « dans quoi » et « chez qui » —, et une fuite se voit dans la
 *      seconde là où la première ne montre qu'un poste un peu gros. Les ENTRÉES
 *      n'ont pas de bloc à elles : elles se lisent dans la colonne de gauche du
 *      diagramme, qui les nomme et les chiffre.
 *   3. LES DERNIÈRES OPÉRATIONS réelles — ce qui vient de se passer, sans
 *      quitter la page pour le relevé complet. Cinq d'emblée, la suite se
 *      déplie sur place, par paquets, jusqu'à toute la fenêtre choisie.
 *   4. LE RENVOI VERS LE BUDGET, en dernier : ce qu'on VOUDRAIT, après ce qui
 *      EST. L'ordre inverse ferait discuter le plan avant de regarder les
 *      chiffres.
 *
 * Tout vient des RELEVÉS des comptes agrégés : il n'y a aucune saisie manuelle
 * de dépense dans tao, et il n'en est pas prévu. Sans banque connectée, la
 * page le dit et ne montre rien d'autre — des colonnes et des zéros se liraient
 * comme « tu n'as rien dépensé », ce qui est faux. Le renvoi vers le budget
 * reste, lui : le plan ne dépend d'aucun compte.
 *
 * Le classement (postes ET sources) est DEVINÉ d'après le libellé par
 * `lib/bank/categories`, et la page le dit : un classement faux se lit comme un
 * classement vrai.
 *
 * Profondeur demandée à la banque : la même règle que la synthèse Patrimoine
 * (`depthOf(days) <= 90 ? 90 : days`), donc le MÊME cache. Changer de fenêtre
 * ici ne redemande que ce que la banque n'a pas encore donné.
 *
 * La fenêtre choisie est rangée sous les clés de l'ancienne page Dépenses
 * (`tao_spending_period`) : c'est le même réglage, sur la même matière, et une
 * clé neuve aurait renvoyé chacun à « 1 mois » le jour de la fusion.
 */

import React from "react";
import { ArrowDownLeft, ArrowUpRight, ChartPie, ChevronDown, ChevronRight, ChevronUp, Landmark } from "lucide-react";
import { T, HAIRLINE, FIELD_BG, FIELD_BG_SOFT } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { PillButton } from "@/components/ui/form";
import { dotRing } from "@/lib/ui/color";
import { t, useLang, getLang } from "@/lib/i18n";
import { CARD, PeriodPills, StepperPill, PERIODS } from "@/components/ui/da";
import { periodRange } from "@/lib/ui/period";
import DateRangePicker from "@/components/ui/DateRangePicker";
import CashflowSummary from "@/components/ui/CashflowSummary";
import CategoryIcon from "@/components/ui/CategoryIcon";
import MerchantAvatar from "@/components/ui/MerchantAvatar";
import { findMerchant, findTransferBank } from "@/lib/bank/merchants";
import { useBankAccounts } from "@/lib/bank/useBankAccounts";
import { useBankTransactionsAll } from "@/lib/bank/useBankTransactions";
import { mergeWithoutInternalTransfers, ownedBankSlugs } from "@/lib/bank/internalTransfers";
import { usePatrimoine } from "@/lib/patrimoine";
import {
  categorizeTransaction, categoryColor, categoryLabelKey, parentOfSub,
  spendingByCategory, subLabelKey, subcategorizeTransaction,
} from "@/lib/bank/categories";
import { incomeBySource } from "@/lib/bank/cashflow";
import {
  dayKey, daysSince, kindLabelKey, parseDay, sortTransactions, withinRange,
} from "@/lib/bank/transactions";
import { useBreakpoint } from "@/lib/hooks/useBreakpoint";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { SkeletonScreen, SkeletonCard, SkeletonStats, SkeletonList, showSkeleton } from "@/components/ui/Skeleton";
import { fmt } from "@/lib/ui/format";

/* Trois fenêtres, et une saisie libre. La semaine et le semestre sont partis :
   un budget se lit au mois, au trimestre ou à l'année, et six pastilles où trois
   suffisent font hésiter à chaque visite. Ce qui tombe entre les trois se
   demande en clair — d'où « Personnalisé », qui ouvre un sélecteur de dates et
   remplace le « Tout » d'avant : une fenêtre sans bornes ne se compare à rien.

   Un mois par défaut : c'est le pas auquel un budget se pense. */
const PERIOD_CUSTOM = "CUSTOM";
const CASHFLOW_PERIODS = [
  ...PERIODS.filter((p) => ["1M", "3M", "1A"].includes(p.id)),
  { id: PERIOD_CUSTOM },
];

/** Fenêtre libre de départ : les trente derniers jours, soit celle qu'on quitte
 *  en cliquant « Personnalisé ». Ouvrir sur autre chose ferait sauter les
 *  chiffres au moment même où l'on demande à choisir. */
const defaultCustom = () => {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  return { start: dayKey(start), end: dayKey(today) };
};

/* Dix-huit postes et huit sources au diagramme. Le regroupement sous « + N
   autres postes » n'apprend RIEN — c'est un ruban qui ne désigne personne — et
   il tombait dès le sixième poste, alors qu'un relevé ordinaire en remplit une
   quinzaine : un mois entier de dépenses partait dans une branche muette. On
   monte donc l'écrêtage jusqu'à ce que le dessin sait porter, pour qu'il ne reste
   à regrouper que la queue — les postes à une opération et deux euros.

   Dix-huit est un PLAFOND DE DESSIN, pas un choix de goût : le dessin s'allonge
   pour donner à chaque nom la place de tenir en face de sa branche (cf.
   `heightNeeded` dans lib/ui/sankeyGraph), mais c'est l'ÉPAISSEUR des rubans qui
   cède — à dix-neuf branches, les jours entre elles mangent déjà 190 px et les
   plus petites tombent sur leur plancher de 3 px. Au-delà, on dessinerait des
   traits en prétendant montrer un flux.

   Le RANG n'est d'ailleurs plus le seul motif de regroupement : `MIN_BRANCH`
   ci-dessous écarte les branches trop petites pour se voir, quel que soit leur
   rang — c'est ce qui limite vraiment le nombre de rubans en pratique.

   Huit sources pour la même raison, et elles servent : le classement des entrées
   est plus fin qu'avant (salaire, freelance, aides, retraite, intérêts,
   dividendes, ventes, remboursements), et à cinq on regroupait des sources qui
   ont chacune leur teinte et leur nom.

   Ce qui reste écrêté dit COMBIEN de postes il porte, et le détail complet est
   dans les listes juste en dessous : rien n'est caché, seulement rassemblé.

   Pas de `topSubs` : le diagramme s'arrête aux POSTES. Les déplier sur leurs
   sous-postes doublait le nombre de branches pour un détail que le tableau juste
   en dessous donne mieux — chiffré, trié, et dépliable sur les opérations
   elles-mêmes. Posée au niveau du module et non en littéral dans le rendu : un
   objet neuf à chaque passage ferait reconstruire le graphe pour rien. */
const GRAPH_CLIP = { topOutflows: 18, topInflows: 8 };

/* Montant en dessous duquel une branche rejoint le « + N autres », par fenêtre.
   Un même montant ne pèse pas pareil selon la profondeur regardée : 20 € de
   frais bancaires sur un mois, c'est une ligne du budget ; sur un an, c'est un
   trait de trois pixels qui traîne un nom en face de lui et repousse d'autant les
   branches voisines. Le seuil suit donc la fenêtre — cinq euros au mois,
   vingt-cinq au trimestre et à l'année.

   La fenêtre LIBRE prend le seuil de la profondeur qu'elle couvre : au-delà de
   six semaines, elle se lit comme un trimestre. */
const MIN_BRANCH = { "1M": 5, "3M": 25, "1A": 25 };
const MIN_BRANCH_LONG = 25;
const CUSTOM_SHORT_DAYS = 45;

/** Marchands montrés dans le classement. Au-delà, ce n'est plus un « top ». */
const TOP_MERCHANTS = 8;

/** Opérations montrées par poste avant dépliage complet. */
const TX_FOLDED = 6;

/** Opérations récentes montrées d'emblée : de quoi reconnaître les derniers
 *  jours, pas de quoi refaire le relevé — la fiche du compte le fait déjà, en
 *  mieux. La suite se déplie sur place, par paquets : cinq lignes suffisent à se
 *  situer, mais « qu'est-ce qui est passé cette semaine » en demande plus, et
 *  aller chercher la réponse dans le relevé fait perdre la période choisie. */
const RECENT = 5;
const RECENT_STEP = 15;

/* Colonnes des tableaux — les mêmes largeurs que le prévisionnel en bas de page :
   le prévu et le réalisé se lisent l'un après l'autre, et deux tableaux qui
   disent la même chose doivent s'aligner pareil. La dernière colonne est celle
   du chevron ; le prévisionnel y met ses deux actions. */
const COL_PCT = 72;
const COL_AMOUNT = 116;
const COL_BTN = 24;

/**
 * Un bloc de liste : une carte, son intitulé en tête, ses lignes coupées de
 * filets — la grammaire du tableau des catégories du budget, que cette page
 * prolonge (le prévu là-bas, le constaté ici).
 *
 * L'intitulé est DANS la carte et non au-dessus : posé sur le fond, il pesait
 * moins que les lignes qu'il coiffe et se détachait de sa liste dès qu'une
 * colonne voisine était plus haute. Les en-têtes de colonnes, en petites
 * capitales, ne paraissent que s'il y a des colonnes à nommer.
 */
function ListBlock({ title, count = null, action = null, columns = null, children }) {
  return (
    <section style={{ ...CARD, padding: 0, display: "flex", flexDirection: "column", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 32, padding: "14px 20px 10px" }}>
        <span style={{ ...TYPE.callout, color: T.text }}>{title}</span>
        {count != null && <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut }}>{count}</span>}
        <span style={{ flex: 1 }} />
        {action}
      </div>
      {columns && (
        <div style={{
          display: "flex", alignItems: "center", gap: 12, padding: "0 20px 8px",
          ...TYPE.caption2, textTransform: "uppercase", color: T.textMut,
        }}>
          <span style={{ flex: 1, minWidth: 0 }}>{columns.name}</span>
          {/* Les enseignes n'ont pas de part : leur classement ne couvre que les
              marchands RECONNUS, dont la somme ne fait pas le total dépensé. */}
          {columns.share && (
            <span style={{ width: COL_PCT, flexShrink: 0, textAlign: "right", paddingRight: 16 }}>{columns.share}</span>
          )}
          <span style={{ width: COL_AMOUNT, flexShrink: 0, textAlign: "right" }}>{columns.value}</span>
          {/* La colonne du chevron, vide : sans elle, l'intitulé se poserait à
              droite des montants qu'il nomme. */}
          {columns.chevron && <span aria-hidden="true" style={{ width: COL_BTN, flexShrink: 0 }} />}
        </div>
      )}
      {children}
    </section>
  );
}

/** Message d'une liste vide, à l'intérieur de son bloc. */
function ListEmpty({ children }) {
  return (
    <div style={{ ...TYPE.body, color: T.textSub, padding: "12px 20px 18px", borderTop: `1px solid ${HAIRLINE}` }}>
      {children}
    </div>
  );
}

/* Les dates suivent la LANGUE DE L'APP, pas la locale du système : sans ça, une
   app réglée en anglais affichait « 1 août » à côté de « Money in » — la machine
   décidait de la langue d'une moitié de la page. */
const dateLocale = () => (getLang() === "fr" ? "fr-FR" : "en-US");

/** « 13 août » — l'année n'apparaît que si le jour n'est pas de cette année. */
function shortDay(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  const sameYear = y === new Date().getFullYear();
  try {
    return new Intl.DateTimeFormat(dateLocale(), {
      day: "numeric", month: "short", ...(sameYear ? null : { year: "numeric" }),
    }).format(date);
  } catch {
    return String(iso);
  }
}

export default function CashflowPage({ setPage }) {
  useLang();
  const bank = useBankAccounts();
  const bp = useBreakpoint();

  /* La fenêtre suit le COMPTE et non l'onglet : quelqu'un qui suit son mois en
     cours ne doit pas retrouver « Tout » à chaque visite. Même mécanique que la
     synthèse Patrimoine. */
  const [rawPeriod, setPeriod] = useCloudState("tao_spending_period", "spending_period", "1M");
  const period = CASHFLOW_PERIODS.some((p) => p.id === rawPeriod) ? rawPeriod : "1M";


  /* La fenêtre libre, gardée avec la période : revenir sur « Personnalisé » doit
     rouvrir les dates qu'on y avait posées, pas trente jours par défaut. */
  const [rawCustom, setCustom] = useCloudState("tao_spending_custom", "spending_custom", defaultCustom());
  const custom = rawCustom?.start && rawCustom?.end ? rawCustom : defaultCustom();

  /* La fenêtre a une LONGUEUR (les pastilles, ou les dates saisies) et une
     POSITION (les flèches) : on recule d'autant de jours qu'elle en couvre, si
     bien que deux fenêtres voisines se suivent sans se chevaucher ni laisser de
     trou. La position est remise à zéro quand la longueur change — un décalage
     de trois crans en « 1 mois » n'a pas de sens une fois passé en « 1 an ». */
  const [offset, setOffset] = React.useState(0);
  React.useEffect(() => { setOffset(0); }, [period, custom.start, custom.end]);

  /* La fenêtre d'une pastille est CALÉE SUR LE CALENDRIER (cf. `lib/ui/period`) :
     « 1 mois » va du 1er à aujourd'hui, et reculer d'un cran donne le mois
     précédent en entier — pas trente jours de plus en arrière. Deux fenêtres
     voisines se suivent donc sans se chevaucher ni laisser de trou, ce qu'un
     décalage en jours ne pouvait pas tenir dès que les mois n'ont pas la même
     longueur.

     La fenêtre LIBRE garde l'ancienne règle : elle n'a pas de bord de mois sur
     lequel se caler, on la recule donc de sa propre longueur. */
  const range = React.useMemo(() => {
    const cadre = periodRange(period, offset);
    if (cadre) return { from: dayKey(cadre.start), to: dayKey(cadre.end) };
    const length = daysSince(custom.start, parseDay(custom.end));
    const anchor = parseDay(custom.end);
    const end = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset * length);
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - length + 1);
    return { from: dayKey(start), to: dayKey(end) };
  }, [period, custom, offset]);

  const depth = Math.max(daysSince(range.from), 90);

  /* L'écrêtage du diagramme, seuil compris. Mémoïsé : un objet neuf à chaque
     rendu ferait reconstruire le graphe pour rien (cf. `GRAPH_CLIP`). */
  const graphClip = React.useMemo(() => {
    const span = daysSince(range.from, parseDay(range.to)); // bornes incluses
    const minAmount = MIN_BRANCH[period]
      ?? (span <= CUSTOM_SHORT_DAYS ? MIN_BRANCH["1M"] : MIN_BRANCH_LONG);
    return { ...GRAPH_CLIP, minAmount };
  }, [period, range]);

  const uids = React.useMemo(() => bank.accounts.map((a) => a.uid), [bank.accounts]);
  const { byUid, loading } = useBankTransactionsAll(uids, depth);

  /* Banques où l'on détient un actif, agrégé ou saisi : un virement vers l'une
     d'elles déplace de l'argent, il ne le dépense pas. */
  const [patrimoine] = usePatrimoine();
  const owned = React.useMemo(
    () => ownedBankSlugs([...patrimoine.assets, ...bank.accounts]),
    [patrimoine.assets, bank.accounts],
  );

  /* Les relevés de tous les comptes mis bout à bout, virements internes retirés
     (cf. `lib/bank/internalTransfers`). Le cache peut contenir plus profond que
     ce qu'on affiche : le recadrage se fait ici, pas à la requête. */
  const all = React.useMemo(
    () => mergeWithoutInternalTransfers(byUid, uids, owned),
    [byUid, uids, owned],
  );

  const txs = React.useMemo(() => withinRange(all, range.from, range.to), [all, range]);

  /* « 16 juil. – 14 août ». L'année n'apparaît que si la fenêtre sort de l'année
     en cours : sur douze mois de relevé elle serait vraie partout, donc muette. */
  const rangeLabel = React.useMemo(() => {
    const year = String(new Date().getFullYear());
    const sameYear = range.from.slice(0, 4) === year && range.to.slice(0, 4) === year;
    const opts = { day: "numeric", month: "short", ...(sameYear ? null : { year: "numeric" }) };
    try {
      const f = new Intl.DateTimeFormat(dateLocale(), opts);
      return `${f.format(parseDay(range.from))} – ${f.format(parseDay(range.to))}`;
    } catch {
      return `${range.from} – ${range.to}`;
    }
  }, [range]);

  const { slices, total: spent } = React.useMemo(() => spendingByCategory(txs), [txs]);
  const incomes = React.useMemo(() => incomeBySource(txs), [txs]);

  /* Rien de compté sur la fenêtre : on le DIT, plutôt que d'aligner un
     diagramme vide et des zéros, qui se liraient comme « tu n'as rien
     dépensé ». Le test porte sur les deux côtés — une fenêtre où il n'est rien
     entré mais où l'on a dépensé a bien quelque chose à montrer. */
  const empty = spent <= 0 && incomes.total <= 0;

  /* Opérations de chaque poste, la plus grosse d'abord — c'est la question qu'on
     pose en dépliant un poste (« qu'est-ce qui l'a fait monter »), pas l'ordre
     chronologique d'un relevé. Seuls les DÉBITS : un remboursement vient en
     déduction du total du poste (cf. `spendingByCategory`) mais n'a rien à faire
     dans une liste de dépenses. */
  const byCategory = React.useMemo(() => {
    const map = new Map();
    for (const tx of txs) {
      if (tx.amount >= 0) continue;
      const id = categorizeTransaction(tx);
      if (id === "income") continue;
      const list = map.get(id);
      if (list) list.push(tx);
      else map.set(id, [tx]);
    }
    for (const list of map.values()) list.sort((a, b) => a.amount - b.amount);
    return map;
  }, [txs]);

  /* Les dernières opérations, tous comptes confondus — entrées comprises : ce
     bloc répond à « qu'est-ce qui vient de passer », question qui ne trie pas
     par signe. La liste entière est triée ici ; c'est l'affichage qui coupe. */
  const recentAll = React.useMemo(() => sortTransactions(txs), [txs]);

  /* Combien de lignes on montre. Se remet à cinq quand la fenêtre change : un
     compteur gardé à 50 d'une période à l'autre déplierait « 1 semaine » en
     entier sans qu'on l'ait demandé, et le bouton n'aurait plus rien à dire. */
  const [recentShown, setRecentShown] = React.useState(RECENT);
  React.useEffect(() => { setRecentShown(RECENT); }, [period]);

  const recent = React.useMemo(
    () => recentAll.slice(0, recentShown),
    [recentAll, recentShown],
  );
  const recentRest = recentAll.length - recent.length;

  /* Classement des enseignes. Seuls les marchands RECONNUS y figurent : le
     libellé brut d'une carte porte la date et le numéro de terminal, deux
     passages chez le même commerçant n'y ont donc pas la même chaîne et un
     regroupement dessus ne compterait rien. La note sous la liste le dit. */
  const merchants = React.useMemo(() => {
    const map = new Map();
    for (const tx of txs) {
      if (tx.amount >= 0) continue;
      const m = findMerchant(tx);
      if (!m) continue;
      const row = map.get(m.slug) || { merchant: m, amount: 0, count: 0 };
      row.amount -= tx.amount;
      row.count += 1;
      map.set(m.slug, row);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, TOP_MERCHANTS);
  }, [txs]);

  /* Deux colonnes sur grand écran, empilées en dessous : le tableau des postes
     porte quatre colonnes chiffrées, il ne tient pas dans une demi-largeur de
     tablette. La colonne des postes est la plus large — elle en a plus à dire. */
  const twoCols = bp === "desktop";

  /* Aucun compte agrégé : le réalisé n'a pas de matière, et il n'y a pas de
     saisie manuelle à proposer à la place. On renvoie là où ça se branche — et
     le prévisionnel, qui ne dépend d'aucune banque, reste en dessous. */
  const noBank = bank.accounts.length === 0;

  /* En-tête : le titre de la page, puis la fenêtre — comme Comptes, Budget et
     Patrimoine, qui commencent tous par leur nom et leurs réglages sur une
     ligne. À droite la POSITION (les flèches, ou les dates quand elle est
     libre) puis la LONGUEUR : on lit ce qu'on regarde avant le réglage.
     Sans banque, la fenêtre n'a rien à régler : le titre reste seul. */
  const header = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, rowGap: 10, flexWrap: "wrap" }}>
      <h1 style={{ ...TYPE.title2, margin: 0, color: T.text }}>{t("cashflow.title")}</h1>
      {!noBank && (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {period === PERIOD_CUSTOM ? (
            <DateRangePicker value={custom} onChange={setCustom} />
          ) : (
            <StepperPill
              label={rangeLabel}
              onPrev={() => setOffset((o) => o + 1)}
              onNext={() => setOffset((o) => Math.max(0, o - 1))}
              nextDisabled={offset <= 0}
              prevLabel={t("cashflow.prevRange")}
              nextLabel={t("cashflow.nextRange")}
            />
          )}
          <PeriodPills
            value={period}
            onChange={setPeriod}
            options={CASHFLOW_PERIODS.map((p) =>
              p.id === PERIOD_CUSTOM ? { ...p, label: t("cashflow.custom") } : p,
            )}
          />
        </div>
      )}
    </div>
  );

  /* Synchronisation bancaire en cours et rien en cache : la carte « connecte
     une banque » proposerait de brancher ce qui est justement en train de se
     brancher. Le squelette dit « ça arrive » sans proposer d'action fausse. */
  if (showSkeleton(bank.loading && noBank)) {
    return (
      <SkeletonScreen label={t("patrimoine.spending.loading")} gap={36}>
        {header}
        <SkeletonStats count={4} />
        <SkeletonCard><SkeletonList rows={6} /></SkeletonCard>
      </SkeletonScreen>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 36, fontFamily: "var(--font-sans)" }} className="anim-1">
      {header}

      {noBank ? (
        <section style={{ ...CARD, padding: "48px 32px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <div style={{ ...TYPE.callout, color: T.textSub, maxWidth: 420 }}>
            {bank.loading ? t("patrimoine.spending.loading") : t("patrimoine.spending.noAccount")}
          </div>
          <PillButton variant="primary" onClick={() => setPage?.("patrimoine-bank")}>
            <Landmark size={14} strokeWidth={2} /> {t("patrimoine.bank.connect")}
          </PillButton>
        </section>
      ) : empty ? (
        <section
          style={{ ...CARD, ...TYPE.callout, padding: loading ? 16 : "48px 32px", textAlign: loading ? "left" : "center", color: T.textSub }}
          aria-busy={loading || undefined}
        >
          {/* Les comptes sont là, les opérations pas encore : c'est la liste
              qu'on attend, on montre donc sa forme et non une phrase. */}
          {loading ? <SkeletonList rows={6} /> : t("patrimoine.spending.empty")}
        </section>
      ) : (
        <>
          {/* ── 1. Le flux ─────────────────────────────────────────────────
              Le diagramme à gauche, l'anneau et ses quatre chiffres à droite. */}
          <CashflowSummary txs={txs} history={all} clip={graphClip} />

          {/* ── 2. Le détail : « dans quoi » et « chez qui » ────────────────
              Les postes à gauche, les enseignes en face : les deux colonnes
              répondent à la même question par ses deux bouts. Les sources
              d'entrée se lisent dans la colonne de gauche du diagramme. */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: twoCols ? "minmax(0, 1.45fr) minmax(0, 1fr)" : "minmax(0, 1fr)",
              gap: 20,
              alignItems: "start",
            }}
          >
            <ListBlock
              title={t("cashflow.spending")}
              count={slices.length || null}
              columns={{ name: t("spending.colCategory"), share: t("spending.colShare"), value: t("spending.colValue"), chevron: true }}
            >
              {slices.length === 0 ? (
                <ListEmpty>{t("patrimoine.spending.empty")}</ListEmpty>
              ) : (
                <div style={{ paddingBottom: 6 }}>
                  {slices.map((s) => (
                    <CategoryRow key={s.id} slice={s} txs={byCategory.get(s.id) || []} />
                  ))}
                </div>
              )}
            </ListBlock>

            <ListBlock
              title={t("spending.merchants")}
              columns={merchants.length > 0 ? { name: t("cashflow.colMerchant"), value: t("spending.colValue") } : null}
            >
              {merchants.length === 0 ? (
                <ListEmpty>{t("spending.merchantsEmpty")}</ListEmpty>
              ) : (
                <ul style={{ listStyle: "none", margin: 0, padding: "0 0 6px" }}>
                  {merchants.map((m, i) => (
                    <li
                      key={m.merchant.slug}
                      style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 20px", borderTop: `1px solid ${HAIRLINE}` }}
                    >
                      {/* Le rang, en clair : c'est un classement, et la place
                          d'une enseigne dit autant que son montant. */}
                      <span aria-hidden="true" style={{ ...TYPE.label, ...TABULAR, width: 14, flexShrink: 0, color: T.textMut }}>{i + 1}</span>
                      <MerchantAvatar merchant={m.merchant} size={32} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ ...TYPE.callout, display: "block", color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {m.merchant.name}
                        </span>
                        <span style={{ ...TYPE.label, display: "block", color: T.textMut }}>
                          {t("spending.nTxns").replace("{n}", String(m.count))}
                        </span>
                      </span>
                      <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, width: COL_AMOUNT, flexShrink: 0, textAlign: "right", color: T.text }}>
                        {fmt(m.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </ListBlock>
          </div>

          {/* ── 3. Les dernières opérations ─────────────────────────────────── */}
          {recent.length > 0 && (
            <ListBlock
              title={t("cashflow.recent")}
              action={
                <PillButton variant="ghost" compact onClick={() => setPage?.("patrimoine-bank")}>
                  {t("cashflow.recentAll")} <ChevronRight size={14} strokeWidth={1.75} />
                </PillButton>
              }
            >
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {recent.map((tx) => (
                  <RecentRow key={tx.id} tx={tx} />
                ))}
              </ul>

              {/* La suite, sur place. Le bouton dit COMBIEN il reste : « voir
                  plus » sur trois lignes restantes et sur deux cents, ce n'est
                  pas la même décision. Une fois tout déplié, il rend la liste à
                  sa taille de départ plutôt que de disparaître. */}
              {(recentRest > 0 || recentShown > RECENT) && (
                <button
                  type="button"
                  onClick={() =>
                    setRecentShown(recentRest > 0 ? recentShown + RECENT_STEP : RECENT)
                  }
                  style={{
                    ...TYPE.label, display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                    width: "100%", minHeight: 44, padding: "0 20px",
                    border: "none", borderTop: `1px solid ${HAIRLINE}`, background: "transparent",
                    cursor: "pointer", fontFamily: "inherit", color: T.textSub,
                  }}
                >
                  {recentRest > 0 ? (
                    <>
                      {t("cashflow.recentMore").replace("{n}", String(Math.min(RECENT_STEP, recentRest)))}
                      <ChevronDown size={14} strokeWidth={1.75} />
                    </>
                  ) : (
                    <>
                      {t("spending.txLess")}
                      <ChevronUp size={14} strokeWidth={1.75} />
                    </>
                  )}
                </button>
              )}
            </ListBlock>
          )}
        </>
      )}

      {/* ── 4. Le prévisionnel, ailleurs ─────────────────────────────────────
          Le plan se SAISIT et ne vient d'aucun relevé : il a sa page. Il en
          reste ce renvoi, parce que la question « et par rapport à ce que je
          m'étais fixé ? » se pose ici, une fois le réalisé lu. L'icône est
          celle de l'entrée de navigation du budget : un bouton qui mène
          ailleurs porte le signe de là où il mène. */}
      <PillButton variant="secondary" onClick={() => setPage?.("budget")} style={{ alignSelf: "flex-start", background: FIELD_BG }}>
        <ChartPie size={14} strokeWidth={1.75} /> {t("cashflow.openBudget")}
      </PillButton>
    </div>
  );
}

/**
 * Une des dernières opérations : d'où elle vient, ce qu'elle est, son montant.
 *
 * Le logo de l'enseigne quand on la reconnaît. Sur un VIREMENT, où il n'y a pas
 * d'enseigne, c'est le logo de la banque d'en face : la question de cette page
 * est « d'où vient l'argent », et un virement y répond par un nom
 * d'établissement. À défaut, une flèche qui dit le SENS : dans une liste où
 * entrées et sorties se mêlent, le signe du montant seul se rate.
 */
function RecentRow({ tx }) {
  const credit = tx.amount >= 0;
  /* Les deux recherches portent sur des natures d'opération disjointes
     (cf. lib/bank/merchants) : l'enseigne sur les achats, la banque sur les
     virements. L'enseigne passe d'abord. */
  const merchant = findMerchant(tx);
  const transferBank = merchant ? null : findTransferBank(tx);
  const brand = merchant || transferBank;
  const sub = subcategorizeTransaction(tx);
  const category = parentOfSub(sub);
  /* Le nom canonique ne remplace le libellé que pour une ENSEIGNE : sur un
     virement, le libellé nomme la PERSONNE, et sa banque a déjà la vignette. */
  const title = merchant?.name || tx.label || t(kindLabelKey(tx.kind));

  return (
    <li style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 20px", borderTop: `1px solid ${HAIRLINE}` }}>
      {brand ? (
        <MerchantAvatar merchant={brand} size={32} />
      ) : (
        <span aria-hidden="true" style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          width: 32, height: 32, flexShrink: 0, borderRadius: 999,
          background: FIELD_BG, color: credit ? T.pnlPos : T.textSub,
        }}>
          {credit
            ? <ArrowDownLeft size={15} strokeWidth={1.75} />
            : <ArrowUpRight size={15} strokeWidth={1.75} />}
        </span>
      )}

      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...TYPE.callout, display: "block", color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {title}
        </span>
        {/* Le jour, et le sous-poste quand on a su le nommer. « Autres » ne se
            dit pas : l'absence de classement n'apprend rien. */}
        <span style={{ ...TYPE.label, display: "flex", alignItems: "center", gap: 6, minWidth: 0, color: T.textMut }}>
          {category !== "other" && (
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: categoryColor(category), boxShadow: dotRing(categoryColor(category)), flexShrink: 0 }} />
          )}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {[shortDay(tx.date), category === "other" ? null : t(subLabelKey(sub))].filter(Boolean).join(" · ")}
          </span>
        </span>
      </span>

      <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, flexShrink: 0, color: credit ? T.pnlPos : T.text }}>
        {fmt(tx.amount, true)}
      </span>
    </li>
  );
}

/**
 * Un poste : sa part et son montant, dépliable sur ses opérations.
 *
 * La ligne est celle des catégories du budget — pastille, nom, part, montant,
 * séparée par un filet — à ceci près que le plan se SAISIT et qu'ici le poste
 * se CONSTATE : la dernière colonne porte donc un chevron, et la ligne entière
 * est le bouton qui déplie.
 *
 * Replié par défaut : il y a une quinzaine de postes et on n'en ouvre qu'un.
 */
function CategoryRow({ slice, txs }) {
  const [open, setOpen] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const panelId = `poste-${slice.id}`;
  const label = t(categoryLabelKey(slice.id));
  const shown = all ? txs : txs.slice(0, TX_FOLDED);

  return (
    <div style={{ borderTop: `1px solid ${HAIRLINE}`, background: open ? FIELD_BG_SOFT : "transparent", transition: "background 120ms ease" }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        style={{
          display: "flex", alignItems: "center", gap: 12, width: "100%",
          padding: "10px 20px", border: "none", background: "transparent",
          cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        }}
      >
        <CategoryIcon category={slice.id} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...TYPE.callout, display: "block", color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {label}
          </span>
          <span style={{ ...TYPE.label, display: "block", color: T.textMut }}>
            {t("spending.nTxns").replace("{n}", String(slice.count))}
          </span>
        </span>
        {/* La part et le montant sont deux chiffres de nature différente : sans
            un vrai jour entre eux, ils se lisent comme une seule colonne. */}
        <span style={{ ...TYPE.body, ...TABULAR, width: COL_PCT, flexShrink: 0, textAlign: "right", paddingRight: 16, color: T.textMut }}>
          {Math.round(slice.pct)} %
        </span>
        <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, width: COL_AMOUNT, flexShrink: 0, textAlign: "right", color: T.text }}>
          {fmt(slice.amount)}
        </span>
        <span
          aria-hidden="true"
          style={{
            width: COL_BTN, flexShrink: 0, display: "inline-flex",
            alignItems: "center", justifyContent: "flex-end", color: T.textMut,
          }}
        >
          <ChevronRight
            size={16}
            strokeWidth={1.75}
            style={{
              transform: open ? "rotate(90deg)" : "none",
              transition: "transform 200ms var(--ease-out, ease)",
            }}
          />
        </span>
      </button>

      {/* Monté seulement quand le poste est ouvert, et non replié par le CSS :
          quinze postes fermés qui gardent chacun leurs opérations dans le
          document, c'est une page entière lue à voix haute par un lecteur
          d'écran, et cent nœuds pour rien. */}
      {open && (
        <div id={panelId}>
          {/* 64 px d'indentation : le bord de la carte (20), la vignette (32) et
              son espace (12), soit exactement là où commence le nom du poste. */}
          <ul style={{ listStyle: "none", margin: 0, padding: "0 20px 12px 64px", display: "flex", flexDirection: "column", gap: 8 }} className="anim-1">
            {shown.map((tx) => {
              const merchant = findMerchant(tx);
              return (
                <li key={tx.id} style={{ ...TYPE.body, display: "flex", alignItems: "baseline", gap: 10 }}>
                  <span style={{ ...TABULAR, flexShrink: 0, width: 62, color: T.textMut }}>
                    {shortDay(tx.date)}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {/* Le nom canonique du marchand quand on le reconnaît :
                        « Carrefour » plutôt que « CARTE 12/08 CARREFOURCITY4979 ». */}
                    {merchant?.name || tx.label || t(kindLabelKey(tx.kind))}
                  </span>
                  <span style={{ ...TABULAR, flexShrink: 0, width: COL_AMOUNT, textAlign: "right", color: T.textSub }}>
                    {fmt(-tx.amount)}
                  </span>
                  <span aria-hidden="true" style={{ width: COL_BTN, flexShrink: 0 }} />
                </li>
              );
            })}

            {txs.length > TX_FOLDED && (
              <li>
                <button
                  type="button"
                  onClick={() => setAll(!all)}
                  style={{
                    ...TYPE.body, border: "none", background: "transparent", padding: 0, cursor: "pointer",
                    fontFamily: "inherit", color: T.textSub, textDecoration: "underline", textUnderlineOffset: 3,
                  }}
                >
                  {all
                    ? t("spending.txLess")
                    : t("spending.txMore").replace("{n}", String(txs.length - TX_FOLDED))}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
