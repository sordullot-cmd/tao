"use client";

import React from "react";
import { T, HAIRLINE } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { TAG_COLORS } from "@/lib/ui/tradingColors";
import { CARD, downsampleLTTB, sparklineBudget } from "@/components/ui/da";
import { accountBrandColor, brandColor } from "@/lib/ui/brandColors";
import {
  LogoTile, PassFundedButton,
  RowIconButton,
} from "@/components/ui/accountRows";
import { fmt } from "@/lib/ui/format";
import { getCurrencySymbol } from "@/lib/userPrefs";

import { t, useLang } from "@/lib/i18n";

const fmtNoCents = (n) => {
  const sym = getCurrencySymbol();
  const v = Math.round(Number(n) || 0);
  const prefix = v < 0 ? "-" : "";
  return `${prefix}${sym}${Math.abs(v).toLocaleString("en-US")}`;
};
import { Plus, Trophy, Wallet, Users, Target as TargetIcon, Pencil, Trash2, Check, Calendar, Building2 } from "lucide-react";
import { isPlaceholderAccount } from "@/lib/utils/placeholderAccount";
import { isArchivedAccount, ARCHIVED_VIEW_ID } from "@/lib/utils/archivedAccounts";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { RoadmapSection } from "@/components/pages/ScalingPage";
import { PropFirmModal, AccountModal, ConfirmModal, firmErrorLabel } from "@/components/modals/AccountModals";
import { resolveRules, readFundedMeta, deleteTradingAccount, deleteFirm, passAccountToFunded } from "@/lib/propFirms";
import { CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, normalizeStore, payoutsByAccount, progressByAccount, isFailedAccount } from "@/lib/accountContracts";
import { refreshTradesCache } from "@/lib/tradesCache";
import { resolvePlatformIcon, platformName } from "@/lib/brokers/platforms";
import { firmLogo } from "@/lib/accountBrand";
import { FIELD_BG as DA_FIELD_BG } from "@/lib/ui/tokens";
import { Modal as DAModal, PillButton as DAPillButton, PreviewLine, PreviewRule } from "@/components/ui/form";
import { SkeletonScreen, SkeletonCard, SkeletonList, SkeletonHero, SkeletonToolbar, Skeleton, showSkeleton } from "@/components/ui/Skeleton";


/* ─── Couleurs encore absentes de lib/ui/tokens.ts ───────────────────────────
   Définies ici en CSS vars (avec repli clair) pour ne pas casser le thème
   sombre. À remonter dans lib/ui/tokens.ts quand la DA les tranchera. */
// TODO token DA : `textInverted` — texte posé sur un aplat T.text.
//   clair #FFFFFF / sombre #0D0D0D (la var existe déjà dans globals.css).
// TODO token DA : `onSolid` — texte posé sur un aplat de couleur pleine
//   (vert/rouge d'action). clair #FFFFFF / sombre #FFFFFF.
const ON_SOLID = "var(--color-on-solid, #FFFFFF)";
// TODO token DA : `scrim` — voile derrière les modales.
//   clair rgba(0,0,0,.45) / sombre rgba(0,0,0,.62).

/* ─── Métadonnées funded (localStorage uniquement, pas de migration DB) ──
   Stocke par account.id : date de passage funded + paramètres (target, DD, payout).
   Permet de "remettre le PnL à 0" en n'agrégeant que les trades datés après
   funded_at, et d'afficher DD restant + payout dispo sur la carte.
   Le lecteur vit dans lib/propFirms (readFundedMeta), partagé avec la page
   détail d'une firme pour que « Payout dispo » y soit calculé pareil. */

// Cible/DD inférés depuis la taille du compte (6 % target / 5 % DD) —
// seuils uniformes, voir lib/propFirms.
const inferEvalParams = (capital) => resolveRules(capital);

const parseEvalSize = (size) => {
  if (size == null) return null;
  const m = String(size).match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return null;
  const num = parseFloat(m[1]);
  const unit = (m[2] || "").toLowerCase();
  if (unit === "k") return num * 1000;
  if (unit === "m") return num * 1000000;
  return num;
};

export default function AccountsPage({ accountsLoading = false, accounts = [], trades = [], setPage, selectedAccountIds = [], setSelectedAccountDetailId, setAccounts, firms = [], setFirms, userId, archivedMeta = {}, setArchivedMeta }) {
  useLang();
  const notPlaceholder = (accounts || []).filter((a) => !isPlaceholderAccount(a.id));
  const firmById = React.useMemo(() => new Map((firms || []).map((f) => [f.id, f])), [firms]);
  // Modales de création : la firme (objet parent) et le compte isolé sont deux
  // parcours distincts, séparés de l'import de trades.
  const [creatingFirm, setCreatingFirm] = React.useState(false);
  // `null` = modale fermée ; sinon { firmId } — "" pour un compte isolé, l'id de
  // la firme quand la création part du bouton d'une ligne de firme.
  const [creatingAccount, setCreatingAccount] = React.useState(null);
  /* Filtre de la grille des comptes : par type, échecs à part. */
  const [accountFilter, setAccountFilter] = React.useState("all");
  /* Modification : les mêmes modales que la création, en mode édition. Un
     compte se modifiait jusqu'ici depuis la page de sa firme uniquement — et
     un compte hors firme, nulle part. */
  const [editingAccount, setEditingAccount] = React.useState(null);
  const [editingFirm, setEditingFirm] = React.useState(null);
  /* Rattachement d'un compte qui EXISTE déjà à une firme existante : `null` =
     fermée, sinon la firme d'accueil. Le geste part de la firme (sa ligne
     dépliée), là où la question se pose — la modale du compte reste le chemin
     inverse, un compte à la fois. */
  // Comptes actifs (grille principale + KPI) vs comptes eval archivés (section
  // dédiée en bas). Un compte archivé garde ses trades mais son P&L ne compte
  // plus dans les totaux du site.
  const visibleAccounts = notPlaceholder.filter((a) => !isArchivedAccount(a.id, archivedMeta));

  /* Contrats des comptes (objectifs, retraits enregistrés) — même magasin que
     la carte de la page d'un compte, donc mêmes chiffres des deux côtés. */
  const [contractStore] = useCloudState(CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, {});
  /* Comptes dont le plancher a été touché : même calcul que la carte du
     compte, pour qu'aucune des deux pages ne dise « en vie » quand l'autre dit
     « en échec ». */
  const progressStates = React.useMemo(
    () => progressByAccount(notPlaceholder, trades, normalizeStore(contractStore), firmById),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- notPlaceholder est refait à chaque rendu ; `accounts` est sa source
    [accounts, trades, contractStore, firmById],
  );
  const isFailed = React.useCallback(
    /* Le type « failed » posé par la coquille, ou le plancher touché à
       l'instant — avant que la bascule n'ait fait l'aller-retour en base. */
    (acc) => !!(acc && (isFailedAccount(acc) || progressStates.get(acc.id)?.breached)),
    [progressStates],
  );
  /* Un compte en échec ne se trade plus : il sort de sa firme et des « plus
     actifs », où il prenait la place d'un compte vivant, pour n'apparaître que
     dans son propre groupe en bas de la liste. Il reste dans les totaux — ses
     pertes ont bien eu lieu. */
  const failedAccounts = visibleAccounts.filter(isFailed);
  const liveAccounts = visibleAccounts.filter((a) => !isFailed(a));
  // Comptes eval passés : le compte a été SUPPRIMÉ de la base, on le
  // reconstruit à partir des métadonnées d'archivage (nom, taille, trade_ids).
  const archivedAccounts = React.useMemo(
    () => Object.entries(archivedMeta || {}).map(([id, m]) => ({
      id,
      name: m?.name || "Compte",
      broker: m?.broker || null,
      eval_account_size: m?.eval_account_size || null,
      account_type: "eval",
      trade_ids: Array.isArray(m?.trade_ids) ? m.trade_ids : [],
      archived_at: m?.archived_at || null,
    })),
    [archivedMeta]
  );
  const [fundedMeta, setFundedMeta] = React.useState(() => readFundedMeta());

  // Passage funded : on crée un tout nouveau compte funded vierge (P&L à 0, MÊME
  // nom que l'eval, sans suffixe), puis on SUPPRIME le compte eval de la base
  // (il disparaît donc de partout : sélecteurs, page Add Trade, réglages…).
  // Les trades de l'eval sont conservés (FK ON DELETE SET NULL) et restitués
  // dans la carte agrégée « Comptes eval passés » via leurs trade_ids ; ils
  // restent aussi dans la page Stratégies (mapping par trade, pas par compte).
  const [passing, setPassing] = React.useState(null); // id du compte en cours de passage
  const [confirmFunded, setConfirmFunded] = React.useState(null); // compte en attente de confirmation
  const passToFunded = async (acc) => {
    if (!acc || passing) return;
    setPassing(acc.id);
    try {
      if (!userId) { console.error("⚠️ passToFunded: pas d'utilisateur connecté"); return; }
      const evalTradeIds = (trades || [])
        .filter(t => t.account_id === acc.id)
        .map(t => t.id)
        .filter(Boolean);
      const { funded, archive } = await passAccountToFunded(acc, evalTradeIds, userId);
      setArchivedMeta?.(prev => ({ ...(prev || {}), [acc.id]: archive }));
      setAccounts?.(prev => [funded, ...(prev || []).filter(a => a.id !== acc.id)]);
    } catch (e) {
      console.error("⚠️ passToFunded exception:", e);
    } finally {
      setPassing(null);
    }
  };

  /* Suppression d'un compte, depuis la liste « Tous les comptes ».
     `deleteTradingAccount` supprime le compte ET ses trades (l'un sans l'autre
     laisserait des trades orphelins qui continueraient de peser dans certains
     agrégats) : d'où la confirmation, l'action est irréversible. */
  const [confirmDelete, setConfirmDelete] = React.useState(null); // compte visé
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const removeAccount = async () => {
    if (!confirmDelete) return;
    /* Sans identifiant de session, la requête Supabase serait refusée : on le
       dit au lieu de sortir en silence — c'est ce qui donnait un bouton
       « Supprimer » sans effet ni message. */
    if (!userId) { setDeleteError(t("accountsPage.err.noSession")); return; }
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteTradingAccount(confirmDelete.id, userId);
      setAccounts?.((prev) => (prev || []).filter((a) => a.id !== confirmDelete.id));
      /* Les trades partent avec le compte : sans re-synchro du cache local,
         useTrades() continuerait de les servir (et les KPI de la page les
         compteraient) jusqu'à un rechargement complet. */
      await refreshTradesCache(userId);
      setConfirmDelete(null);
    } catch (e) {
      setDeleteError(firmErrorLabel(e));
    } finally {
      setDeleting(false);
    }
  };

  /* Suppression d'une firme, depuis la même liste. Deux portées possibles :
     détacher ses comptes (ils redeviennent des comptes personnels) ou les
     supprimer avec elle — d'où la case à cocher dans la confirmation. Même
     choix que sur la page de la firme, pour que les deux entrées se comportent
     pareil. */
  const [confirmFirmDelete, setConfirmFirmDelete] = React.useState(null); // firme visée
  const [deleteFirmAccounts, setDeleteFirmAccounts] = React.useState(false);
  const removeFirm = async () => {
    if (!confirmFirmDelete) return;
    if (!userId) { setDeleteError(t("accountsPage.err.noSession")); return; }
    setDeleting(true);
    setDeleteError("");
    try {
      const firmId = confirmFirmDelete.id;
      await deleteFirm(firmId, userId, { deleteAccounts: deleteFirmAccounts });
      setFirms?.((prev) => (prev || []).filter((f) => f.id !== firmId));
      setAccounts?.((prev) => (prev || []).flatMap((a) => {
        if (a.firm_id !== firmId) return [a];
        // Comptes conservés : ils perdent leur rattachement, pas leurs données.
        return deleteFirmAccounts ? [] : [{ ...a, firm_id: null }];
      }));
      if (deleteFirmAccounts) await refreshTradesCache(userId);
      setConfirmFirmDelete(null);
      setDeleteFirmAccounts(false);
    } catch (e) {
      setDeleteError(firmErrorLabel(e));
    } finally {
      setDeleting(false);
    }
  };

  // Taille de compte partagée avec la roadmap (même clé Supabase).
  const [simState, setSimState] = useCloudState("tao_scaling_sim", "scaling_sim", {
    capitalSize: 50000, pctMonthly: 5, accountsTarget: 3, weeksPerEval: 7,
  });
  const capitalSize = simState?.capitalSize || 50000;
  const setCapitalSize = (v) => setSimState(prev => ({ ...(prev || {}), capitalSize: v }));

  const stats = React.useMemo(() => {
    const map = new Map();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    // Stats des comptes actifs (les comptes eval passés sont supprimés de la
    // base et gérés séparément via `archivedStats`, à partir des trade_ids).
    for (const acc of notPlaceholder) {
      map.set(acc.id, {
        trades: 0, wins: 0, losses: 0, pnl: 0, monthlyPnl: 0,
        peak: 0, maxDD: 0,
        // Stats spécifiques à la période funded (depuis funded_at)
        fundedTrades: 0, fundedWins: 0, fundedLosses: 0, fundedPnl: 0, fundedPeak: 0, fundedDD: 0,
      });
    }
    // Pré-trie les trades par date pour calculer le drawdown funded correctement
    const sortedTrades = [...(trades || [])].sort((a, b) => {
      const da = new Date(a.date || a.entry_time || 0).getTime();
      const db = new Date(b.date || b.entry_time || 0).getTime();
      return da - db;
    });
    // Index des comptes funded pour savoir si on doit alimenter les stats funded.
    // Si funded_at n'existe pas (compte créé directement en funded), on
    // compte tous les trades — sinon uniquement ceux après funded_at.
    const accById = new Map(notPlaceholder.map(a => [a.id, a]));
    for (const tr of sortedTrades) {
      const s = map.get(tr.account_id);
      if (!s) continue;
      const pnl = Number(tr.pnl) || 0;
      s.trades += 1;
      s.pnl += pnl;
      if (s.pnl > s.peak) s.peak = s.pnl;
      const gdd = s.peak - s.pnl;
      if (gdd > s.maxDD) s.maxDD = gdd;
      if (pnl > 0) s.wins += 1;
      else if (pnl < 0) s.losses += 1;
      const td = new Date(tr.date || 0).getTime();
      if (!isNaN(td) && td >= monthStart) s.monthlyPnl += pnl;
      // Stats funded — actives dès que account_type === "funded"
      const acc = accById.get(tr.account_id);
      if (acc && (acc.account_type || "live") === "funded") {
        const meta = fundedMeta[tr.account_id];
        const fundedAt = meta?.funded_at ? new Date(meta.funded_at).getTime() : 0;
        if (!isNaN(td) && td >= fundedAt) {
          s.fundedTrades += 1;
          s.fundedPnl += pnl;
          if (pnl > 0) s.fundedWins += 1;
          else if (pnl < 0) s.fundedLosses += 1;
          if (s.fundedPnl > s.fundedPeak) s.fundedPeak = s.fundedPnl;
          const dd = s.fundedPeak - s.fundedPnl;
          if (dd > s.fundedDD) s.fundedDD = dd;
        }
      }
    }
    return map;
  }, [notPlaceholder, trades, fundedMeta]);

  const totals = React.useMemo(() => {
    // Totaux du site = comptes actifs uniquement (les eval archivés et les
    // comptes en échec en sont exclus : leur P&L n'apparaît que sur leur
    // propre carte / détail, et dans le groupe « Comptes échoués »).
    // Le « Total financé » écarte en plus les eval : un capital d'évaluation
    // n'est pas encore confié par la firme, l'additionner gonflait le chiffre
    // héros d'argent que le trader ne gère pas. Les repères (P&L, capital,
    // trades) restent sur tous les comptes actifs.
    let trades = 0, pnl = 0, wins = 0, capital = 0, fundedCapital = 0, fundedPnl = 0;
    for (const acc of liveAccounts) {
      const s = stats.get(acc.id);
      const type = acc.account_type || "live";
      const size = parseEvalSize(acc.eval_account_size) || 0;
      if (s) { trades += s.trades; pnl += s.pnl; wins += s.wins; }
      capital += size;
      if (type === "eval") continue;
      fundedCapital += size;
      // Même règle que la ligne Prop Firms : un funded ne compte que ses
      // trades depuis son passage funded.
      if (s) fundedPnl += type === "funded" ? s.fundedPnl : s.pnl;
    }
    return { trades, pnl, wins, capital, fundedCapital, fundedPnl, accounts: liveAccounts.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- liveAccounts est refait à chaque rendu ; ses sources sont listées
  }, [stats, visibleAccounts, progressStates]);


  const onOpenDetail = (id) => {
    setSelectedAccountDetailId?.(id);
    setPage?.("account-detail");
  };


  // Agrégats par firme, calculés depuis les comptes actifs de la firme.
  const firmSummaries = React.useMemo(() => {
    return (firms || []).map((firm) => {
      const accs = liveAccounts.filter((a) => a.firm_id === firm.id);
      let tradeCount = 0, wins = 0, pnl = 0, capital = 0;
      const byType = { eval: 0, funded: 0, live: 0, demo: 0 };
      accs.forEach((a) => {
        const type = a.account_type || "live";
        if (byType[type] != null) byType[type] += 1;
        capital += parseEvalSize(a.eval_account_size) || 0;
        const s = stats.get(a.id);
        if (s) {
          const isFunded = type === "funded";
          tradeCount += isFunded ? s.fundedTrades : s.trades;
          wins += isFunded ? s.fundedWins : s.wins;
          pnl += isFunded ? s.fundedPnl : s.pnl;
        }
      });
      return {
        firm,
        accounts: accs,
        count: accs.length,
        byType,
        trades: tradeCount,
        pnl,
        capital,
        winRate: tradeCount > 0 ? (wins / tradeCount) * 100 : 0,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cf. standaloneAccounts
  }, [firms, visibleAccounts, stats, progressStates]);

  // Stats des comptes eval passés : leurs trades ont perdu account_id (compte
  // supprimé), on les retrouve par trade_ids stockés dans l'archivage.
  const archivedStats = React.useMemo(() => {
    const idToAcc = {};
    archivedAccounts.forEach(a => (a.trade_ids || []).forEach(tid => { idToAcc[tid] = a.id; }));
    const map = new Map();
    archivedAccounts.forEach(a => map.set(a.id, { trades: 0, wins: 0, losses: 0, pnl: 0 }));
    (trades || []).forEach(tr => {
      const accId = idToAcc[tr.id];
      if (!accId) return;
      const s = map.get(accId);
      if (!s) return;
      const p = Number(tr.pnl) || 0;
      s.trades += 1; s.pnl += p;
      if (p > 0) s.wins += 1; else if (p < 0) s.losses += 1;
    });
    return map;
  }, [archivedAccounts, trades]);

  const winRateGlobal = totals.trades > 0 ? (totals.wins / totals.trades) * 100 : 0;

  /* Séries d'équity par compte — alimentent les sparklines des cartes « Live ».
     Ce sont les VRAIS trades : P&L cumulé, dans l'ordre chronologique. Pour un
     compte funded on repart de funded_at (même règle que `stats`). */
  const seriesByAccount = React.useMemo(() => {
    const accById = new Map(notPlaceholder.map((a) => [a.id, a]));
    const sorted = [...(trades || [])]
      .filter((tr) => tr.account_id && accById.has(tr.account_id))
      .sort((a, b) => {
        const da = new Date(a.date || a.entry_time || 0).getTime();
        const db = new Date(b.date || b.entry_time || 0).getTime();
        return da - db;
      });
    const map = new Map();
    for (const tr of sorted) {
      const acc = accById.get(tr.account_id);
      if ((acc.account_type || "live") === "funded") {
        const meta = fundedMeta[acc.id];
        const fundedAt = meta?.funded_at ? new Date(meta.funded_at).getTime() : 0;
        const td = new Date(tr.date || 0).getTime();
        if (!isNaN(td) && td < fundedAt) continue;
      }
      const arr = map.get(tr.account_id) || [0];
      arr.push(arr[arr.length - 1] + (Number(tr.pnl) || 0));
      map.set(tr.account_id, arr);
    }
    return map;
  }, [notPlaceholder, trades, fundedMeta]);


  const payoutStates = React.useMemo(
    () => payoutsByAccount(notPlaceholder, trades, normalizeStore(contractStore), firmById),
    [notPlaceholder, trades, contractStore, firmById],
  );

  /* Payout disponible d'un compte : ce qui reste sur le compte financé UNE FOIS
     RETIRÉ ce qui en est déjà sorti, et seulement si les conditions de la firme
     sont réunies. La colonne montrait le P&L brut moins le minimum de retrait :
     un retrait encaissé y restait affiché comme disponible, et la même somme se
     comptait deux fois. */
  const payoutFor = React.useCallback(
    (acc) => (acc ? payoutStates.get(acc.id)?.available || 0 : 0),
    [payoutStates],
  );

  /* Vue « compte » unifiée : les chiffres affichés dépendent du type (un funded
     repart de zéro à son passage funded). */
  const viewOf = React.useCallback((acc) => {
    const s = stats.get(acc.id) || { trades: 0, wins: 0, pnl: 0, fundedTrades: 0, fundedWins: 0, fundedPnl: 0 };
    const isFunded = (acc.account_type || "live") === "funded";
    const count = isFunded ? s.fundedTrades : s.trades;
    const wins = isFunded ? s.fundedWins : s.wins;
    const pnl = isFunded ? s.fundedPnl : s.pnl;
    const capital = parseEvalSize(acc.eval_account_size);
    return {
      stats: s,
      trades: count,
      pnl,
      capital,
      value: capital != null ? capital + pnl : pnl,
      winRate: count > 0 ? (wins / count) * 100 : null,
      payout: payoutFor(acc),
      pnlPct: capital ? (pnl / capital) * 100 : null,
    };
  }, [stats, payoutFor]);

  /* Un compte eval qui a atteint sa cible de profit peut passer funded. */
  const canPassFunded = React.useCallback((acc) => {
    if ((acc.account_type || "live") !== "eval") return false;
    // Une éval perdue ne passe pas, même si la cible a été touchée avant.
    if (isFailed(acc)) return false;
    const capital = parseEvalSize(acc.eval_account_size);
    if (!capital) return false;
    const params = inferEvalParams(capital);
    const s = stats.get(acc.id);
    return !!params && params.profitTarget > 0 && (s?.pnl || 0) >= params.profitTarget;
  }, [stats, isFailed]);

  /* La grille : vivants d'abord, rangés par activité sur 30 jours (puis
     volume, puis dernier trade) ; les échecs ont leur propre onglet. */
  const activityOf = new Map();
  {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const tr of trades || []) {
      if (!tr?.account_id) continue;
      const ts = new Date(tr.date || tr.entry_time || 0).getTime();
      if (isNaN(ts)) continue;
      const e = activityOf.get(tr.account_id) || { recent: 0, last: 0 };
      if (ts >= since) e.recent += 1;
      if (ts > e.last) e.last = ts;
      activityOf.set(tr.account_id, e);
    }
  }
  const byActivity = (a, b) => {
    const x = activityOf.get(a.id) || { recent: 0, last: 0 };
    const y = activityOf.get(b.id) || { recent: 0, last: 0 };
    return (y.recent - x.recent) || (viewOf(b).trades - viewOf(a).trades) || (y.last - x.last);
  };
  const typeOf = (a) => a.account_type || "live";
  const filterTabs = [
    { id: "all", label: "Tous", count: liveAccounts.length },
    { id: "eval", label: "Eval", count: liveAccounts.filter((a) => typeOf(a) === "eval").length },
    { id: "funded", label: "Funded", count: liveAccounts.filter((a) => typeOf(a) === "funded").length },
    { id: "live", label: "Live", count: liveAccounts.filter((a) => typeOf(a) === "live" || typeOf(a) === "demo").length },
    { id: "failed", label: "Échoués", count: failedAccounts.length },
  ].filter((f) => f.id === "all" || f.count > 0);
  const shownAccounts = (accountFilter === "failed" ? failedAccounts
    : accountFilter === "all" ? liveAccounts
    : accountFilter === "live" ? liveAccounts.filter((a) => typeOf(a) === "live" || typeOf(a) === "demo")
    : liveAccounts.filter((a) => typeOf(a) === accountFilter)
  ).slice().sort(byActivity);

  /* Comptes et firmes arrivent de Supabase après l'authentification. L'état
     vide de cette page est une invitation à créer un premier compte : la
     montrer à quelqu'un qui en possède déjà est le contresens à éviter. */
  if (showSkeleton(accountsLoading && accounts.length === 0)) {
    return (
      <SkeletonScreen label={t("nav.accounts")} gap={24}>
        {/* La page ouvre comme une fiche de compte : le total en 40 px, une
            ligne de repères dessous, puis les comptes eux-mêmes. */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <SkeletonHero />
            <div style={{ display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
              {[110, 96, 128].map((w, i) => <Skeleton key={i} width={w} height={16} />)}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SkeletonToolbar left={[140]} right={[132]} />
            <SkeletonCard><SkeletonList rows={4} /></SkeletonCard>
          </div>
        </div>
      </SkeletonScreen>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: "var(--font-sans)" }} className="anim-1">
      {/* Confirmation du passage eval → funded (action destructive : supprime
          le compte eval en base). Remplace l'exécution directe pour éviter
          toute perte de compte accidentelle. */}
      {confirmFunded && (
        <DAModal
          title="Confirmer le passage en Funded"
          onClose={() => setConfirmFunded(null)}
          width={440}
          draggable={false}
          scrim
          footer={<>
            <DAPillButton onClick={() => setConfirmFunded(null)}>Annuler</DAPillButton>
            <DAPillButton
              variant="primary"
              style={{ background: T.pnlPos, color: ON_SOLID }}
              onClick={() => { const acc = confirmFunded; setConfirmFunded(null); passToFunded(acc); }}>
              Passer en Funded
            </DAPillButton>
          </>}>
          <div style={{ fontSize: 14, fontWeight: 600, color: T.text, letterSpacing: -0.1 }}>
            Passer « {confirmFunded.name || "Compte"} » en Funded ?
          </div>
          <div style={{ fontSize: 13, color: T.text, opacity: 0.6, lineHeight: 1.55 }}>
            Un nouveau compte funded vierge est créé. Le compte eval est <b>archivé et retiré des totaux</b> ; ses trades restent consultables dans la page Stratégies et la ligne « Comptes eval passés ». Cette action est difficile à annuler.
          </div>
        </DAModal>
      )}

      {/* Corps de page : blocs séparés de 20 px, comme la fiche d'un compte. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>

        {/* ═══ 1. EN-TÊTE ═══
            Titre et créations sur une ligne, comme la barre d'action d'une
            fiche de compte : la page commence par ce qu'on y fait. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ ...TYPE.title2, margin: 0, color: T.text }}>{t("nav.accounts")}</h1>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <DAPillButton onClick={() => setCreatingFirm(true)}>
              <Building2 size={14} strokeWidth={1.75} /> {t("firms.newFirm")}
            </DAPillButton>
            <DAPillButton variant="primary" onClick={() => setCreatingAccount({ firmId: "" })}>
              <Plus size={14} strokeWidth={2} /> {t("accountsPage.newAccount")}
            </DAPillButton>
          </div>
        </div>

        {/* ═══ 2. SYNTHÈSE ═══
            Même carte que le bandeau d'une fiche de compte : l'identité à
            gauche, les chiffres à droite séparés par des filets. Les totaux
            portent sur les comptes vivants — les eval passés et les échecs
            gardent leur P&L sur leur propre fiche. */}
        <section
          aria-label="Synthèse des comptes"
          className="tao-accounts-kpis"
          style={{ ...CARD, padding: 0, display: "flex", alignItems: "stretch", flexWrap: "wrap", minHeight: 120 }}
        >
          <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3, padding: "20px 24px", minWidth: 0 }}>
            <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{t("accountsPage.totalValue")}</span>
            <span style={{ ...TYPE.display, ...TABULAR, color: T.text, whiteSpace: "nowrap" }}>
              {fmtNoCents(totals.fundedCapital > 0 ? totals.fundedCapital + totals.fundedPnl : totals.fundedPnl)}
            </span>
            <span style={{ ...TYPE.caption, color: T.textMut }}>
              {liveAccounts.length} compte{liveAccounts.length > 1 ? "s" : ""} actif{liveAccounts.length > 1 ? "s" : ""}
              {firmSummaries.length > 0 ? ` · ${firmSummaries.length} firme${firmSummaries.length > 1 ? "s" : ""}` : ""}
            </span>
          </div>
          <dl style={{
            flex: "2 1 480px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            rowGap: 14, margin: 0, padding: "20px 24px", minWidth: 0,
          }}>
            {[
              { label: "P&L", value: fmt(totals.pnl, true), color: totals.pnl > 0 ? T.pnlPos : totals.pnl < 0 ? T.pnlNeg : T.text },
              { label: t("accountsPage.colWinrate"), value: totals.trades > 0 ? `${winRateGlobal.toFixed(1)}%` : "—" },
              { label: t("accountsPage.colPayout"), value: fmtNoCents(liveAccounts.reduce((s, a) => s + payoutFor(a), 0)) },
              { label: t("common.trades"), value: String(totals.trades) },
            ].map((k) => (
              <div key={k.label} style={{
                borderLeft: `1px solid ${HAIRLINE}`, paddingLeft: 20,
                display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3, minWidth: 0,
              }}>
                <dt style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{k.label}</dt>
                <dd style={{ ...TYPE.title2, ...TABULAR, margin: 0, color: k.color || T.text, whiteSpace: "nowrap" }}>{k.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ═══ 3. COMPTES ═══
            Une seule grille, filtrée par type : elle remplace « les plus
            actifs » et le tableau, qui montraient deux fois les mêmes comptes.
            Les plus actifs sur 30 jours viennent en premier. */}
        {/* Pas de carte autour : les cartes de comptes sont blanches, une
            carte blanche qui les contient faisait du blanc sur blanc. Le
            titre et les onglets se posent sur le fond de la page. */}
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minHeight: 32 }}>
            <span style={{ ...TYPE.callout, color: T.text, flex: 1 }}>{t("accounts.allAccounts")}</span>
            {/* Onglets en texte, soulignés : le bloc gris segmenté pesait
                autant que les comptes qu'il filtre. */}
            <div role="group" aria-label="Filtrer par type" style={{ display: "inline-flex", alignItems: "stretch", gap: 18, flexWrap: "wrap" }}>
              {filterTabs.map((f) => {
                const active = accountFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAccountFilter(f.id)}
                    style={{
                      ...TYPE.label, height: 32, padding: 0, border: "none", cursor: "pointer",
                      fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 5,
                      background: "transparent", color: active ? T.text : T.textMut,
                      boxShadow: active ? `inset 0 -2px 0 ${T.text}` : "none",
                    }}
                  >
                    {f.label}
                    <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut }}>{f.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {shownAccounts.length > 0 ? (
            <div className="tao-accounts-live" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 16 }}>
              {shownAccounts.map((acc) => {
                const failed = isFailed(acc);
                const firm = firmById.get(acc.firm_id) || null;
                return (
                  <LiveAccountCard
                    key={acc.id}
                    account={acc}
                    firm={firm}
                    firmName={firm?.name || null}
                    view={viewOf(acc)}
                    series={seriesByAccount.get(acc.id)}
                    failed={failed}
                    canPass={!failed && canPassFunded(acc)}
                    passing={passing === acc.id}
                    onPass={() => setConfirmFunded(acc)}
                    onOpen={() => onOpenDetail(acc.id)}
                  />
                );
              })}
            </div>
          ) : (
            <div style={{ ...TYPE.body, color: T.textMut, padding: "24px 0", textAlign: "center" }}>
              {visibleAccounts.length === 0 ? "Aucun compte pour l'instant. Crée ton premier compte pour commencer." : "Aucun compte dans ce filtre."}
            </div>
          )}
        </section>

        {/* ═══ 4. PROP FIRMS ET EVAL PASSÉS ═══
            Les firmes ne regroupent plus les comptes : elles fixent leurs
            règles et leur logo. Une ligne chacune, modifiable sur place. Les
            eval passés, hors totaux, ont leur vue agrégée à côté. */}
        {(firmSummaries.length > 0 || archivedAccounts.length > 0) && (
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "stretch" }}>
            {firmSummaries.length > 0 && (
              <section style={{ ...CARD, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, flex: "2 1 420px", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", minHeight: 32 }}>
                  <span style={{ ...TYPE.callout, color: T.text, flex: 1 }}>Prop firms</span>
                </div>
                {firmSummaries.map(({ firm, count }, i) => (
                  <div key={firm.id} style={{
                    display: "flex", alignItems: "center", gap: 10, minHeight: 44,
                    borderTop: i > 0 ? `1px solid ${HAIRLINE}` : "none",
                  }}>
                    <LogoTile src={firmLogo(firm)} size={24} name={firm.name} />
                    <span style={{ ...TYPE.label, color: T.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{firm.name}</span>
                    <span style={{ ...TYPE.caption, color: T.textMut, whiteSpace: "nowrap" }}>
                      {count === 1 ? t("firms.oneAccount") : t("firms.nAccounts").replace("{n}", String(count))}
                    </span>
                    <RowIconButton label={t("firms.editFirm")} onClick={() => setEditingFirm(firm)}>
                      <Pencil size={14} strokeWidth={1.75} />
                    </RowIconButton>
                    <RowIconButton
                      label={t("firms.deleteFirm")}
                      danger
                      busy={deleting && confirmFirmDelete?.id === firm.id}
                      onClick={() => { setDeleteFirmAccounts(false); setConfirmFirmDelete(firm); }}
                    >
                      <Trash2 size={14} strokeWidth={1.75} />
                    </RowIconButton>
                  </div>
                ))}
              </section>
            )}

            {archivedAccounts.length > 0 && (() => {
              let aTrades = 0, aWins = 0, aPnl = 0;
              archivedAccounts.forEach((a) => {
                const s = archivedStats.get(a.id);
                if (s) { aTrades += s.trades; aWins += s.wins; aPnl += s.pnl; }
              });
              return (
                <button
                  type="button"
                  onClick={() => onOpenDetail(ARCHIVED_VIEW_ID)}
                  style={{
                    ...CARD, padding: "12px 14px", flex: "1 1 260px", minWidth: 0, border: "none", cursor: "pointer",
                    fontFamily: "inherit", textAlign: "left", display: "flex", flexDirection: "column", gap: 10,
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 32 }}>
                    <Trophy size={16} strokeWidth={1.75} color={T.textSub} />
                    <span style={{ ...TYPE.callout, color: T.text, flex: 1 }}>Comptes eval passés</span>
                    <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut }}>{archivedAccounts.length}</span>
                  </span>
                  <span style={{ ...TYPE.title3, ...TABULAR, color: aPnl > 0 ? T.pnlPos : aPnl < 0 ? T.pnlNeg : T.text }}>
                    {fmt(aPnl, true)}
                  </span>
                  <span style={{ ...TYPE.caption, color: T.textMut }}>
                    {aTrades} trade{aTrades > 1 ? "s" : ""}{aTrades > 0 ? ` · ${Math.round((aWins / aTrades) * 100)}% gagnants` : ""} · hors totaux
                  </span>
                </button>
              );
            })()}
          </div>
        )}

      </div>

      {/* Création — firme (parent) et compte isolé, deux parcours distincts */}
      {creatingFirm && (
        <PropFirmModal
          userId={userId}
          onClose={() => setCreatingFirm(false)}
          onSaved={(firm) => {
            setFirms?.((prev) => [...(prev || []), firm]);
            // On enchaîne directement sur sa page : le menu du sous-titre et le
            // bouton « Modifier » y règlent le nombre et le type de comptes.
            setCreatingFirm(false);
          }}
        />
      )}
      {creatingAccount && (
        <AccountModal
          firms={firms}
          defaultFirmId={creatingAccount.firmId || ""}
          userId={userId}
          onClose={() => setCreatingAccount(null)}
          onSaved={(acc) => {
            setAccounts?.((prev) => [acc, ...(prev || [])]);
          }}
        />
      )}

      {/* Modification — mêmes modales, en mode édition. Le compte modifié est
          remplacé sur place dans la liste, sans rechargement. */}
      {editingAccount && (
        <AccountModal
          account={editingAccount}
          firms={firms}
          userId={userId}
          onClose={() => setEditingAccount(null)}
          onSaved={(next) =>
            setAccounts?.((prev) => (prev || []).map((a) => (a.id === next.id ? { ...a, ...next } : a)))
          }
          /* La suppression posée dans la modale rejoue la confirmation de la
             page : un seul chemin de suppression, un seul message. */
          onDelete={(acc) => { setEditingAccount(null); setConfirmDelete(acc); }}
        />
      )}

      {editingFirm && (
        <PropFirmModal
          firm={editingFirm}
          accounts={visibleAccounts.filter((a) => a.firm_id === editingFirm.id)}
          userId={userId}
          onClose={() => setEditingFirm(null)}
          onSaved={(next) =>
            setFirms?.((prev) => (prev || []).map((f) => (f.id === next.id ? { ...f, ...next } : f)))
          }
          /* Les comptes retirés dans la modale doivent disparaître de la liste
             tout de suite : ils viennent d'être supprimés en base. */
          onAccountsChanged={({ removedIds = [] } = {}) =>
            setAccounts?.((prev) => (prev || []).filter((a) => !removedIds.includes(a.id)))
          }
        />
      )}

      {/* Suppression d'un compte — le compte ET ses trades, d'où le rappel du
          nombre de trades perdus dans le message. */}
      {confirmDelete && (
        <ConfirmModal
          title={t("firms.deleteAccountTitle")}
          message={t("firms.deleteAccountMsg").replace("{name}", confirmDelete.name || t("accountsPage.account"))}
          confirmLabel={t("common.delete")}
          busy={deleting}
          onConfirm={removeAccount}
          onClose={() => { setConfirmDelete(null); setDeleteError(""); }}
          extra={(() => {
            const n = (trades || []).filter((tr) => tr.account_id === confirmDelete.id).length;
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {n > 0 && (
                  <div style={{ fontSize: 12, color: T.textMut, lineHeight: 1.5 }}>
                    {t("accountsPage.deleteTradesHint").replace("{n}", String(n))}
                  </div>
                )}
                {deleteError && (
                  <div style={{ fontSize: 12, color: T.red, background: T.redBg, border: `1px solid ${T.redBd}`, borderRadius: 8, padding: "8px 10px", lineHeight: 1.5 }}>
                    {deleteError}
                  </div>
                )}
              </div>
            );
          })()}
        />
      )}

      {/* Suppression d'une firme — par défaut ses comptes sont détachés (ils
          deviennent des comptes personnels) ; la case les supprime avec elle. */}
      {confirmFirmDelete && (() => {
        const firmAccs = visibleAccounts.filter((a) => a.firm_id === confirmFirmDelete.id);
        const firmTradeCount = (trades || []).filter(
          (tr) => firmAccs.some((a) => a.id === tr.account_id)
        ).length;
        return (
          <ConfirmModal
            title={t("firms.deleteFirmTitle").replace("{name}", confirmFirmDelete.name || "")}
            message={
              firmAccs.length === 0
                ? t("firms.deleteFirmMsgEmpty")
                : t("firms.deleteFirmMsg").replace("{n}", String(firmAccs.length))
            }
            confirmLabel={t("firms.deleteFirm")}
            busy={deleting}
            onConfirm={removeFirm}
            onClose={() => { setConfirmFirmDelete(null); setDeleteFirmAccounts(false); setDeleteError(""); }}
            extra={
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                {firmAccs.length > 0 && (
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: T.textSub, lineHeight: 1.5, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={deleteFirmAccounts}
                      onChange={(e) => setDeleteFirmAccounts(e.target.checked)}
                      style={{ marginTop: 2, flexShrink: 0, accentColor: T.red }}
                    />
                    <span>
                      {t("firms.deleteFirmAlsoAccounts").replace("{n}", String(firmAccs.length))}
                      {deleteFirmAccounts && firmTradeCount > 0 && (
                        <span style={{ display: "block", color: T.red, marginTop: 4 }}>
                          {t("accountsPage.deleteTradesHint").replace("{n}", String(firmTradeCount))}
                        </span>
                      )}
                    </span>
                  </label>
                )}
                {deleteError && (
                  <div style={{ fontSize: 12, color: T.red, background: T.redBg, border: `1px solid ${T.redBd}`, borderRadius: 8, padding: "8px 10px", lineHeight: 1.5 }}>
                    {deleteError}
                  </div>
                )}
              </div>
            }
          />
        );
      })()}

      {/* Repli mobile / tablette des cartes Live. Les repères de l'en-tête
          passent à la ligne d'eux-mêmes (flex-wrap) ; on resserre seulement
          leur espacement pour qu'ils tiennent sur deux lignes. */}
      <style>{`
        @media (max-width: 1600px) {
          .tao-accounts-live { grid-template-columns: repeat(5, minmax(0, 1fr)) !important; }
        }
        @media (max-width: 1360px) {
          .tao-accounts-live { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; }
        }
        @media (max-width: 1100px) {
          .tao-accounts-live { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
        }
        @media (max-width: 860px) {
          .tao-accounts-live { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
        @media (max-width: 400px) {
          .tao-accounts-live { grid-template-columns: minmax(0, 1fr) !important; }
        }
        @media (max-width: 720px) {
          .tao-accounts-kpis > div:last-child { gap: 18px !important; row-gap: 12px !important; }
        }
      `}</style>
    </div>
  );
}

/* ============================================================================
   BRIQUES DE LA PAGE (maquette Figma « My accounts », node 283:10382)
   ========================================================================== */

/* Courbe d'équity miniature d'une carte « Live » — tracée sur les vrais
   trades du compte (P&L cumulé). Sans trade, on affiche une ligne médiane
   atténuée plutôt qu'une fausse courbe. */
/* `fill` : la courbe prend toute la hauteur restante de son parent flex au lieu
   d'une hauteur fixe — indispensable dans une carte carrée, dont la hauteur
   dépend de sa largeur. Le viewBox garde alors une hauteur nominale, l'étirement
   étant assuré par preserveAspectRatio="none". */
function Sparkline({ values: rawValues, color, height = 131, fill = false }) {
  const W = 100;
  const H = fill ? 100 : height;
  const svgHeight = fill ? "100%" : height;
  const svgStyle = fill ? { display: "block", flex: 1, minHeight: 0 } : { display: "block" };
  /* Le nombre de points suit le nombre de trades, mais plafonne : au-delà, on
     sous-échantillonne en gardant la silhouette (pics et creux) plutôt que de
     tracer un segment par trade, qui rendait la courbe illisible. */
  const values = React.useMemo(
    () => downsampleLTTB(rawValues || [], sparklineBudget((rawValues || []).length)),
    [rawValues]
  );
  if (!values || values.length < 2) {
    return (
      <svg width="100%" height={svgHeight} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
        style={svgStyle} aria-hidden>
        <line x1="0" y1={H / 2} x2={W} y2={H / 2}
          stroke={T.numMuted} strokeWidth="2" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = (max - min) || 1;
  const pad = 3;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * W,
    H - pad - ((v - min) / span) * (H - pad * 2),
  ]);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ");
  return (
    <svg width="100%" height={svgHeight} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
      style={{ ...svgStyle, overflow: "visible" }} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ============== CARTE « LIVE » (compte hors firme) ==============
   Carte carrée : logo rond 34, puis nom 14 + badge de type sur la même ligne,
   firme ou plateforme 12 à 40 % en dessous, courbe d'équity étirée, et le
   montant légendé en pied. */
function LiveAccountCard({ account, firm, firmName, view, series, canPass, passing, onPass, onOpen, heroMode = "value", isFirm = false, failed = false, groupBadge = null, logoFallback = null }) {
  /* Le logo est celui de la PROP FIRM du compte. La plateforme d'exécution ne
     sert qu'à l'import : elle n'identifie pas le compte. Sans firme (live ou
     démo personnel), on retombe sur le broker, seul rattachement du compte. */
  const logo = firm
    ? firmLogo(firm)
    : resolvePlatformIcon(account.broker);
  /* Sous-titre : la firme (ou le nombre de comptes, pour une carte de firme).
     Un compte ordinaire, lui, n'a pas de firme à afficher : on y met sa
     PLATEFORME d'exécution, seul rattachement qu'il possède — sans quoi la
     ligne restait vide et les cartes ne s'alignaient plus entre elles. */
  const subtitle = firmName || (isFirm || groupBadge ? "" : platformName(account.broker)) || "—";
  /* Badge de tête : le type du compte avec sa taille, ou « Prop firm » pour une
     carte de firme — dont le type n'a pas de sens, ses comptes pouvant être de
     types différents. */
  /* La courbe porte la couleur de la PROP FIRM du compte ; sa plateforme
     d'exécution ne sert qu'à défaut de maison connue (lib/ui/brandColors). Le
     chiffre du P&L garde, lui, le code gain/perte, sinon un compte perdant en
     vert serait trompeur. */
  // Un compte tombé se trace en rouge : la couleur de sa firme le dirait vivant.
  const curveColor = failed ? T.red : accountBrandColor(account, firm);
  const pnlColor = view.pnl > 0 ? T.pnlPos : view.pnl < 0 ? T.pnlNeg : T.textSub;
  /* Montant principal : valeur des comptes, ou P&L seul quand la firme est
     réglée ainsi (« Paramètres de la firme »). Le même réglage pilote le
     chiffre héros de la page de la firme, pour que les deux vues racontent la
     même chose. En mode « P&L seul », la ligne du dessus deviendrait un doublon
     du montant : on y met le pourcentage seul. */
  const heroIsPnl = heroMode === "pnl";
  const amount = fmtNoCents(heroIsPnl ? view.pnl : view.value);
  return (
    <div
      data-card
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); } }}
      /* Carte carrée : la hauteur suit la largeur de la colonne. Plus de
         plafond de hauteur — il aurait rogné le carré dès que les colonnes
         s'élargissent ; seul un plancher subsiste, pour que la courbe garde de
         quoi se tracer sur les colonnes les plus étroites. */
      style={{
        ...CARD, aspectRatio: "1 / 1", minHeight: 180,
        padding: 16, display: "flex", flexDirection: "column", gap: 10, cursor: "pointer",
      }}
    >
      {/* Nom (et firme / plateforme) posés À DROITE du logo : c'est le logo qui
          ouvre la ligne d'identité, comme dans les lignes du tableau. */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <LogoTile src={logo} size={34} name={firm?.name || firmName || account.name} fallback={logoFallback} />
        <div style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flex: 1 }}>
          {/* Le badge partage la ligne du nom : posé dans une colonne à part, à
              droite du bloc de texte, il flottait entre les deux lignes. */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span style={{ fontSize: 14, fontWeight: 500, lineHeight: "19px", color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {account.name || "Compte"}
            </span>
            <span style={{
              marginLeft: "auto", flexShrink: 0,
              display: "inline-flex", alignItems: "center",
              padding: "2px 8px", borderRadius: 999,
              border: `1px solid ${failed ? T.red : T.border}`, background: T.bg,
              fontSize: 11, lineHeight: "15px", fontWeight: 500, color: failed ? T.red : T.textSub, whiteSpace: "nowrap",
            }}>
              {groupBadge || (isFirm ? t("firms.badge") : failed && !isFailedAccount(account) ? `${accountTypeLabel(account)} · Échec` : accountTypeLabel(account))}
            </span>
          </div>
          {/* Firme pour un compte rattaché, plateforme pour un compte ordinaire. */}
          <span style={{ fontSize: 12, lineHeight: "16px", color: T.text, opacity: 0.4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {subtitle}
          </span>
        </div>
      </div>

      {/* La courbe démarre au bord GAUCHE de la carte — la marge négative y
          annule le padding — mais garde son retrait à droite : elle se termine
          à l'aplomb du texte, sans toucher le bord. Les marges verticales, elles,
          s'ajoutent au gap pour dégager le texte du haut et du bas — une courbe
          qui frôle les mots devient illisible. */}
      <div style={{
        display: "flex", flexDirection: "column", flex: 1, minHeight: 0,
        marginLeft: -16, marginTop: 6, marginBottom: 6,
      }}>
        <Sparkline values={series} color={curveColor} fill />
      </div>

      {/* Le seul chiffre de la carte, légendé : sans son libellé, rien ne
          disait s'il s'agissait de la valeur du compte ou de son P&L. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 11, lineHeight: "15px", color: T.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {heroIsPnl ? t("accountsPage.totalPnL") : t("accountsPage.colValue")}
        </span>
        <span style={{
          /* 24 px : sous la hauteur de la police, `overflow: hidden` rognerait
             les chiffres. */
          fontSize: 16, fontWeight: 500, lineHeight: "24px", letterSpacing: -0.55,
          color: heroIsPnl ? pnlColor : T.text,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {heroIsPnl && view.pnl > 0 ? "+" : ""}{amount}
          {/* En mode « P&L seul » le montant EST le P&L : son pourcentage
              accompagne donc le chiffre. */}
          {heroIsPnl && view.pnlPct != null && (
            <span style={{ fontSize: 12, fontWeight: 400 }}> ({view.pnlPct > 0 ? "+" : ""}{view.pnlPct.toFixed(1)}%)</span>
          )}
        </span>
      </div>

      {canPass && (
        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex" }}>
          <PassFundedButton busy={passing} onClick={onPass} />
        </div>
      )}
    </div>
  );
}

/* Libellé de repli quand le compte n'a pas de broker renseigné. */
function accountTypeLabel(account) {
  const type = account.account_type || "live";
  const size = account.eval_account_size ? ` · ${account.eval_account_size}` : "";
  if (type === "eval") return `Eval${size}`;
  if (type === "funded") return `Funded${size}`;
  if (type === "failed") return `Échec${size}`;
  if (type === "demo") return t("accountsPage.demo");
  return t("accountsPage.live");
}

/* Les lignes de tableau (TableRow / SubRow), le logo rond et le bouton
   « Passer en Funded » vivent dans components/ui/accountRows — partagés avec
   la page détail d'une firme, qui liste ses comptes à l'identique. */

function SimMetric({ label, value, sub, valueColor }) {
  return (
    <div style={{ background: T.bg || T.accentBg, border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px" }}>
      <div style={{ fontSize: 10, color: T.textMut, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: valueColor || T.text, letterSpacing: -0.3, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {sub && <div style={{ fontSize: 10, color: T.textMut, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}


/* Cellule stat "tableau classique" : label muted en haut, valeur en bas. */
function StatCol({ label, value, valueColor }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{
        fontSize: 11, fontWeight: 500, color: T.textMut,
        marginBottom: 4,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>{label}</div>
      <div style={{
        fontSize: 14, fontWeight: 600,
        color: valueColor || T.text,
        letterSpacing: -0.1,
        fontVariantNumeric: "tabular-nums",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>{value}</div>
    </div>
  );
}

function Stat({ label, value, tone, sub }) {
  const color = tone === "green" ? T.green : tone === "red" ? T.red : T.text;
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 600, color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {value}
        </span>
        {sub && <span style={{ fontSize: 10, color: T.textSub, whiteSpace: "nowrap" }}>{sub}</span>}
      </div>
    </div>
  );
}

/* =====================================================================
   PLANS DE PROGRESSION
   - Templates de prop firms (Topstep, FTMO, Apex…) avec phases pré-câblées
   - Liaison à 1+ comptes : la progression vient des trades réels
   - Plans simples (manuel) en fallback
   - Persistés via useCloudState (Supabase).
   ===================================================================== */

// Templates de prop firms — règles publiques courantes (à adapter au cas
// par cas, l'utilisateur peut éditer ou créer un template "custom").
// Tous les montants sont en USD (la devise est gérée par le formatage).
const PLAN_TEMPLATES = [
  {
    id: "topstep_50",
    name: "Topstep 50k",
    accountSize: 50000,
    color: brandColor("topstep"),
    phases: [
      { id: "eval", label: "Évaluation", profitTarget: 3000, maxDD: 2000, minDays: 5, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, maxDD: 2500, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "topstep_100",
    name: "Topstep 100k",
    accountSize: 100000,
    color: brandColor("topstep"),
    phases: [
      { id: "eval", label: "Évaluation", profitTarget: 6000, maxDD: 3000, minDays: 5, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, maxDD: 3000, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "topstep_150",
    name: "Topstep 150k",
    accountSize: 150000,
    color: brandColor("topstep"),
    phases: [
      { id: "eval", label: "Évaluation", profitTarget: 9000, maxDD: 4500, minDays: 5, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, maxDD: 4500, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "ftmo_100",
    name: "FTMO 100k",
    accountSize: 100000,
    color: brandColor("ftmo"),
    phases: [
      { id: "phase1", label: "Phase 1", profitTarget: 10000, maxDD: 10000, dailyLossLimit: 5000, minDays: 4, kind: "eval" },
      { id: "phase2", label: "Phase 2", profitTarget: 5000, maxDD: 10000, dailyLossLimit: 5000, minDays: 4, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, maxDD: 10000, dailyLossLimit: 5000, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "apex_50",
    name: "Apex 50k",
    accountSize: 50000,
    color: brandColor("apex"),
    phases: [
      { id: "eval", label: "Évaluation", profitTarget: 3000, trailingDD: 2500, minDays: 0, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, trailingDD: 2500, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "apex_100",
    name: "Apex 100k",
    accountSize: 100000,
    color: brandColor("apex"),
    phases: [
      { id: "eval", label: "Évaluation", profitTarget: 6000, trailingDD: 3000, minDays: 0, kind: "eval" },
      { id: "funded", label: "Funded", profitTarget: null, trailingDD: 3000, minDays: 0, kind: "funded" },
    ],
  },
  {
    id: "custom",
    name: "Plan personnalisé",
    accountSize: 0,
    color: T.textMut,
    phases: [
      { id: "p1", label: "Phase 1", profitTarget: 1000, maxDD: 500, minDays: 0, kind: "eval" },
    ],
  },
];

// Calcule la progression (P&L cumulé, drawdown max, jours tradés) sur les
// trades des comptes liés depuis la date de début de la phase courante.
function computePhaseProgress(trades, accountIds, phaseStartedAt) {
  const start = phaseStartedAt ? new Date(phaseStartedAt).getTime() : 0;
  const linked = (trades || []).filter(t => {
    if (!accountIds || accountIds.length === 0) return false;
    if (!accountIds.includes(t.account_id)) return false;
    const d = new Date(t.date || t.entry_time || 0).getTime();
    return !isNaN(d) && d >= start;
  });
  const sorted = [...linked].sort((a, b) => {
    const da = new Date(a.date || a.entry_time || 0).getTime();
    const db = new Date(b.date || b.entry_time || 0).getTime();
    return da - db;
  });
  let cum = 0, peak = 0, maxDD = 0;
  const tradedDays = new Set();
  for (const t of sorted) {
    const p = Number(t.pnl) || 0;
    cum += p;
    if (cum > peak) peak = cum;
    if (peak - cum > maxDD) maxDD = peak - cum;
    const dKey = String(t.date || "").slice(0, 10);
    if (dKey) tradedDays.add(dKey);
  }
  return { pnl: cum, maxDD, daysTraded: tradedDays.size, tradeCount: sorted.length };
}

const PLAN_TYPES = [
  {
    id: "eval_pass",
    label: "Passer une eval",
    desc: "Atteindre N comptes funded",
    Icon: Trophy,
    color: TAG_COLORS.orange,
    fmt: (n) => `${Math.round(n)}`,
    auto: (accounts) => (accounts || []).filter(a => (a.account_type || "") === "funded").length,
  },
  {
    id: "capital",
    label: "Augmenter capital",
    desc: "Cumul du capital sur les funded",
    Icon: Wallet,
    color: T.pnlPos,
    fmt: (n) => fmtNoCents(n),
    auto: (accounts) => (accounts || [])
      .filter(a => (a.account_type || "") === "funded")
      .reduce((s, a) => s + (parseEvalSize(a.eval_account_size) || 0), 0),
  },
  {
    id: "prop_count",
    label: "Multiplier comptes prop",
    desc: "Nombre de comptes funded actifs",
    Icon: Users,
    color: TAG_COLORS.blue,
    fmt: (n) => `${Math.round(n)}`,
    auto: (accounts) => (accounts || []).filter(a => (a.account_type || "") === "funded").length,
  },
  {
    id: "custom",
    label: "Plan personnalisé",
    desc: "Compteur manuel libre",
    Icon: TargetIcon,
    color: T.textMut,
    fmt: (n) => `${Math.round(n)}`,
    auto: null,
  },
];

/**
 * Aperçu de la fiche « Nouveau plan » : le plan tel que sa carte le montrera —
 * pastille, nom, puis ce qui le définit (phases et comptes liés pour un
 * template, cible pour un plan simple) et l'échéance.
 *
 * Le formulaire est long et les règles du template sont au milieu : une fois
 * descendu jusqu'au nom et à la date, on ne voyait plus quel template était
 * choisi ni combien de comptes étaient cochés. La teinte de la pastille passe
 * par `color-mix` et non par un suffixe hexadécimal : la couleur du plan
 * personnalisé est un `var(--…)`, auquel on ne peut pas coller d'alpha.
 */
function PlanPreview({ form, accounts }) {
  const isTemplate = form.mode === "template";
  const tpl = PLAN_TEMPLATES.find(x => x.id === form.templateId) || null;
  const def = PLAN_TYPES.find(x => x.id === form.type) || PLAN_TYPES[3];
  const color = isTemplate ? (tpl?.color || T.textMut) : def.color;
  const Icon = isTemplate ? TargetIcon : def.Icon;
  const placeholder = isTemplate ? "ex. Topstep 50k — passe Q1 2026" : "ex. Passer 3 évals 50k cette année";
  const sub = isTemplate
    ? (tpl ? `${tpl.name} · ${tpl.phases.length} phase${tpl.phases.length > 1 ? "s" : ""}` : "Plan eval (template)")
    : def.label;
  const linked = (accounts || []).filter(a => form.accountIds.includes(a.id));
  const target = parseFloat(form.target);
  const dueLabel = form.deadline
    ? new Date(form.deadline + "T00:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : null;
  const muted = { color: T.textMut, fontWeight: 400 };
  const LINKED_MAX = 3;

  return (
    <>
      <div aria-hidden style={{
        width: 48, height: 48, borderRadius: "50%", flexShrink: 0,
        background: `color-mix(in srgb, ${color} 14%, transparent)`, color,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
      }}>
        <Icon size={20} strokeWidth={1.75} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{
          ...TYPE.title3, color: form.title.trim() ? T.text : T.textMut,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>{form.title.trim() || placeholder}</div>
        <div style={{ ...TYPE.label, color: T.textSub }}>{sub}</div>
      </div>
      <PreviewRule />
      {isTemplate ? (
        <>
          {tpl && (
            <PreviewLine label="Phases">
              <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                {tpl.phases.map((ph, i) => (
                  <span key={ph.id} style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
                    <span style={{ minWidth: 0 }}>{i + 1}. {ph.label}</span>
                    <span style={{ ...TABULAR, color: T.textSub, fontWeight: 400, whiteSpace: "nowrap" }}>
                      {ph.profitTarget ? fmtNoCents(ph.profitTarget) : "—"}
                    </span>
                  </span>
                ))}
              </span>
            </PreviewLine>
          )}
          <PreviewLine label={`Comptes liés · ${linked.length}`}>
            {linked.length === 0 ? (
              <span style={muted}>Aucun</span>
            ) : (
              <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
                {linked.slice(0, LINKED_MAX).map(a => (
                  <span key={a.id} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name || "Compte"}</span>
                ))}
                {linked.length > LINKED_MAX && (
                  <span style={{ ...TYPE.caption, color: T.textMut }}>+{linked.length - LINKED_MAX}</span>
                )}
              </span>
            )}
          </PreviewLine>
        </>
      ) : (
        <PreviewLine label="Cible">
          {Number.isFinite(target) ? <span style={TABULAR}>{def.fmt(target)}</span> : <span style={muted}>—</span>}
        </PreviewLine>
      )}
      <PreviewLine label="Échéance">
        {dueLabel || <span style={muted}>Sans deadline</span>}
      </PreviewLine>
    </>
  );
}

function AccountPlans({ accounts, trades }) {
  const [plans, setPlans] = useCloudState("tao_account_plans", "account_plans", []);
  const [showForm, setShowForm] = React.useState(false);
  const [editingId, setEditingId] = React.useState(null);
  // Form supporte les 2 modes : `mode: "template"` (templateId, accountIds…)
  // ou `mode: "simple"` (type, target, manual…) — pour rétro-compat avec
  // les plans simples créés avant.
  const emptyForm = {
    mode: "template",
    title: "",
    templateId: "topstep_50",
    accountIds: [],
    deadline: "",
    // Champs mode simple
    type: "eval_pass", target: "", manual: 0,
  };
  const [form, setForm] = React.useState(emptyForm);

  const openCreate = () => { setForm(emptyForm); setEditingId(null); setShowForm(true); };
  const openEdit = (p) => {
    if (p.templateId) {
      setForm({
        mode: "template",
        title: p.title || "",
        templateId: p.templateId,
        accountIds: Array.isArray(p.accountIds) ? p.accountIds : [],
        deadline: p.deadline || "",
        type: "eval_pass", target: "", manual: 0,
      });
    } else {
      setForm({
        mode: "simple",
        title: p.title || "",
        templateId: "topstep_50", accountIds: [],
        deadline: p.deadline || "",
        type: p.type || "eval_pass",
        target: String(p.target ?? ""),
        manual: Number(p.manual) || 0,
      });
    }
    setEditingId(p.id);
    setShowForm(true);
  };
  const close = () => { setShowForm(false); setEditingId(null); };
  const save = () => {
    const isTemplate = form.mode === "template";
    if (!form.title.trim()) return;
    if (!isTemplate && !form.target) return;

    const nowISO = new Date().toISOString();
    const baseData = { title: form.title.trim(), deadline: form.deadline };
    const data = isTemplate
      ? {
          ...baseData,
          templateId: form.templateId,
          accountIds: Array.isArray(form.accountIds) ? form.accountIds : [],
          // currentPhaseIndex et phaseStartedAt sont initialisés à la
          // création ; en édition on les conserve.
        }
      : {
          ...baseData,
          type: form.type,
          target: parseFloat(form.target),
          manual: parseFloat(form.manual) || 0,
        };

    if (editingId) {
      setPlans(prev => (prev || []).map(p => p.id === editingId ? { ...p, ...data } : p));
    } else {
      const id = Date.now();
      const initial = isTemplate
        ? { currentPhaseIndex: 0, phaseStartedAt: nowISO }
        : {};
      setPlans(prev => [...(prev || []), { id, createdAt: new Date(id).toISOString(), ...data, ...initial }]);
    }
    close();
  };
  const remove = (id) => setPlans(prev => (prev || []).filter(p => p.id !== id));
  const advancePhase = (id) => {
    setPlans(prev => (prev || []).map(p => {
      if (p.id !== id) return p;
      const tpl = PLAN_TEMPLATES.find(t => t.id === p.templateId);
      if (!tpl) return p;
      const next = Math.min((p.currentPhaseIndex || 0) + 1, tpl.phases.length - 1);
      return { ...p, currentPhaseIndex: next, phaseStartedAt: new Date().toISOString() };
    }));
  };
  const resetPhase = (id) => {
    setPlans(prev => (prev || []).map(p => p.id === id ? { ...p, phaseStartedAt: new Date().toISOString() } : p));
  };

  const getCurrent = (p) => {
    const def = PLAN_TYPES.find(t => t.id === p.type) || PLAN_TYPES[3];
    if (def.auto) return def.auto(accounts);
    return Number(p.manual) || 0;
  };
  const adjustManual = (id, delta) => {
    setPlans(prev => (prev || []).map(p => p.id === id ? { ...p, manual: Math.max(0, (Number(p.manual) || 0) + delta) } : p));
  };

  return (
    <div style={{ fontFamily: "var(--font-sans)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.text, letterSpacing: -0.1 }}>Plans de progression</div>
          <div style={{ fontSize: 11, color: T.textMut, marginTop: 2 }}>Passer une eval, augmenter capital, multiplier comptes prop…</div>
        </div>
        <button onClick={openCreate}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "8px 16px", minHeight: 34, borderRadius: 999,
            border: `1px solid ${T.border}`, background: "var(--color-card-bg, #FFFFFF)", color: T.text,
            fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit",
          }}>
          <Plus size={12} strokeWidth={1.75} /> Nouveau plan
        </button>
      </div>

      {(plans || []).length === 0 ? (
        <div style={{ border: `1px dashed ${T.border}`, borderRadius: "var(--radius-card)", padding: 24, textAlign: "center", background: "var(--color-card-bg, #FFFFFF)", color: T.textMut, fontSize: 12 }}>
          Aucun plan. Crée ton premier plan pour suivre tes objectifs de progression sur tes comptes.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(360px, 100%), 1fr))", gap: 12 }}>
          {(plans || []).map(p => {
            // Plan-template (riche) ou plan simple (legacy)
            if (p.templateId) {
              return <TemplatePlanCard key={p.id} plan={p} accounts={accounts} trades={trades}
                onEdit={() => openEdit(p)} onDelete={() => remove(p.id)}
                onAdvance={() => advancePhase(p.id)} onResetPhase={() => resetPhase(p.id)} />;
            }
            const def = PLAN_TYPES.find(t => t.id === p.type) || PLAN_TYPES[3];
            const Icon = def.Icon;
            const current = getCurrent(p);
            const target = Number(p.target) || 0;
            const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
            const achieved = pct >= 100;
            const dueLabel = p.deadline
              ? new Date(p.deadline + "T00:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
              : null;
            return (
              <div key={p.id}
                style={{
                  background: "var(--color-card-bg, #FFFFFF)", border: `1px solid ${T.border}`, borderRadius: "var(--radius-card)",
                  padding: 14, display: "flex", flexDirection: "column", gap: 10,
                }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: "50%",
                    background: `${def.color}1F`, color: def.color,
                    display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    <Icon size={15} strokeWidth={1.75} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.text, letterSpacing: -0.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</div>
                    <div style={{ fontSize: 10, color: T.textMut, marginTop: 2 }}>{def.label}</div>
                  </div>
                  <div style={{ display: "flex", gap: 2 }}>
                    <button onClick={() => openEdit(p)} aria-label="Modifier"
                      style={{ width: 24, height: 24, borderRadius: 6, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = T.accentBg; e.currentTarget.style.color = T.text; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}>
                      <Pencil size={11} strokeWidth={1.75} />
                    </button>
                    <button onClick={() => remove(p.id)} aria-label="Supprimer"
                      style={{ width: 24, height: 24, borderRadius: 6, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = T.redBg; e.currentTarget.style.color = T.red; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}>
                      <Trash2 size={11} strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 5 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: T.text, fontVariantNumeric: "tabular-nums" }}>
                      {def.fmt(current)} <span style={{ color: T.textMut, fontWeight: 500 }}>/ {def.fmt(target)}</span>
                    </span>
                    <span style={{ fontSize: 11, color: achieved ? T.pnlPos : T.textSub, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                      {Math.round(pct)}%
                    </span>
                  </div>
                  <div style={{ height: 4, borderRadius: "var(--radius-field)", background: T.accentBg, overflow: "hidden" }}>
                    <div style={{
                      height: "100%", width: `${pct}%`, borderRadius: "var(--radius-field)",
                      background: achieved ? T.pnlPos : def.color,
                      transition: "width .4s ease",
                    }} />
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: T.textMut }}>
                  {dueLabel ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Calendar size={11} strokeWidth={1.75} /> {dueLabel}
                    </span>
                  ) : (
                    <span style={{ color: T.textMut }}>Sans deadline</span>
                  )}
                  {p.type === "custom" && (
                    <div style={{ marginLeft: "auto", display: "inline-flex", gap: 4 }}>
                      <button onClick={() => adjustManual(p.id, -1)} aria-label="−"
                        style={{ width: 22, height: 22, borderRadius: 6, border: `1px solid ${T.border}`, background: "var(--color-card-bg, #FFFFFF)", color: T.textSub, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, lineHeight: 1 }}>−</button>
                      <button onClick={() => adjustManual(p.id, 1)} aria-label="+"
                        style={{ width: 22, height: 22, borderRadius: 6, border: `1px solid ${T.border}`, background: "var(--color-card-bg, #FFFFFF)", color: T.textSub, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, lineHeight: 1 }}>+</button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de création / édition */}
      {showForm && (
        <DAModal
          title={editingId ? "Modifier le plan" : "Nouveau plan"}
          onClose={close}
          width={560}
          preview={<PlanPreview form={form} accounts={accounts} />}
          maxHeight="min(85vh, 760px)"
          footer={<>
            <DAPillButton variant="ghost" onClick={close}>Annuler</DAPillButton>
            {(() => {
              const ok = form.title.trim() && (form.mode === "template" ? !!form.templateId : !!form.target);
              return (
                <DAPillButton variant="primary" disabled={!ok} onClick={save}>
                  <Check size={13} strokeWidth={2} /> {editingId ? "Enregistrer" : "Créer"}
                </DAPillButton>
              );
            })()}
          </>}>
          <div style={{ fontSize: 14, fontWeight: 600, color: T.text, letterSpacing: -0.1 }}>
            {editingId ? "Modifier le plan" : "Nouveau plan"}
          </div>

          {/* Bascule template / simple */}
          <div style={{ display: "flex", gap: 6 }}>
            {[
              { id: "template", label: "Plan eval (template)" },
              { id: "simple",   label: "Plan simple" },
            ].map(opt => {
              const active = form.mode === opt.id;
              return (
                <DAPillButton key={opt.id} compact type="button"
                  variant={active ? "primary" : "secondary"}
                  onClick={() => setForm({ ...form, mode: opt.id })}>
                  {opt.label}
                </DAPillButton>
              );
            })}
          </div>
              {form.mode === "template" ? (
                <>
                  {/* Template picker */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>Template prop firm</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                      {PLAN_TEMPLATES.map(tpl => {
                        const active = form.templateId === tpl.id;
                        return (
                          <button key={tpl.id} type="button"
                            onClick={() => setForm({ ...form, templateId: tpl.id, title: form.title || tpl.name })}
                            style={{
                              display: "flex", alignItems: "center", gap: 8,
                              padding: "10px 12px", borderRadius: "var(--radius-card)",
                              border: `1px solid ${active ? tpl.color : T.border}`,
                              background: active ? `${tpl.color}10` : T.white,
                              color: T.text, cursor: "pointer", fontFamily: "inherit",
                              textAlign: "left",
                            }}>
                            <span style={{
                              width: 24, height: 24, borderRadius: "50%",
                              background: `${tpl.color}1F`, color: tpl.color,
                              display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                              fontSize: 11, fontWeight: 700,
                            }}>{tpl.phases.length}</span>
                            <span style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 12, fontWeight: 600 }}>{tpl.name}</div>
                              <div style={{ fontSize: 10, color: T.textMut }}>
                                {tpl.phases.length} phase{tpl.phases.length > 1 ? "s" : ""}
                                {tpl.accountSize > 0 ? ` · ${(tpl.accountSize / 1000).toFixed(0)}k` : ""}
                              </div>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Aperçu phases du template choisi */}
                  {(() => {
                    const tpl = PLAN_TEMPLATES.find(t => t.id === form.templateId);
                    if (!tpl) return null;
                    return (
                      <div style={{ background: "var(--color-bg, #FAFAFA)", border: `1px solid ${T.border}`, borderRadius: "var(--radius-card)", padding: "10px 12px" }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>Règles des phases</div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {tpl.phases.map((ph, i) => (
                            <div key={ph.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: T.text }}>
                              <span style={{ minWidth: 18, fontWeight: 700, color: T.textMut }}>{i + 1}.</span>
                              <span style={{ minWidth: 90, fontWeight: 600 }}>{ph.label}</span>
                              <span style={{ color: T.textSub }}>
                                {ph.profitTarget ? `Profit ${fmtNoCents(ph.profitTarget)}` : "Pas de target"}
                                {ph.maxDD ? ` · DD max ${fmtNoCents(ph.maxDD)}` : ""}
                                {ph.trailingDD ? ` · Trailing DD ${fmtNoCents(ph.trailingDD)}` : ""}
                                {ph.dailyLossLimit ? ` · DLL ${fmtNoCents(ph.dailyLossLimit)}` : ""}
                                {ph.minDays ? ` · ${ph.minDays}j min` : ""}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Comptes liés */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
                      Comptes liés <span style={{ fontWeight: 500 }}>· {form.accountIds.length} sélectionné{form.accountIds.length > 1 ? "s" : ""}</span>
                    </div>
                    {(accounts || []).length === 0 ? (
                      <div style={{ fontSize: 12, color: T.textMut }}>Aucun compte disponible.</div>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {(accounts || []).map(a => {
                          const sel = form.accountIds.includes(a.id);
                          return (
                            <button key={a.id} type="button"
                              onClick={() => setForm({
                                ...form,
                                accountIds: sel ? form.accountIds.filter(x => x !== a.id) : [...form.accountIds, a.id],
                              })}
                              style={{
                                padding: "8px 16px", minHeight: 34, borderRadius: 999,
                                border: `1px solid ${sel ? T.text : T.border}`,
                                background: sel ? T.text : T.white,
                                color: sel ? T.white : T.text,
                                fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit",
                              }}>
                              {a.name || "Compte"}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Titre + deadline */}
                  <label style={{ display: "block" }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Nom du plan</div>
                    <input type="text" value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="ex. Topstep 50k — passe Q1 2026"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-field)", border: "none", fontSize: 13, fontFamily: "inherit", outline: "none", color: T.text, background: "var(--color-card-bg, #FFFFFF)", background: DA_FIELD_BG,}} />
                  </label>
                  <label style={{ display: "block" }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Échéance (optionnel)</div>
                    <input type="date" value={form.deadline}
                      onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-field)", border: "none", fontSize: 13, fontFamily: "inherit", outline: "none", color: T.text, background: "var(--color-card-bg, #FFFFFF)", background: DA_FIELD_BG,}} />
                  </label>
                </>
              ) : (
                <>
                  {/* Mode SIMPLE */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>Type</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                      {PLAN_TYPES.map(t => {
                        const Icon = t.Icon;
                        const active = form.type === t.id;
                        return (
                          <button key={t.id} type="button"
                            onClick={() => setForm({ ...form, type: t.id })}
                            style={{
                              display: "flex", alignItems: "center", gap: 8,
                              padding: "9px 11px", borderRadius: "var(--radius-card)",
                              border: `1px solid ${active ? t.color : T.border}`,
                              background: active ? `${t.color}10` : T.white,
                              color: T.text, cursor: "pointer", fontFamily: "inherit",
                              textAlign: "left",
                            }}>
                            <span style={{ width: 24, height: 24, borderRadius: "50%", background: `${t.color}1F`, color: t.color, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                              <Icon size={12} strokeWidth={1.75} />
                            </span>
                            <span style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: 12, fontWeight: 600 }}>{t.label}</div>
                              <div style={{ fontSize: 10, color: T.textMut }}>{t.desc}</div>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <label style={{ display: "block" }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Nom du plan</div>
                    <input type="text" value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="ex. Passer 3 évals 50k cette année"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-field)", border: "none", fontSize: 13, fontFamily: "inherit", outline: "none", color: T.text, background: "var(--color-card-bg, #FFFFFF)", background: DA_FIELD_BG,}} />
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label>
                      <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Cible</div>
                      <input type="number" value={form.target}
                        onChange={(e) => setForm({ ...form, target: e.target.value })}
                        placeholder="3"
                        style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-field)", border: "none", fontSize: 13, fontFamily: "inherit", outline: "none", color: T.text, background: "var(--color-card-bg, #FFFFFF)", background: DA_FIELD_BG,}} />
                    </label>
                    <label>
                      <div style={{ fontSize: 11, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Échéance</div>
                      <input type="date" value={form.deadline}
                        onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                        style={{ width: "100%", padding: "8px 12px", borderRadius: "var(--radius-field)", border: "none", fontSize: 13, fontFamily: "inherit", outline: "none", color: T.text, background: "var(--color-card-bg, #FFFFFF)", background: DA_FIELD_BG,}} />
                    </label>
                  </div>
                </>
              )}
        </DAModal>
      )}
    </div>
  );
}

/* Carte d'un plan basé sur un template (Topstep, FTMO, Apex, custom).
   Affiche un stepper de phases + 3 barres de progression (profit, drawdown,
   jours tradés) calculées depuis les trades des comptes liés. */
function TemplatePlanCard({ plan, accounts, trades, onEdit, onDelete, onAdvance, onResetPhase }) {
  const tpl = PLAN_TEMPLATES.find(t => t.id === plan.templateId) || PLAN_TEMPLATES[0];
  const phaseIdx = Math.min(plan.currentPhaseIndex || 0, tpl.phases.length - 1);
  const currentPhase = tpl.phases[phaseIdx];
  const isFinalPhase = phaseIdx >= tpl.phases.length - 1;

  const linkedAccounts = (accounts || []).filter(a => (plan.accountIds || []).includes(a.id));
  const progress = computePhaseProgress(trades, plan.accountIds || [], plan.phaseStartedAt || plan.createdAt);

  const profitTarget = currentPhase?.profitTarget || 0;
  const ddLimit = currentPhase?.maxDD || currentPhase?.trailingDD || 0;
  const minDays = currentPhase?.minDays || 0;

  const pnlPct = profitTarget > 0 ? Math.max(0, Math.min(100, (progress.pnl / profitTarget) * 100)) : 0;
  const ddPct = ddLimit > 0 ? Math.max(0, Math.min(100, (progress.maxDD / ddLimit) * 100)) : 0;
  const daysPct = minDays > 0 ? Math.max(0, Math.min(100, (progress.daysTraded / minDays) * 100)) : 100;

  const profitDone = !profitTarget || progress.pnl >= profitTarget;
  const ddOK = !ddLimit || progress.maxDD < ddLimit;
  const daysDone = !minDays || progress.daysTraded >= minDays;
  const phaseComplete = profitDone && ddOK && daysDone && progress.tradeCount > 0;

  const dueLabel = plan.deadline
    ? new Date(plan.deadline + "T00:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : null;

  return (
    <div style={{
      background: "var(--color-card-bg, #FFFFFF)", border: `1px solid ${T.border}`, borderRadius: "var(--radius-card)",
      padding: 14, display: "flex", flexDirection: "column", gap: 12,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: `${tpl.color}1F`, color: tpl.color,
          display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          fontSize: 12, fontWeight: 700,
        }}>{tpl.phases.length}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.text, letterSpacing: -0.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{plan.title}</div>
          <div style={{ fontSize: 10, color: T.textMut, marginTop: 2 }}>
            {tpl.name}
            {linkedAccounts.length > 0 ? ` · ${linkedAccounts.map(a => a.name).join(", ")}` : " · Aucun compte lié"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 2 }}>
          <button onClick={onEdit} aria-label="Modifier"
            style={{ width: 24, height: 24, borderRadius: 6, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = T.accentBg; e.currentTarget.style.color = T.text; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}>
            <Pencil size={11} strokeWidth={1.75} />
          </button>
          <button onClick={onDelete} aria-label="Supprimer"
            style={{ width: 24, height: 24, borderRadius: 6, border: "none", background: "transparent", color: T.textMut, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = T.redBg; e.currentTarget.style.color = T.red; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}>
            <Trash2 size={11} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {tpl.phases.map((ph, i) => {
          const done = i < phaseIdx;
          const active = i === phaseIdx;
          return (
            <React.Fragment key={ph.id}>
              <div style={{
                display: "flex", alignItems: "center", gap: 5,
                padding: "3px 9px", borderRadius: 999,
                background: active ? `${tpl.color}1F` : (done ? `color-mix(in srgb, ${T.pnlPos} 12%, transparent)` : T.accentBg),
                color: active ? tpl.color : (done ? T.pnlPos : T.textMut),
                fontSize: 10, fontWeight: 600, whiteSpace: "nowrap",
              }}>
                {done && <Check size={9} strokeWidth={2.5} />}
                {ph.label}
              </div>
              {i < tpl.phases.length - 1 && (
                <div style={{ flex: 1, height: 1, background: T.border, minWidth: 6 }} />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {linkedAccounts.length === 0 ? (
        <div style={{ fontSize: 11, color: T.textMut, fontStyle: "italic", padding: "4px 0" }}>
          Liez un compte pour voir la progression auto.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {profitTarget > 0 && (
            <PhaseMetricBar
              label="Profit"
              currentText={fmtSigned(progress.pnl)}
              targetText={`/ ${fmtNoCents(profitTarget)}`}
              pct={pnlPct}
              color={profitDone ? T.pnlPos : tpl.color}
              done={profitDone}
            />
          )}
          {ddLimit > 0 && (
            <PhaseMetricBar
              label="Drawdown"
              currentText={`-${fmtNoCents(progress.maxDD)}`}
              targetText={`/ -${fmtNoCents(ddLimit)} max`}
              pct={ddPct}
              color={!ddOK ? T.red : (ddPct > 70 ? T.amber : T.pnlPos)}
              done={ddOK && progress.maxDD > 0}
              warn={!ddOK}
            />
          )}
          {minDays > 0 && (
            <PhaseMetricBar
              label="Jours tradés"
              currentText={`${progress.daysTraded}`}
              targetText={`/ ${minDays} jours min`}
              pct={daysPct}
              color={daysDone ? T.pnlPos : tpl.color}
              done={daysDone}
            />
          )}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: T.textMut, marginTop: 2 }}>
        {dueLabel ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <Calendar size={11} strokeWidth={1.75} /> {dueLabel}
          </span>
        ) : (
          <span style={{ color: T.textMut }}>Sans deadline</span>
        )}
        <div style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
          <button onClick={onResetPhase}
            title="Recommencer la phase (reset de la progression à zéro)"
            style={{
              padding: "8px 16px", minHeight: 34, borderRadius: 999,
              border: `1px solid ${T.border}`, background: "var(--color-card-bg, #FFFFFF)",
              color: T.textSub, fontSize: 13, fontWeight: 500, cursor: "pointer",
              fontFamily: "inherit",
            }}>
            Reset
          </button>
          {!isFinalPhase && (
            <button onClick={onAdvance}
              disabled={!phaseComplete}
              title={phaseComplete ? "Valider et passer à la phase suivante" : "Atteins les targets de la phase pour valider"}
              style={{
                padding: "8px 16px", minHeight: 34, borderRadius: 999, border: "none",
                background: phaseComplete ? T.pnlPos : T.accentBg,
                color: phaseComplete ? T.white : T.textMut,
                fontSize: 13, fontWeight: 500,
                cursor: phaseComplete ? "pointer" : "not-allowed",
                fontFamily: "inherit",
                display: "inline-flex", alignItems: "center", gap: 4,
              }}>
              <Check size={10} strokeWidth={2.5} /> Valider phase
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function PhaseMetricBar({ label, currentText, targetText, pct, color, done, warn }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 4, gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: T.textMut, textTransform: "uppercase", letterSpacing: 0.4 }}>
          {label}
          {done && <Check size={9} strokeWidth={2.5} style={{ marginLeft: 4, color: T.pnlPos, verticalAlign: "middle" }} />}
        </span>
        <span style={{ fontSize: 11, color: warn ? T.red : T.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
          {currentText} <span style={{ color: T.textMut, fontWeight: 500 }}>{targetText}</span>
        </span>
      </div>
      <div style={{ height: 4, borderRadius: "var(--radius-field)", background: T.accentBg, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${pct}%`, borderRadius: "var(--radius-field)",
          background: color, transition: "width .4s ease",
        }} />
      </div>
    </div>
  );
}

function fmtSigned(n) {
  const sym = getCurrencySymbol();
  const v = Math.round(Number(n) || 0);
  if (v === 0) return `${sym}0`;
  return v > 0 ? `+${sym}${v.toLocaleString("en-US")}` : `-${sym}${Math.abs(v).toLocaleString("en-US")}`;
}
