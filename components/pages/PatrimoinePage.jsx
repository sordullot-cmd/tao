"use client";

/**
 * Synthèse du patrimoine.
 *
 * Portée de `app/page.tsx` de l'app patrimoine : courbe d'évolution en tête,
 * bascule patrimoine net / brut quand des passifs existent, puis le tableau
 * « Actif » en accordéon — une carte par classe, qui se déplie sur ses comptes.
 *
 * La bascule net / brut pilote le chiffre héros ET la courbe : en brut, les
 * crédits sont écartés des deux, ce qui permet de lire son patrimoine sans eux.
 *
 * Deux sections de l'original ne sont pas reprises, faute de source :
 *   — « Transactions récentes » lisait les opérations de la banque connectée ;
 *   — le Sankey de budget lisait ces mêmes opérations catégorisées. Le budget de
 *     tao est un budget PRÉVISIONNEL saisi à la main (page Budget) : on renvoie
 *     donc vers elle plutôt que d'afficher un flux qu'on n'a pas.
 *
 * La courbe est RECONSTRUITE (cf. `lib/patrimoineHistory`) : les soldes
 * bancaires sont remontés mouvement par mouvement, le capital restant dû des
 * crédits recalculé depuis leur échéancier, et les actifs sans passé connu
 * reportés à plat. Elle montre donc une vraie évolution dès la première visite,
 * là où l'ancien `withTodayPoint` seul ne donnait un point que par jour
 * d'ouverture de la page — deux points, deux jours après l'installation. Ces
 * points relevés sont conservés : ils portent le passé que la reconstruction ne
 * couvre pas. Fenêtre au choix — 1S / 1M / 3M / 6M / 1A / Tout —, et ce que la
 * fenêtre a fait gagner ou perdre s'affiche sous le chiffre héros.
 */

import React from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { T, HAIRLINE, FIELD_BG, FIELD_BG_SOFT } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { PillButton } from "@/components/ui/form";
import { dotRing } from "@/lib/ui/color";
import { t, useLang } from "@/lib/i18n";
import {
  AllocationChart, CARD, HeroAmount, PeriodPills, PnlChart,
  PERIODS, PERIOD_ALL, windowSeries,
} from "@/components/ui/da";
import AssetAvatar from "@/components/ui/AssetAvatar";
import { AssetFormModal, BankFormModal } from "@/components/modals/PatrimoineModals";
import { fmt } from "@/lib/ui/format";
import {
  assetGain,
  assetTypeKey,
  assetValue,
  historyChange,
  netWorth,
  sectionsByClass,
  shareOf,
  toChartPoints,
  usePatrimoine,
  withTodayPoint,
} from "@/lib/patrimoine";
import { bankAccountToAsset, useBankAccounts } from "@/lib/bank/useBankAccounts";
import { useBankTransactionsAll } from "@/lib/bank/useBankTransactions";
import { mergeWithoutInternalTransfers, ownedBankSlugs } from "@/lib/bank/internalTransfers";
import { depthOf, withinDays, ALL_DAYS } from "@/lib/bank/transactions";
import { categoryLabelKey, spendingByCategory, spendingPalette } from "@/lib/bank/categories";
import { reconstructHistory } from "@/lib/patrimoineHistory";
import { periodDays } from "@/lib/ui/period";
import { useBreakpoint } from "@/lib/hooks/useBreakpoint";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { SkeletonScreen, SkeletonCard, SkeletonStats, SkeletonChart, SkeletonList, showSkeleton } from "@/components/ui/Skeleton";
import {
  BUDGET_CLOUD_KEY, BUDGET_STORAGE_KEY, planTotals, primaryPlan,
} from "@/lib/budgetPlans";

/* Fenêtres de la courbe : celles de la DA, plus « Tout » — l'historique d'un
   patrimoine se lit aussi en entier, c'est même sa vue la plus parlante tant
   qu'il ne compte que quelques semaines de points. */
const HISTORY_PERIODS = [...PERIODS, { id: PERIOD_ALL }];

/* Colonnes chiffrées du tableau de l'actif, alignées à droite comme celles du
   budget : un montant se compare à celui du dessus par ses unités, pas par son
   premier chiffre. */
const COL_SHARE = 72;
const COL_VALUE = 130;
const COL_GAIN = 120;

/** « août 2026 » — le mois en cours, dans la langue du système. */
function monthLabel(today = new Date()) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(today);
  } catch {
    return `${today.getMonth() + 1}/${today.getFullYear()}`;
  }
}

export default function PatrimoinePage({ setPage, setSelectedAssetId, setSelectedClassSlug }) {
  useLang();
  const [store, setStore] = usePatrimoine();
  const bank = useBankAccounts();
  const bp = useBreakpoint();
  // Saisie d'un actif : la page « Actifs » n'existe plus, son formulaire est
  // une modale ouverte depuis les pages qui montrent le patrimoine.
  const [addingAsset, setAddingAsset] = React.useState(false);
  const [addingBank, setAddingBank] = React.useState(false);

  /* Le patrimoine, c'est les deux sources réunies : ce qui est saisi à la main
     et ce qui remonte des banques connectées. Les comptes bancaires ne sont PAS
     écrits dans le store — leurs soldes sont relus à chaque visite, et un solde
     périmé affiché comme courant serait pire que pas de solde du tout. */
  const bankAssets = React.useMemo(
    () => bank.accounts.map(bankAccountToAsset),
    [bank.accounts],
  );
  const assets = React.useMemo(
    () => [...(store.assets || []), ...bankAssets],
    [store.assets, bankAssets],
  );

  /* Vue héros : net ou brut. La bascule n'apparaît que s'il y a des passifs —
     sans eux les deux chiffres sont égaux, et le choix n'aurait rien à dire.

     Le choix suit le COMPTE et non l'onglet : quelqu'un qui pilote son
     désendettement lit son patrimoine net, et le retrouvait en brut à chaque
     retour sur la page — y compris depuis un autre appareil. Même mécanique que
     le tri et les colonnes de la page Trades : cache localStorage immédiat,
     Supabase derrière. */
  const [rawView, setView] = useCloudState("tao_patrimoine_view", "patrimoine_view", "net");
  // Une valeur venue du cloud n'est pas garantie : tout ce qui n'est pas « brut »
  // retombe sur le net, plutôt que d'afficher un héros vide.
  const view = rawView === "brut" ? "brut" : "net";

  /* Deux colonnes en bas de page, mais seulement s'il y a DEUX blocs : sans
     banque connectée, le flux réel n'a pas de matière et ne s'affiche pas — le
     budget resterait alors coincé dans une demi-largeur, à côté d'un vide. */
  const twoCols = bp === "desktop" && bank.accounts.length > 0;
  /* Sur téléphone, le tableau ne garde que le nom et la valeur : quatre
     colonnes chiffrées ne laissaient plus de place au nom du compte. La part et
     la plus-value restent sur la fiche de chaque actif. */
  const compact = bp === "mobile";

  const nw = React.useMemo(() => netWorth(assets), [assets]);
  const sections = React.useMemo(() => sectionsByClass(assets), [assets]);
  const positiveTotal = nw.gross;
  const hasLiabilities = nw.liabilities < 0;
  const heroValue = view === "brut" ? nw.gross : nw.total;

  /* Point du jour, posé à l'ouverture comme le `captureToday()` de l'original.
     `withTodayPoint` renvoie le tableau inchangé si le point est déjà à jour :
     la comparaison par identité évite alors une écriture — sans quoi ce même
     effet se redéclencherait à chaque rendu via le store qu'il vient d'écrire. */
  React.useEffect(() => {
    if (assets.length === 0) return;
    // Le point du jour porte le patrimoine COMPLET, banques comprises. On attend
    // donc la fin de l'agrégation : sinon le premier rendu écrirait un total
    // amputé des comptes bancaires, qui resterait le point de la journée.
    if (bank.loading) return;
    setStore((s) => {
      // Net ET brut sont relevés : la courbe brute ne peut pas déduire les
      // crédits d'un total net déjà figé, il faut donc les avoir gardés.
      const measured = netWorth([...(s.assets || []), ...bankAssets]);
      const next = withTodayPoint(s.history || [], measured.total, measured.gross);
      return next === s.history ? s : { ...s, history: next };
    });
  }, [assets, bankAssets, bank.loading, setStore]);

  /* Fenêtre de la courbe. Elle suit le COMPTE comme la vue net/brut : on ne
     revient pas sur « Tout » à chaque visite quand on suit son année en cours. */
  const [rawPeriod, setPeriod] = useCloudState("tao_patrimoine_period", "patrimoine_period", PERIOD_ALL);
  const period = HISTORY_PERIODS.some((p) => p.id === rawPeriod) ? rawPeriod : PERIOD_ALL;

  /* Relevés de TOUS les comptes agrégés : c'est la matière de la courbe.

     Ce chargement remplace le préchargement des fiches (`prefetchBankTransactions`)
     que faisait cette page : il remplit le MÊME cache, en allant au moins aussi
     loin, donc ouvrir la fiche d'un compte reste instantané — sans redemander à
     la banque deux fois le même relevé à deux profondeurs différentes.

     La profondeur demandée suit la fenêtre choisie : en dessous de 90 jours il
     n'y a rien à demander de plus, c'est le minimum que l'API rend de toute
     façon, et redescendre ne doit jamais coûter une requête. */
  const depth = React.useMemo(() => {
    const d = periodDays(period);
    if (d == null) return ALL_DAYS;             // « Tout » : tout ce que la banque rend
    return depthOf(d) <= 90 ? 90 : d;
  }, [period]);
  const bankUids = React.useMemo(() => bank.accounts.map((a) => a.uid), [bank.accounts]);
  const { byUid: txByUid } = useBankTransactionsAll(bankUids, depth);
  // Les relevés sont indexés par uid, la reconstruction raisonne par actif.
  const txByAssetId = React.useMemo(() => {
    const map = {};
    for (const a of bank.accounts) {
      const txs = txByUid[a.uid];
      if (txs && txs.length > 0) map[a.id] = txs;
    }
    return map;
  }, [bank.accounts, txByUid]);

  /* Historique RECONSTRUIT : les soldes bancaires remontés mouvement par
     mouvement, le capital restant dû des crédits recalculé depuis leur
     échéancier, et les autres actifs reportés à plat (cf. lib/patrimoineHistory).
     Les points relevés à l'ouverture de la page ne servent plus que pour le
     passé que cette reconstruction ne couvre pas.

     La courbe suit la vue : en brut, les crédits sont écartés du calcul, comme
     ils le sont du chiffre héros. Un seul contrôle pour les deux — un graphique
     net sous un héros brut ferait lire la même page de deux façons. */
  const allPoints = React.useMemo(
    () => toChartPoints(reconstructHistory(assets, {
      txByAssetId,
      measured: store.history,
      days: periodDays(period),
      gross: view === "brut",
    })),
    [assets, txByAssetId, store.history, period, view],
  );
  /* `windowSeries` mesure la fenêtre depuis le DERNIER point, pas depuis
     aujourd'hui : après quelques jours sans ouvrir la page, « 1S » montre la
     dernière semaine de mesures au lieu d'un graphique vide. */
  const points = React.useMemo(() => windowSeries(allPoints, period), [allPoints, period]);
  // Variation sur la fenêtre affichée, lue sur les points eux-mêmes.
  const change = React.useMemo(
    () => historyChange(points, periodDays(period)),
    [points, period],
  );

  /* Les comptes agrégés arrivent d'un appel réseau. Sans ce garde, la page
     ouvre sur « ajoute un premier actif » — l'écran de bienvenue — pour
     quelqu'un dont tout le patrimoine est déjà là, à une seconde près. */
  if (showSkeleton(bank.loading && assets.length === 0)) {
    return (
      <SkeletonScreen label={t("patrimoine.loading")} gap={24}>
        <SkeletonStats count={3} />
        <SkeletonCard><SkeletonChart /></SkeletonCard>
        <SkeletonCard><SkeletonList rows={5} /></SkeletonCard>
      </SkeletonScreen>
    );
  }

  if (assets.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 36, fontFamily: "var(--font-sans)" }} className="anim-1">
        <h1 style={{ ...TYPE.title2, margin: 0, color: T.text }}>{t("patrimoine.title")}</h1>
        <section style={{ ...CARD, padding: "48px 32px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
          <div style={{ ...TYPE.callout, color: T.textSub, maxWidth: 420 }}>
            {bank.loading ? t("patrimoine.loading") : t("patrimoine.emptyHint")}
          </div>
          {/* Les deux entrées possibles, à égalité : saisir un actif, ou laisser
              la banque le remplir. */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <PillButton variant="primary" onClick={() => setAddingAsset(true)}>
              <Plus size={14} strokeWidth={2} /> {t("patrimoine.assets.add")}
            </PillButton>
            <PillButton variant="ghost" onClick={() => setPage?.("patrimoine-bank")}>
              {t("patrimoine.bank.connect")}
            </PillButton>
          </div>
        </section>

        {addingAsset && <AssetFormModal onClose={() => setAddingAsset(false)} />}
      </div>
    );
  }

  /* « Ajouter un actif » ne prend l'aplat d'encre que s'il est SEUL : à côté de
     « Ajouter une banque », le plein va à la banque — elle remplit la page toute
     seule — et la saisie manuelle passe en secondaire. Deux aplats côte à côte
     se disputaient le regard sans dire lequel était l'action principale. */
  const assetVariant = bank.configured ? "secondary" : "primary";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 36, fontFamily: "var(--font-sans)" }} className="anim-1">
      {/* ═══ 1. EN-TÊTE ═══
          Titre et actions sur une ligne, comme la page Comptes : la page
          commence par ce qu'on y fait. Les DEUX façons de la garnir y sont côte
          à côte — brancher une banque, saisir un actif —, parce que c'est le
          même geste. La banque est masquée sans identifiants Enable Banking :
          la modale n'aurait aucun établissement à proposer. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ ...TYPE.title2, margin: 0, color: T.text }}>{t("patrimoine.title")}</h1>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <PillButton
            variant={assetVariant}
            onClick={() => setAddingAsset(true)}
            style={assetVariant === "secondary" ? { background: FIELD_BG } : undefined}
          >
            <Plus size={14} strokeWidth={2} /> {t("patrimoine.assets.add")}
          </PillButton>
          {bank.configured && (
            <PillButton variant="primary" onClick={() => setAddingBank(true)}>
              <Plus size={14} strokeWidth={2} /> {t("patrimoine.bank.addBank")}
            </PillButton>
          )}
        </div>
      </div>

      {/* ═══ 2. COURBE ═══
          La grammaire de la courbe d'une fiche de compte : la ligne de titre
          porte ce qu'on regarde (net ou brut) et la fenêtre, le chiffre héros
          et sa variation dessous, puis la courbe, posée à même le fond et qui
          file sous la barre latérale. Deux pages qui montrent une valeur dans le
          temps doivent se lire de la même façon. */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, rowGap: 8, minHeight: 32 }}>
          {hasLiabilities ? (
            <button
              type="button"
              onClick={() => setView(view === "net" ? "brut" : "net")}
              aria-label={t(view === "net" ? "patrimoine.showGross" : "patrimoine.showNet")}
              style={{
                ...TYPE.callout, display: "inline-flex", alignItems: "center", gap: 4,
                border: "none", background: "transparent", padding: 0, cursor: "pointer",
                fontFamily: "inherit", color: T.text, whiteSpace: "nowrap",
              }}
            >
              {t(view === "net" ? "patrimoine.netWorth" : "patrimoine.grossWorth")}
              <ChevronDown size={14} strokeWidth={1.75} color={T.textMut} />
            </button>
          ) : (
            <span style={{ ...TYPE.callout, color: T.text, whiteSpace: "nowrap" }}>
              {t("patrimoine.netWorth")}
            </span>
          )}
          {/* Tant qu'il n'y a pas de courbe, pas de fenêtre : des pastilles sur
              un point unique seraient un contrôle sans effet. */}
          {allPoints.length > 1 && (
            <PeriodPills
              value={period}
              onChange={setPeriod}
              options={HISTORY_PERIODS.map((p) =>
                p.id === PERIOD_ALL ? { ...p, label: t("patrimoine.periodAll") } : p,
              )}
            />
          )}
        </div>

        {/* La variation sur la fenêtre, collée au chiffre héros : c'est son
            MOUVEMENT qui ajoute quelque chose au patrimoine du jour — des
            mini-KPI brut / passifs / net le répétaient trois fois. */}
        <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: "4px 14px", minHeight: 72, padding: "17px 0 18px", boxSizing: "border-box" }}>
          <HeroAmount value={heroValue} />
          {change && <PeriodChange change={change} period={period} />}
        </div>

        <PnlChart points={points} />
        {points.length < 2 && (
          <div style={{ ...TYPE.body, color: T.textMut }}>{t("patrimoine.historyHint")}</div>
        )}
      </div>

      {/* ═══ 3. ACTIF ═══
          UNE carte, coupée de filets, comme le tableau des catégories du
          budget : une carte par classe, plus une carte par compte dans chacune,
          empilaient trois niveaux de fond pour une seule liste. La classe reste
          un accordéon ; ses comptes se lisent en retrait sous elle. */}
      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 32 }}>
          <span style={{ ...TYPE.callout, color: T.text, flex: 1 }}>{t("patrimoine.assetsSection")}</span>
          <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut }}>{assets.length}</span>
        </div>

        <div style={{ ...CARD, padding: 0 }}>
          <div style={{
            display: "flex", alignItems: "center", gap: 16, padding: "12px 20px",
            ...TYPE.caption2, textTransform: "uppercase", color: T.textMut,
          }}>
            <span style={{ flex: 2, minWidth: 0 }}>{t("patrimoine.colName")}</span>
            {!compact && <span style={{ width: COL_SHARE, flexShrink: 0, textAlign: "right" }}>{t("patrimoine.colShare")}</span>}
            <span style={{ width: COL_VALUE, flexShrink: 0, textAlign: "right" }}>{t("patrimoine.colValue")}</span>
            {!compact && <span style={{ width: COL_GAIN, flexShrink: 0, textAlign: "right" }}>{t("patrimoine.colGain")}</span>}
          </div>

          {sections.map(({ cls, assets: list, total }) => (
            <ClassSection
              key={cls.slug}
              cls={cls}
              assets={list}
              total={total}
              positiveTotal={positiveTotal}
              compact={compact}
              /* Les passifs ouvrent leur page dédiée et non la page de classe :
                 elle porte l'échéancier, la charge mensuelle et le simulateur,
                 là où une page de classe ne sait qu'aligner des valeurs. Depuis
                 que « Crédits » n'est plus dans la navigation, c'est aussi le
                 chemin qui y mène. */
              onOpenClass={() => {
                if (cls.slug === "passifs") return setPage?.("patrimoine-liabilities");
                setSelectedClassSlug?.(cls.slug);
                setPage?.("patrimoine-class");
              }}
              onOpenAsset={(id) => { setSelectedAssetId?.(id); setPage?.("patrimoine-asset"); }}
            />
          ))}
        </div>
      </section>

      {/* ═══ 4. LE MOIS ═══
          Le réalisé et le prévu, CÔTE À CÔTE : c'est la seule disposition où on
          les compare vraiment. Colonnes ÉGALES et deux cartes bâties pareil —
          une colonne plus large aurait donné du poids à l'un des deux chiffres.
          En dessous du bureau, les deux s'empilent. */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: twoCols ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)",
          gap: 20,
          alignItems: "stretch",
        }}
      >
        <SpendingByCategory accounts={bank.accounts} assets={store.assets} />
        <BudgetSummary onOpen={() => setPage?.("budget")} />
      </div>

      {addingAsset && <AssetFormModal onClose={() => setAddingAsset(false)} />}
      {addingBank && <BankFormModal onClose={() => setAddingBank(false)} />}
    </div>
  );
}

/**
 * Variation du patrimoine sur la fenêtre affichée : le montant d'abord, son
 * pourcentage ensuite, puis l'horizon en toutes lettres — même lecture que le
 * delta du chiffre héros d'un compte (la somme gagnée avant le ratio).
 *
 * Quand l'historique est plus court que la fenêtre demandée (« 1A » sur trois
 * semaines de points), l'horizon annoncé serait faux : on dit alors « sur tout
 * l'historique connu » plutôt que « sur 1 an ».
 */
function PeriodChange({ change, period }) {
  // Moins de deux points : rien à comparer. Le hint sous la courbe dit déjà
  // pourquoi elle est vide, inutile d'ajouter un tiret ici.
  if (!change) return <span />;

  const { abs, pct, partial } = change;
  const color = abs > 0 ? T.pnlPos : abs < 0 ? T.pnlNeg : T.textSub;
  const Icon = abs >= 0 ? ArrowUpRight : ArrowDownRight;
  const horizon = partial
    ? t("patrimoine.changeShort")
    : period === PERIOD_ALL
      ? t("patrimoine.changeAll")
      : t("patrimoine.changeOver").replace("{period}", t(`patrimoine.period.${period}`));

  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap",
      fontSize: 13, fontWeight: 500, lineHeight: 1, whiteSpace: "nowrap",
      fontVariantNumeric: "tabular-nums", color,
    }}>
      <span>{fmt(abs, true)}</span>
      {/* Sans base de calcul (patrimoine parti de zéro), la flèche seule : des
          parenthèses vides se liraient comme une valeur manquante. */}
      {pct != null ? (
        <span style={{ display: "inline-flex", alignItems: "center" }}>
          <span>(</span>
          <Icon size={15} strokeWidth={1.75} style={{ margin: "0 1px" }} />
          <span>{Math.abs(pct).toFixed(2)}%</span>
          <span>&nbsp;)</span>
        </span>
      ) : (
        <Icon size={15} strokeWidth={1.75} />
      )}
      <span style={{ color: T.textMut, fontWeight: 400 }}>{horizon}</span>
    </span>
  );
}

/**
 * Dépenses par poste, tous comptes agrégés confondus.
 *
 * Le pendant RÉALISÉ du budget prévisionnel affiché À CÔTÉ : mêmes postes, mêmes
 * teintes (cf. `lib/bank/categories`), et la même forme — deux anneaux qui se
 * lisent l'un contre l'autre, le dépensé en face du prévu. C'est la comparaison
 * qui commande la forme : un diagramme de flux disait plus de choses, mais plus
 * rien de commun avec l'anneau d'à côté.
 *
 * L'anneau est SEUL dans sa carte, sans légende : les noms des postes se lisent
 * au survol, au centre. C'est le prix de la demi-largeur, et le détail chiffré
 * est sur la page Cashflow, à un clic de là.
 *
 * La fenêtre est FIXE : le mois en cours, du 1er à aujourd'hui. C'est celle du
 * budget d'à côté — un plan mensuel en face de trois mois de dépenses n'aurait
 * rien dit —, et elle se sert dans le cache que la courbe du patrimoine remplit
 * déjà : ce bloc ne coûte aucune requête de plus.
 *
 * Rien ne s'affiche sans compte agrégé : la répartition des dépenses n'a pas de
 * saisie manuelle derrière elle, un état vide serait un contrôle sans matière.
 */
function SpendingByCategory({ accounts, assets = [] }) {
  /* Le MOIS EN COURS, et rien d'autre : la carte d'à côté montre un budget
     mensuel, et deux fenêtres différentes côte à côte donnaient deux chiffres
     qu'on croyait comparables. Les pastilles qui la réglaient sont donc parties
     — le reste du relevé se découpe sur la page Cashflow, qui a la place de dire
     de quelle fenêtre elle parle. */
  const days = periodDays("1M");
  // Même règle que la courbe : sous 90 jours il n'y a rien de plus à demander.
  const depth = depthOf(days) <= 90 ? 90 : days;

  const uids = React.useMemo(() => accounts.map((a) => a.uid), [accounts]);
  const { byUid, loading } = useBankTransactionsAll(uids, depth);

  /* Les relevés de tous les comptes mis bout à bout, virements entre ses propres
     comptes retirés (cf. `lib/bank/internalTransfers`), puis recadrés sur la
     fenêtre. Le retrait passe AVANT le recadrage : une paire débit/crédit peut
     enjamber le bord du mois. */
  const owned = React.useMemo(
    () => ownedBankSlugs([...assets, ...accounts]),
    [assets, accounts],
  );
  const txs = React.useMemo(
    () => withinDays(mergeWithoutInternalTransfers(byUid, uids, owned), days),
    [byUid, uids, owned, days],
  );

  const { slices, total } = React.useMemo(() => spendingByCategory(txs), [txs]);

  /* Les teintes viennent du BUDGET de l'utilisateur, et non d'une copie figée de
     ses couleurs par défaut : les deux anneaux sont voisins sur cette page, et
     une catégorie recolorée dans la page Budget doit suivre ici. Chaque poste
     prend la couleur de la catégorie de budget dont il relève, les postes
     secondaires d'une même famille en recevant une variante (cf.
     `spendingPalette`). Sans budget saisi, on retombe sur la palette de
     `lib/bank/categories`. */
  const [budgetStore] = useCloudState(BUDGET_STORAGE_KEY, BUDGET_CLOUD_KEY, null);
  const palette = React.useMemo(() => {
    const plan = primaryPlan(budgetStore);
    const couleurs = {};
    for (const it of plan?.items || []) if (it.color) couleurs[it.id] = it.color;
    return spendingPalette(couleurs);
  }, [budgetStore]);

  if (accounts.length === 0) return null;

  const parts = slices.map((s) => ({
    id: s.id,
    label: t(categoryLabelKey(s.id)),
    color: palette[s.id] || s.color,
    pct: s.pct,
    amount: s.amount,
  }));

  /* Les mêmes règles de légende que l'aperçu du budget d'à côté : les quatre
     plus grosses parts nommées, le reste compté. Ici l'ordre est déjà celui des
     montants — `spendingByCategory` trie —, alors que le budget garde l'ordre de
     saisie et doit trier lui-même. */
  const shown = parts.slice(0, 4);
  const others = parts.length - shown.length;

  return (
    /* La carte est calquée sur l'aperçu du budget d'à côté : un intitulé et un
       chiffre en tête, l'anneau de même taille, la légende en dessous. Les deux
       répondent à la même question à un temps près — ce qu'on a dépensé, ce
       qu'on avait prévu de dépenser —, et deux cartes de formes différentes
       demandaient de réapprendre à lire en passant de l'une à l'autre.

       À droite de l'intitulé, le MOIS : sans pastilles de période, rien d'autre
       ne dit de quelle fenêtre le total parle. */
    <section style={{ ...CARD, padding: 24, display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{t("patrimoine.spending.monthly")}</span>
          <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{fmt(total)}</span>
        </div>
        <span style={{ ...TYPE.label, color: T.textMut, textTransform: "capitalize" }}>
          {monthLabel()}
        </span>
      </div>

      {/* Chargement à vide seulement : dès qu'un relevé est arrivé, on montre
          la répartition et elle se précise compte par compte. */}
      {slices.length === 0 ? (
        loading ? <SkeletonList rows={4} avatar={false} /> : (
          <div style={{ ...TYPE.body, color: T.textSub }}>{t("patrimoine.spending.empty")}</div>
        )
      ) : (
        <>
          <AllocationChart
            kind="ring"
            parts={parts}
            scale={100}
            ariaLabel={t("patrimoine.spending.aria")}
            size={150}
            thickness={18}
            centreLabel={t("patrimoine.spending.centre")}
            centreValue={total}
            showPct={false}
            formatValue={(v) => fmt(v)}
          />
          <Legend items={shown} others={others} />
        </>
      )}
    </section>
  );
}

/**
 * Légende d'un anneau : les plus grosses parts nommées, le reste compté. Une
 * ligne par poste et non un nuage de pastilles : le montant se lit dans la même
 * colonne d'une ligne à l'autre, et les deux cartes du bas s'alignent.
 */
function Legend({ items, others }) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {items.map((p) => (
        <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: `1px solid ${HAIRLINE}` }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, boxShadow: dotRing(p.color), flexShrink: 0 }} />
          <span style={{ ...TYPE.body, flex: 1, minWidth: 0, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.label}</span>
          <span style={{ ...TYPE.body, ...TABULAR, color: T.textSub }}>{fmt(p.amount)}</span>
        </li>
      ))}
      {others > 0 && (
        <li style={{ ...TYPE.label, color: T.textMut, padding: "7px 0", borderTop: `1px solid ${HAIRLINE}` }}>
          {t("patrimoine.budgetOthers").replace("{n}", String(others))}
        </li>
      )}
    </ul>
  );
}

/**
 * Aperçu du budget PRINCIPAL (le premier plan de la page Budget, cf.
 * lib/budgetPlans.ts). Le plan actif de la page Budget n'est qu'un état de
 * navigation : la synthèse changerait de budget selon le dernier onglet ouvert.
 *
 * Le renvoi vers la page Budget est posé au BAS de la carte : c'est après avoir
 * lu l'aperçu qu'on décide d'aller le modifier.
 */
function BudgetSummary({ onOpen }) {
  const [store] = useCloudState(BUDGET_STORAGE_KEY, BUDGET_CLOUD_KEY, null);
  const plan = primaryPlan(store);
  const { income, totalPct, rest, over, rows } = planTotals(plan);

  const openButton = (
    <PillButton variant="secondary" onClick={onOpen} style={{ alignSelf: "flex-start", marginTop: "auto", background: FIELD_BG }}>
      {t("patrimoine.openBudget")}
    </PillButton>
  );

  /* Budget jamais ouvert : il n'y a rien à montrer, et un aperçu à zéro
     laisserait croire à un budget vide plutôt qu'à un budget absent. On garde
     alors le renvoi vers la page, qui créera le premier plan. */
  if (!plan) {
    return (
      <section style={{ ...CARD, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ ...TYPE.body, color: T.textSub, maxWidth: 520 }}>
          {t("patrimoine.budgetHint")}
        </div>
        {openButton}
      </section>
    );
  }

  // Au-delà de 100 %, l'anneau se normalise sur le total : il reste plein et
  // les proportions restent comparables entre elles (même règle que la page).
  const barScale = Math.max(totalPct, 100);
  // Les plus grosses parts d'abord : c'est ce qui structure un budget.
  const top = [...rows].sort((a, b) => b.pct - a.pct);
  const shown = top.slice(0, 4).map((r) => ({ ...r, color: r.color || T.textMut }));
  const others = top.length - shown.length;

  return (
    <section style={{ ...CARD, padding: 24, display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{t("patrimoine.budgetIncome")}</span>
          <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{fmt(income)}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-end" }}>
          <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>
            {over ? t("patrimoine.budgetOver") : t("patrimoine.budgetRest")}
          </span>
          <span style={{ ...TYPE.headline, ...TABULAR, fontWeight: 600, color: over ? T.pnlNeg : T.text }}>
            {fmt(Math.abs(rest))}
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div style={{ ...TYPE.body, color: T.textSub }}>{t("patrimoine.budgetEmpty")}</div>
      ) : (
        <>
          <AllocationChart
            kind="ring"
            parts={top.map((r) => ({
              id: r.id,
              label: r.label,
              color: r.color || T.textMut,
              pct: r.pct,
              amount: r.amount,
            }))}
            scale={barScale}
            ariaLabel={t("budget.barAria").replace("{pct}", String(Math.round(totalPct * 10) / 10))}
            size={150}
            thickness={18}
            centreLabel={t("budget.allocated")}
            centreValue={rows.reduce((s, r) => s + r.amount, 0)}
            centreTone={over ? T.pnlNeg : undefined}
            formatValue={(v) => fmt(v)}
          />
          <Legend items={shown} others={others} />
        </>
      )}

      {openButton}
    </section>
  );
}


/**
 * Une classe dans le tableau de l'actif : sa rangée agrégée, puis ses comptes.
 *
 * Le dépliage passe par `grid-template-rows: 0fr → 1fr` comme dans l'original :
 * la hauteur s'anime sans qu'on ait à la mesurer, et le geste reste
 * interruptible. Le nom de la classe est un bouton distinct du chevron — il
 * ouvre la page de la classe, là où le chevron ne fait que déplier.
 */
function ClassSection({ cls, assets, total, positiveTotal, compact, onOpenClass, onOpenAsset }) {
  /* Ouvert d'emblée : la page n'a que quelques classes, et replié on n'y voyait
     que des totaux — il fallait un clic par classe pour retrouver ses comptes,
     qui sont ce qu'on vient lire. Le chevron sert donc à masquer une classe dont
     on ne s'occupe pas, pas à révéler la liste. */
  const [open, setOpen] = React.useState(true);
  const panelId = `patrimoine-classe-${cls.slug}`;
  const share = shareOf(total, positiveTotal);

  const classGains = assets.map(assetGain).filter((g) => g !== null);
  const classGain = classGains.length > 0 ? classGains.reduce((s, g) => s + g, 0) : null;

  return (
    <div style={{ borderTop: `1px solid ${HAIRLINE}` }}>
      {/* La rangée de classe se distingue par sa GRAISSE et un voile léger,
          pas par une carte à elle : c'est un intertitre du tableau. */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "10px 20px 10px 12px", background: FIELD_BG_SOFT }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, flex: 2, minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={t(open ? "patrimoine.collapseClass" : "patrimoine.expandClass").replace("{name}", t(cls.labelKey))}
            style={{
              width: 28, height: 28, flexShrink: 0, borderRadius: 999, border: "none",
              background: "transparent", color: T.textMut, cursor: "pointer",
              display: "inline-flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <ChevronRight
              size={16}
              strokeWidth={1.75}
              style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 200ms var(--ease-out, ease)" }}
            />
          </button>
          <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: cls.color, boxShadow: dotRing(cls.color), flexShrink: 0, marginRight: 4 }} />
          <button
            type="button"
            onClick={onOpenClass}
            style={{
              ...TYPE.callout, fontWeight: 600, minWidth: 0, border: "none", background: "transparent", padding: 0,
              cursor: "pointer", fontFamily: "inherit",
              color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}
          >
            {t(cls.labelKey)}
          </button>
          <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut, flexShrink: 0 }}>{assets.length}</span>
        </span>

        {!compact && (
          <span style={{ ...TYPE.callout, ...TABULAR, width: COL_SHARE, flexShrink: 0, textAlign: "right", color: T.textSub }}>
            {share === null ? "—" : `${Math.round(share)} %`}
          </span>
        )}
        <span style={{
          ...TYPE.callout, ...TABULAR, fontWeight: 600, width: COL_VALUE, flexShrink: 0, textAlign: "right",
          color: total < 0 ? T.pnlNeg : T.text,
        }}>
          {fmt(total)}
        </span>
        {!compact && (
          <span style={{
            ...TYPE.callout, ...TABULAR, fontWeight: 500, width: COL_GAIN, flexShrink: 0, textAlign: "right",
            color: classGain === null ? T.textMut : classGain >= 0 ? T.pnlPos : T.pnlNeg,
          }}>
            {classGain === null ? "—" : fmt(classGain, true)}
          </span>
        )}
      </div>

      <div
        id={panelId}
        style={{
          display: "grid",
          gridTemplateRows: open ? "1fr" : "0fr",
          transition: "grid-template-rows 200ms var(--ease-out, ease)",
        }}
      >
        <div style={{ overflow: "hidden" }}>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {assets.map((a) => {
              const value = assetValue(a);
              const gain = assetGain(a);
              const aShare = shareOf(value, positiveTotal);
              return (
                <li key={a.id} style={{ borderTop: `1px solid ${HAIRLINE}` }}>
                  <button
                    type="button"
                    onClick={() => onOpenAsset(a.id)}
                    style={{
                      display: "flex", alignItems: "center", gap: 16, width: "100%",
                      /* 46 px à gauche : le compte s'aligne sous la PASTILLE de
                         sa classe, ce qui dit l'appartenance sans trait. */
                      padding: "10px 20px 10px 46px", border: "none", background: "transparent",
                      cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                      transition: "background 120ms ease",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = FIELD_BG_SOFT; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 12, flex: 2, minWidth: 0 }}>
                      {/* Logo de l'établissement quand on le connaît — un actif
                          saisi à la main y a droit aussi. À défaut, les
                          initiales sur la teinte de la classe. */}
                      <AssetAvatar asset={a} size={32} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ ...TYPE.callout, display: "block", color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {a.name}
                        </span>
                        <span style={{ ...TYPE.label, display: "block", color: T.textMut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {a.institution || t(assetTypeKey(a.type))}
                        </span>
                      </span>
                    </span>

                    {!compact && (
                      <span style={{ ...TYPE.body, ...TABULAR, width: COL_SHARE, flexShrink: 0, textAlign: "right", color: T.textMut }}>
                        {aShare === null ? "—" : `${Math.round(aShare)} %`}
                      </span>
                    )}
                    <span style={{
                      ...TYPE.callout, ...TABULAR, width: COL_VALUE, flexShrink: 0, textAlign: "right",
                      color: value < 0 ? T.pnlNeg : T.text,
                    }}>
                      {fmt(value)}
                    </span>
                    {!compact && (
                      <span style={{
                        ...TYPE.body, ...TABULAR, width: COL_GAIN, flexShrink: 0, textAlign: "right",
                        color: gain === null ? T.textMut : gain >= 0 ? T.pnlPos : T.pnlNeg,
                      }}>
                        {gain === null ? "—" : fmt(gain, true)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
