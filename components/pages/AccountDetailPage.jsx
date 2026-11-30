"use client";

import React from "react";
import { T, HAIRLINE } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { fmt } from "@/lib/ui/format";
import { getCurrencySymbol } from "@/lib/userPrefs";
import { Pencil, Link2, Check, Plus, Trash2, Info } from "lucide-react";
import { t, useLang } from "@/lib/i18n";
import { ARCHIVED_VIEW_ID } from "@/lib/utils/archivedAccounts";
import { parseAccountSize, updateTradingAccount, deleteTradingAccount, passAccountToFunded } from "@/lib/propFirms";
import { platformName, resolvePlatformIcon } from "@/lib/brokers/platforms";
import {
  CARD, BackLink,
  PeriodPills, windowSeries,
  PnlChart, msOf, TableFilter,
} from "@/components/ui/da";
import { pnlCurve } from "@/lib/ui/pnlCurve";
import { periodRange } from "@/lib/ui/period";
import {
  CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, normalizeStore, contractOf, resolveObjectives,
  evalProgress, payoutState, withContract, withPayout, withoutPayout, contractTypeOf, isFailedAccount,
  rulesForAccount,
} from "@/lib/accountContracts";
import { useCloudState } from "@/lib/hooks/useCloudState";
import ContractCard from "@/components/ui/contractCard";
import { AccountRulesSheet } from "@/components/ui/propRules";
import { getLocalDateString } from "@/lib/dateUtils";
import { RecentTradesCard } from "@/components/ui/tradeRow";
import MonthCalendar from "@/components/ui/monthCalendar";
import AccountSwitcher from "@/components/ui/accountSwitcher";
import { isPlaceholderAccount } from "@/lib/utils/placeholderAccount";
import { isArchivedAccount } from "@/lib/utils/archivedAccounts";
import { LogoTile } from "@/components/ui/accountRows";
import Popover from "@/components/ui/Popover";
import { accountBrand, firmLogo } from "@/lib/accountBrand";
import { AccountModal, ConfirmModal, firmErrorLabel } from "@/components/modals/AccountModals";
import { useAuth } from "@/lib/auth/supabaseAuthProvider";
import { refreshTradesCache } from "@/lib/tradesCache";
import { PageSkeleton, showSkeleton } from "@/components/ui/Skeleton";

/* ---------------------------------------------------------------------------
   Page « détail d'un compte » — portée depuis la maquette Figma
   (fichier mqFgieIhnaljGeybhJRY0V, node 369:3984).

   Ordre des sections (20 px entre chaque) : barre d'actions → bandeau du
   compte (identité + 3 chiffres) → courbe et trades récents côte à côte →
   objectifs → statistiques à côté du calendrier. La page d'une prop firm
   garde l'ancien enchaînement ; les deux partagent encore leurs briques (le
   calendrier, la ligne de trade), sinon elles dérivent l'une de l'autre.

   Règle du projet : aucune couleur en dur, tout passe par les tokens `T`
   (ce sont des var(--color-*), c'est ce qui fait suivre le thème sombre).
   ------------------------------------------------------------------------- */

const fmtNoCents = (n) => {
  const sym = getCurrencySymbol();
  const v = Math.round(Number(n) || 0);
  const prefix = v < 0 ? "-" : "";
  return `${prefix}${sym}${Math.abs(v).toLocaleString("en-US")}`;
};


/* Les dérivations des colonnes de trades (durée, session, jour, frais, lots,
   clés de stratégie) vivent avec la liste elle-même, dans
   components/ui/tradesList.jsx — une seule source pour toutes les pages. */

export default function AccountDetailPage({ accountsLoading = false, accountId, accounts = [], firms = [], trades = [], setPage, setSelectedAccountDetailId, setAccounts, archivedMeta = {}, setArchivedMeta }) {
  useLang();
  const { user } = useAuth();
  /* Les couleurs de courbe suivent la prop firm du compte avant son broker :
     il faut donc pouvoir remonter de `firm_id` à la firme. */
  const firmById = React.useMemo(() => new Map((firms || []).map((f) => [f.id, f])), [firms]);
  /* Comptes proposés par le menu du titre : ceux de l'utilisateur, sans le
     compte factice ni les eval archivés ; les échoués à part. */
  const switcherAccounts = React.useMemo(() => {
    const owned = (accounts || []).filter(a => !isPlaceholderAccount(a.id) && !isArchivedAccount(a.id, archivedMeta));
    return { live: owned.filter(a => !isFailedAccount(a)), failed: owned.filter(a => isFailedAccount(a)) };
  }, [accounts, archivedMeta]);

  // Vue agrégée « Comptes eval passés » : accountId === ARCHIVED_VIEW_ID.
  // On unit les données de tous les comptes archivés, avec un filtre pour trier
  // par compte individuel.
  const isArchivedView = accountId === ARCHIVED_VIEW_ID;
  // Comptes eval passés : reconstruits depuis les métadonnées d'archivage (le
  // compte a été supprimé de la base). Chacun porte ses trade_ids.
  const archivedAccts = React.useMemo(
    () => Object.entries(archivedMeta || {}).map(([id, m]) => ({
      id,
      name: m?.name || "Compte",
      broker: m?.broker || null,
      eval_account_size: m?.eval_account_size || null,
      account_type: "eval",
      trade_ids: Array.isArray(m?.trade_ids) ? m.trade_ids : [],
    })),
    [archivedMeta]
  );

  // Trades des comptes archivés re-taggués avec leur ancien account_id (leur
  // account_id réel est devenu NULL à la suppression du compte). Toute la
  // logique aval (filtre, courbe, comparaison) fonctionne alors par account_id.
  const archivedTrades = React.useMemo(() => {
    const idToAcc = {};
    archivedAccts.forEach(a => (a.trade_ids || []).forEach(tid => { idToAcc[tid] = a.id; }));
    return (trades || []).filter(t => idToAcc[t.id]).map(t => ({ ...t, account_id: idToAcc[t.id] }));
  }, [archivedAccts, trades]);

  // Modale de modification du compte affiché.
  const [editing, setEditing] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState("");
  const [filterId, setFilterId] = React.useState("all"); // "all" | id d'un compte passé
  const [period, setPeriod] = React.useState("1A");
  const [statsExpanded, setStatsExpanded] = React.useState(false);

  React.useEffect(() => {
    if (isArchivedView && filterId !== "all" && !archivedAccts.some(a => a.id === filterId)) {
      setFilterId("all");
    }
  }, [isArchivedView, filterId, archivedAccts]);

  // Compte « courant » : vue normale = le compte ciblé ; vue archivée = le
  // compte filtré (null quand « tous » → on affiche l'agrégat).
  const account = isArchivedView
    ? (filterId !== "all" ? archivedAccts.find(a => a.id === filterId) : null)
    : (accounts || []).find(a => a.id === accountId);

  // Trades agrégés selon le périmètre.
  const accountTrades = React.useMemo(() => {
    if (isArchivedView) {
      const ids = filterId !== "all" ? [filterId] : archivedAccts.map(a => a.id);
      return archivedTrades.filter(t => ids.includes(t.account_id));
    }
    return (trades || []).filter(t => t.account_id === accountId);
  }, [isArchivedView, filterId, archivedAccts, archivedTrades, trades, accountId]);

  const fullCurve = React.useMemo(() => pnlCurve(accountTrades), [accountTrades]);
  const periodTrades = React.useMemo(() => {
    const last = fullCurve[fullCurve.length - 1];
    if (!last) return accountTrades;
    const [year, month, day] = String(last.date).slice(0, 10).split("-").map(Number);
    const range = periodRange(period, 0, new Date(year, month - 1, day));
    if (!range) return accountTrades;
    const dayKey = (date) => [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    const start = dayKey(range.start);
    const end = dayKey(range.end);
    return accountTrades.filter(trade => {
      const date = String(trade.date || trade.entry_time || "").slice(0, 10);
      return date >= start && date <= end;
    });
  }, [accountTrades, fullCurve, period]);
  const periodStats = React.useMemo(() => {
    let wins = 0, grossWin = 0, grossLoss = 0;
    const days = new Set();
    for (const trade of periodTrades) {
      const pnl = Number(trade.pnl) || 0;
      if (pnl > 0) { wins += 1; grossWin += pnl; }
      else if (pnl < 0) grossLoss += Math.abs(pnl);
      const day = String(trade.date || trade.entry_time || "").slice(0, 10);
      if (day) days.add(day);
    }
    return {
      winRate: periodTrades.length ? (wins / periodTrades.length) * 100 : 0,
      profitFactor: grossLoss ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
      tradingDays: days.size,
      total: periodTrades.length,
    };
  }, [periodTrades]);

  const stats = React.useMemo(() => {
    let pnl = 0, wins = 0, losses = 0, scratch = 0, grossWin = 0, grossLoss = 0;
    let bestTrade = null, worstTrade = null;
    let longCount = 0, shortCount = 0;
    let totalFees = 0, totalVolume = 0, openPositions = 0, totalExecutions = 0;
    let holdWinSum = 0, holdWinCount = 0, holdLossSum = 0, holdLossCount = 0;
    let maxWinStreak = 0, maxLossStreak = 0, curStreak = 0, curStreakSign = 0;
    const dayMap = new Map();
    const sorted = [...accountTrades].sort((a, b) => {
      const da = new Date(a.date || a.entry_time || 0).getTime();
      const db = new Date(b.date || b.entry_time || 0).getTime();
      return da - db;
    });
    let cum = 0, peak = 0, maxDD = 0;
    const curve = [];
    const pnlValues = [];
    const durationSec = (entry, exit) => {
      if (!entry || !exit) return null;
      const e = new Date(entry).getTime();
      const x = new Date(exit).getTime();
      if (isNaN(e) || isNaN(x)) return null;
      return Math.max(0, (x - e) / 1000);
    };
    for (const t of sorted) {
      const p = Number(t.pnl) || 0;
      pnl += p;
      cum += p;
      if (cum > peak) peak = cum;
      const dd = peak - cum;
      if (dd > maxDD) maxDD = dd;
      curve.push({ date: t.date, cum });
      pnlValues.push(p);

      // Direction
      const dir = String(t.direction || "long").toLowerCase();
      if (dir === "short") shortCount += 1; else longCount += 1;

      // Volume / Fees / Executions
      const qty = Number(t.qty ?? t.quantity ?? t.size ?? t.contracts) || 0;
      totalVolume += qty;
      // Frais réellement déduits = brut − net (sinon valeur saisie manuellement).
      totalFees += t.pnlGross != null ? (Number(t.pnlGross) - p) : (Number(t.fees ?? t.commission) || 0);
      totalExecutions += Number(t.executions ?? 0) || 1;

      // Open positions = pas d'exit
      if (!t.exit && !t.exit_time) openPositions += 1;

      // Hold duration
      const hold = durationSec(t.entry_time || t.entryTime || t.date, t.exit_time || t.exitTime);

      if (p > 0) {
        wins += 1; grossWin += p;
        if (hold !== null) { holdWinSum += hold; holdWinCount += 1; }
        if (!bestTrade || p > bestTrade.pnl) bestTrade = { ...t, pnl: p };
        if (curStreakSign === 1) curStreak += 1; else { curStreakSign = 1; curStreak = 1; }
        if (curStreak > maxWinStreak) maxWinStreak = curStreak;
      } else if (p < 0) {
        losses += 1; grossLoss += Math.abs(p);
        if (hold !== null) { holdLossSum += hold; holdLossCount += 1; }
        if (!worstTrade || p < worstTrade.pnl) worstTrade = { ...t, pnl: p };
        if (curStreakSign === -1) curStreak += 1; else { curStreakSign = -1; curStreak = 1; }
        if (curStreak > maxLossStreak) maxLossStreak = curStreak;
      } else {
        scratch += 1;
        curStreakSign = 0; curStreak = 0;
      }

      const dKey = String(t.date || "").slice(0, 10);
      dayMap.set(dKey, (dayMap.get(dKey) || 0) + p);
    }
    const winRate = sorted.length ? (wins / sorted.length) * 100 : 0;
    const avgWin = wins ? grossWin / wins : 0;
    const avgLoss = losses ? grossLoss / losses : 0;
    const profitFactor = grossLoss ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
    const expectancy = sorted.length ? pnl / sorted.length : 0;
    const avgTradePnL = expectancy;

    // Std dev des P&L
    let pnlStdDev = 0;
    if (pnlValues.length > 1) {
      const mean = pnl / pnlValues.length;
      const variance = pnlValues.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (pnlValues.length - 1);
      pnlStdDev = Math.sqrt(variance);
    }

    // Days stats
    let winDays = 0, loseDays = 0, winDaySum = 0, loseDaySum = 0;
    let bestDay = null, worstDay = null;
    for (const [k, v] of dayMap) {
      if (bestDay === null || v > bestDay.pnl) bestDay = { date: k, pnl: v };
      if (worstDay === null || v < worstDay.pnl) worstDay = { date: k, pnl: v };
      if (v > 0) { winDays += 1; winDaySum += v; }
      else if (v < 0) { loseDays += 1; loseDaySum += v; }
    }
    const tradingDays = dayMap.size;
    const avgDailyPnL = tradingDays ? pnl / tradingDays : 0;
    const avgWinDayPnL = winDays ? winDaySum / winDays : 0;
    const avgLoseDayPnL = loseDays ? loseDaySum / loseDays : 0;
    const avgDailyVolume = tradingDays ? sorted.length / tradingDays : 0;
    const avgTradeVolume = sorted.length ? totalVolume / sorted.length : 0;

    // Hold avg (en minutes)
    const avgHoldWinMin = holdWinCount ? holdWinSum / holdWinCount / 60 : 0;
    const avgHoldLossMin = holdLossCount ? holdLossSum / holdLossCount / 60 : 0;

    // SQN = sqrt(N) * mean(P&L) / std(P&L)
    const sqn = pnlStdDev > 0 ? Math.sqrt(pnlValues.length) * (expectancy / pnlStdDev) : 0;

    // Expectancy ratio = avg win / avg loss * win rate / loss rate
    const lossRate = sorted.length ? losses / sorted.length : 0;
    const winR = sorted.length ? wins / sorted.length : 0;
    const expectancyRatio = (avgLoss > 0 && lossRate > 0) ? (winR * avgWin) / (lossRate * avgLoss) : 0;

    // Kelly % = winRate - (lossRate / (avgWin/avgLoss))
    const kellyPct = avgLoss > 0 ? (winR - lossRate * (avgLoss / avgWin || 0)) * 100 : 0;

    // K-Ratio (approximation simple : pente / écart-type des résidus de l'equity)
    let kRatio = 0;
    if (curve.length > 2) {
      const n = curve.length;
      const xs = curve.map((_, i) => i);
      const ys = curve.map(c => c.cum);
      const sumX = xs.reduce((a, b) => a + b, 0);
      const sumY = ys.reduce((a, b) => a + b, 0);
      const meanX = sumX / n, meanY = sumY / n;
      let num = 0, den = 0;
      for (let i = 0; i < n; i++) { num += (xs[i] - meanX) * (ys[i] - meanY); den += (xs[i] - meanX) ** 2; }
      const slope = den > 0 ? num / den : 0;
      const intercept = meanY - slope * meanX;
      let resVar = 0;
      for (let i = 0; i < n; i++) { resVar += (ys[i] - (slope * xs[i] + intercept)) ** 2; }
      const stdRes = n > 2 ? Math.sqrt(resVar / (n - 2)) : 0;
      kRatio = stdRes > 0 ? slope / stdRes : 0;
    }

    return {
      total: sorted.length, pnl, wins, losses, scratch, winRate,
      avgWin, avgLoss, profitFactor, expectancy, maxDD,
      bestTrade, worstTrade, bestDay, worstDay,
      curve, sorted,
      longCount, shortCount, totalFees, totalVolume, openPositions, totalExecutions,
      avgHoldWinMin, avgHoldLossMin,
      maxWinStreak, maxLossStreak,
      tradingDays, winDays, loseDays,
      avgDailyPnL, avgWinDayPnL, avgLoseDayPnL,
      avgDailyVolume, avgTradeVolume, avgTradePnL,
      pnlStdDev, sqn, expectancyRatio, kellyPct, kRatio,
    };
  }, [accountTrades]);

  /* Courbe du compte puis fenêtre 1S/1M/3M/6M/1A. La maille est la MÊME partout
     — un point par trade, l'année comme la semaine (cf. lib/ui/pnlCurve) : seule
     la profondeur change d'une pastille à l'autre, pas la nature du tracé. */
  const curve = React.useMemo(() => windowSeries(fullCurve, period, p => p.date), [fullCurve, period]);

  /* ─── Contrat du compte : objectifs de passage, puis retraits ───────────
     Le magasin est générique (`useCloudState`) et PARTAGÉ avec la liste des
     comptes : la colonne « payout dispo » y lit les mêmes retraits, sinon les
     deux pages annonceraient deux soldes. */
  const [contractStore, setContractStore] = useCloudState(CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, {});
  const contracts = React.useMemo(() => normalizeStore(contractStore), [contractStore]);
  const contract = React.useMemo(() => contractOf(contracts, accountId), [contracts, accountId]);
  /* La grille du programme quand le compte en a un, le barème par taille
     sinon — la même porte que la liste des comptes. */
  const accountRules = React.useMemo(
    () => rulesForAccount(account, contract, firmById.get(account?.firm_id)),
    [account, contract, firmById],
  );
  const isFunded = contractTypeOf(account, contract) === "funded";
  const objectives = React.useMemo(
    () => resolveObjectives(contract, accountRules, { funded: isFunded }),
    [contract, accountRules, isFunded],
  );
  /* Un financé a son propre plancher, compté depuis le passage et retraits
     déduits : les gains de l'éval ne doivent pas lui prêter une marge. */
  const evalState = React.useMemo(
    () => evalProgress(
      accountTrades, objectives,
      isFunded ? { from: contract.fundedAt, payouts: contract.payouts } : {},
    ),
    [accountTrades, objectives, isFunded, contract],
  );
  const payout = React.useMemo(
    () => payoutState(accountTrades, contract, objectives), [accountTrades, contract, objectives]
  );

  /* Les trois écritures passent par `normalizeStore` : le magasin peut venir
     d'une version antérieure, et une écriture ne doit pas y figer une forme
     qu'on ne saurait plus relire. */
  const patchContract = React.useCallback((patch) => {
    setContractStore(prev => withContract(normalizeStore(prev), accountId, patch));
  }, [setContractStore, accountId]);
  const addPayout = React.useCallback((p) => {
    setContractStore(prev => withPayout(normalizeStore(prev), accountId, p));
  }, [setContractStore, accountId]);
  const removePayout = React.useCallback((id) => {
    setContractStore(prev => withoutPayout(normalizeStore(prev), accountId, id));
  }, [setContractStore, accountId]);

  const [passError, setPassError] = React.useState("");
  /* Fiche « Règles » : tout ce que la firme impose à ce compte, et à tous ses
     comptes — consistance, jours qualifiants, DLL, DD, contrats max… */
  const [showRules, setShowRules] = React.useState(false);
  /* Passer financé ne MODIFIE pas ce compte : on en crée un neuf (même chemin
     que la page Comptes, `passAccountToFunded`). Changer le type sur place
     faisait hériter au funded des trades et du P&L de l'évaluation — un solde
     gonflé, un drawdown et des payouts calculés sur des gains d'éval. L'eval
     part dans « Comptes eval passés », et la page bascule sur le nouveau
     compte, dont le contrat part du jour du passage. */
  const passFunded = React.useCallback(async () => {
    if (!account || !user?.id) return;
    setPassError("");
    try {
      const evalTradeIds = accountTrades.map(tr => tr.id).filter(Boolean);
      const { funded, archive } = await passAccountToFunded(account, evalTradeIds, user.id);
      const day = getLocalDateString(new Date());
      /* Le programme suit le compte dans sa nouvelle vie : sans lui, le
         financé retomberait sur le barème par taille au lieu de la grille
         financée de son programme. */
      setContractStore(prev => withContract(normalizeStore(prev), funded.id, { fundedAt: day, program: contract.program }));
      setArchivedMeta?.(prev => ({ ...(prev || {}), [account.id]: archive }));
      setAccounts?.(prev => [funded, ...(prev || []).filter(a => a.id !== account.id)]);
      setSelectedAccountDetailId?.(funded.id);
    } catch (e) {
      setPassError(e instanceof Error ? e.message : "Le compte n'a pas pu être marqué financé.");
    }
  }, [account, user, accountTrades, contract.program, setContractStore, setArchivedMeta, setAccounts, setSelectedAccountDetailId]);

  /* Avant le garde du dessous : sans compte chargé, `account` est introuvable
     et la page annonce « compte introuvable » — un message d'erreur pour ce
     qui n'est qu'une requête en cours. */
  if (showSkeleton(accountsLoading && accounts.length === 0)) {
    return <PageSkeleton variant="detail" label={t("nav.accounts")} gap={24} stats={4} />;
  }

  // Vue normale sans compte, ou vue archivée sans aucun compte archivé.
  if ((!isArchivedView && !account) || (isArchivedView && archivedAccts.length === 0)) {
    /* Même squelette que la page pleine — retour dans sa barre, message dans une
       carte : l'écran vide reste une page de l'app, pas un cul-de-sac. */
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20, fontFamily: "var(--font-sans)" }} className="anim-1">
        <div style={{ display: "flex", alignItems: "center", minWidth: 0, margin: "-7px -8px" }}>
          <BackLink label={t("nav.accounts")} onClick={() => setPage?.("accounts")} />
        </div>
        <div style={{ ...CARD, padding: 40, textAlign: "center", color: T.textMut, fontSize: 13 }}>
          {isArchivedView ? "Aucun compte eval passé." : "Compte introuvable."}
        </div>
      </div>
    );
  }

  const aggregatedAll = isArchivedView && filterId === "all";
  const displayName = aggregatedAll
    ? "Comptes eval passés"
    : (account?.name || "Compte");

  /* Un compte en échec se lit sous son type d'AVANT : c'est lui qui dit quel
     visage de la carte de contrat montrer, et quel barème appliquer. */
  const type = account ? contractTypeOf(account, contract) : "live";
  const failedSuffix = isFailedAccount(account) ? " · Échec" : "";
  const typeLabel = aggregatedAll
    ? `${archivedAccts.length} compte${archivedAccts.length > 1 ? "s" : ""} archivé${archivedAccts.length > 1 ? "s" : ""}`
    : isArchivedView
      ? `Eval passé${account?.eval_account_size ? ` ${account.eval_account_size}` : ""}`
      : type === "eval"
        ? `Eval${account?.eval_account_size ? ` ${account.eval_account_size}` : ""}${failedSuffix}`
        : type === "funded"
          ? `Funded${account?.eval_account_size ? ` ${account.eval_account_size}` : ""}${failedSuffix}`
          : "Live";

  const showContract = !isArchivedView && !!account && (type === "eval" || type === "funded");
  /* Point de départ des règles : le passage pour un financé (son plancher
     repart de là), le premier trade pour une évaluation. */
  const contractSince = type === "funded"
    ? (contract.fundedAt || null)
    : accountTrades.reduce((min, tr) => {
        const d = String(tr?.date || "").split("T")[0];
        return d && (!min || d < min) ? d : min;
      }, null);

  // Capital : agrégat (somme des tailles) en vue « tous », sinon celui du compte.
  const capitalAgg = archivedAccts.reduce((s, a) => s + (parseAccountSize(a.eval_account_size) || 0), 0);
  const capital = aggregatedAll ? (capitalAgg > 0 ? capitalAgg : null) : parseAccountSize(account?.eval_account_size);

  /* Cible et plancher tracés sur la courbe, dans son unité (le P&L cumulé) ;
     le libellé, lui, parle en valeur du compte quand la taille est connue —
     c'est le nombre que la firme affiche. */
  /* Le résumé reste entièrement blanc : les chiffres sont lus avec l'encre
     neutre du thème plutôt qu'avec la couleur de la firme ou du broker. */
  const heroBg = T.white;
  const heroInk = T.text;


  /* Le titre ouvre le menu des comptes : on passe au compte voisin sans
     remonter à la firme. La vue agrégée des eval passés n'a pas de compte
     courant, elle garde un titre simple. */
  const openAccount = (id) => { setSelectedAccountDetailId?.(id); setPage?.("account-detail"); };
  const heroH1 = (
    <h1 style={{ ...TYPE.title3, margin: 0, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
      {displayName}
    </h1>
  );
  const heroTitle = isArchivedView ? heroH1 : (
    <AccountSwitcher
      accounts={switcherAccounts.live}
      failed={switcherAccounts.failed}
      firms={firms}
      trades={trades}
      currentId={accountId}
      onOpenAccount={openAccount}
    >
      {heroH1}
    </AccountSwitcher>
  );

  const chartGuides = showContract
    ? [
        evalState.target > 0
          ? { key: "target", name: "Cible", value: evalState.target, color: T.pnlPos }
          : null,
        evalState.maxDD > 0
          ? { key: "mll", name: "MLL", value: evalState.floor, color: T.pnlNeg }
          : null,
      ].filter(Boolean).map(g => ({ ...g, label: fmt((capital || 0) + g.value) }))
    : [];
  const balance = capital !== null ? capital + stats.pnl : null;

  // Delta affiché sous le chiffre héros : variation sur la fenêtre choisie.
  const firstCum = curve.length ? curve[0].cum : 0;
  const lastCum = curve.length ? curve[curve.length - 1].cum : 0;
  const deltaAbs = lastCum - firstCum;
  /* Base du pourcentage : le SOLDE au début de la fenêtre, c'est-à-dire le
     capital du compte plus le cumulé déjà acquis à ce moment-là — même règle que
     le dashboard. Le capital seul ignorait le chemin déjà parcouru ; le cumulé
     seul figeait le rapport quand la fenêtre part de zéro et l'affolait quand
     elle en partait de tout près. Magnitude seule : c'est la flèche qui porte le
     sens de la variation. Sans base connue, pas de pourcentage du tout. */
  const deltaBase = capital ? Math.abs(capital + firstCum) : Math.abs(firstCum);
  const deltaPct = deltaBase ? Math.abs((deltaAbs / deltaBase) * 100) : null;
  const deltaColor = deltaAbs > 0 ? T.pnlPos : deltaAbs < 0 ? T.pnlNeg : T.textSub;

  /* Identité affichée : celle de la prop firm du compte (logo + nom). La
     plateforme d'exécution ne sert qu'à l'import, elle n'apparaît pas ici.
     Sans firme (live ou démo personnel), on retombe sur le broker. */
  const brand = accountBrand(account, firms);
  const brokerLine = [brand.label || null, typeLabel].filter(Boolean).join(" · ");
  const brokerLogo = brand.logo || (account ? resolvePlatformIcon(account.broker) : null);

  /* Trades du plus récent au plus ancien. La liste se déplie SUR PLACE, comme
     celle de la page d'une firme : l'ancien « Voir plus » quittait la page pour
     un journal non filtré, où le compte qu'on regardait était perdu de vue. */
  const sortedTrades = [...accountTrades]
    .sort((a, b) => msOf(b.date || b.entry_time || 0) - msOf(a.date || a.entry_time || 0));

  // Chiffre héros de la maquette : « Valeur du compte » = capital + P&L. Sans
  // capital connu (compte live sans taille saisie), on retombe sur le P&L seul
  // plutôt que d'afficher un montant faux.
  const heroValue = balance !== null ? balance : stats.pnl;

  const sincePct = capital ? (stats.pnl / capital) * 100 : null;
  const kpiCards = [
    {
      label: capital !== null ? "Solde" : "P&L",
      value: fmt(balance !== null ? balance : stats.pnl, balance === null),
      color: balance === null ? (stats.pnl > 0 ? T.pnlPos : stats.pnl < 0 ? T.pnlNeg : undefined) : undefined,
      sub: sincePct != null && stats.total > 0 ? `${sincePct > 0 ? "+" : ""}${sincePct.toFixed(2)}% depuis le début` : null,
      subColor: sincePct > 0 ? T.pnlPos : sincePct < 0 ? T.pnlNeg : undefined,
    },
    {
      label: t("accountsPage.winRateL"),
      value: stats.total > 0 ? `${Math.round(stats.winRate)}%` : "—",
      sub: stats.total > 0 ? `${stats.wins} gagnant${stats.wins > 1 ? "s" : ""} · ${stats.losses} perdant${stats.losses > 1 ? "s" : ""}` : null,
    },
    {
      label: t("accountsPage.profitFactor"),
      value: stats.profitFactor === Infinity ? "∞" : (stats.total > 0 ? stats.profitFactor.toFixed(2) : "—"),
      sub: stats.total > 0 ? `Espérance ${fmt(stats.expectancy, true)} / trade` : null,
    },
  ];

  /* Suppression du compte, en tout point celle de la page d'une prop firm :
     ses trades partent avec lui, donc le cache local doit être re-synchronisé
     sinon useTrades() les ressert jusqu'au prochain rechargement. La page
     disparaît avec son sujet — on remonte au parent DIRECT, comme le retour
     de la barre : la firme du compte, ou la liste des comptes. */
  const onDeleteAccount = async () => {
    if (!account) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteTradingAccount(account.id, user?.id);
      setAccounts?.((prev) => (prev || []).filter((a) => a.id !== account.id));
      await refreshTradesCache(user?.id);
      setConfirmDelete(false);
      setPage?.("accounts");
    } catch (e) {
      setDeleteError(firmErrorLabel(e));
      setDeleting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, fontFamily: "var(--font-sans)" }} className="anim-1">

      {/* ═══ 1. BARRE D'ACTIONS ═══
          Une ligne à elle seule, comme sur la page d'une prop firm : le retour à
          gauche, les actions à droite. Elles étaient jusqu'ici posées dans la
          ligne d'identité, où elles se disputaient la place avec le nom du
          compte — un nom long les repoussait hors de l'écran.

          Le retour mène au parent DIRECT du compte, et à lui seul : sa prop firm
          quand il en a une, la liste des comptes sinon. La liste reste joignable
          en un clic depuis la page de la firme, qui porte déjà son propre
          retour — inutile de la doubler ici. */}
      {/* Le retour appartient à l'EN-TÊTE, pas à une section : il se pose donc
          plus près de l'identité (16 px) que les sections ne le sont entre elles
          (24 px, le `gap` du conteneur). D'où la marge négative — le lien et le
          nom qu'il surmonte se lisaient sinon comme deux blocs sans rapport. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: -8 }}>
        <div style={{ display: "flex", alignItems: "center", minWidth: 0, margin: "-7px -8px" }}>
          {/* Toujours vers la liste : la firme n'a plus de page à elle. */}
          <BackLink label={t("nav.accounts")} onClick={() => setPage?.("accounts")} />
        </div>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {/* Règles du compte — en tête de barre : c'est la question qu'on se
              pose avant de trader (« combien puis-je perdre aujourd'hui ? »),
              pas un réglage. Réservée aux comptes de prop firm, les seuls à
              avoir des règles. */}
          {showContract && (
            <button
              type="button"
              onClick={() => setShowRules(true)}
              aria-label={t("propRules.title")}
              title={t("propRules.title")}
              /* Seule action LIBELLÉE de la barre : l'icône « i » seule se lit
                 comme une aide sur la page, pas comme les règles du compte. */
              style={{ ...pillActionStyle(), width: "auto", padding: "0 14px", gap: 6, ...TYPE.label }}
              {...hoverGhost}
            >
              <Info size={14} strokeWidth={1.75} /> {t("propRules.button")}
            </button>
          )}

          {/* Rattachement à une prop firm. Le réglage existait déjà dans la
              modale « Modifier », noyé sous quatre autres champs : ici c'est une
              action à part entière, à un clic du compte qu'elle concerne. */}
          {!isArchivedView && account && (
            <LinkFirmMenu
              account={account}
              firms={firms}
              onLinked={(next) =>
                setAccounts?.((prev) => (prev || []).map((a) => (a.id === next.id ? { ...a, ...next } : a)))
              }
              onCreateFirm={() => setPage?.("accounts")}
            />
          )}

          {/* Modification du compte — même modale que la page Comptes et la page
              d'une firme. Absente en vue archivée : un eval passé n'existe plus
              en base, il n'y a rien à modifier.

              Même sobriété que le rattachement : texte simple, fond au survol. */}
          {!isArchivedView && account && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={t("accountModal.editTitle")}
              title={t("accountModal.editTitle")}
              style={pillActionStyle()}
              {...hoverGhost}
            >
              <Pencil size={14} strokeWidth={1.75} />
            </button>
          )}

          {/* Suppression — pastille ronde à l'extrémité, comme sur la page d'une
              prop firm : le destructif ne porte pas de libellé et ferme la
              barre. Absente en vue archivée, où le compte n'existe plus en
              base. */}
          {!isArchivedView && account && (
            <button
              type="button"
              onClick={() => { setDeleteError(""); setConfirmDelete(true); }}
              aria-label={t("common.delete")}
              title={t("common.delete")}
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 34, height: 34, borderRadius: 999,
                border: `1px solid ${T.border}`, background: T.white, color: T.textMut, cursor: "pointer",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = T.red; e.currentTarget.style.borderColor = T.redBd; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = T.textMut; e.currentTarget.style.borderColor = T.border; }}
            >
              <Trash2 size={14} strokeWidth={1.75} />
            </button>
          )}

          {/* Vue archivée : filtre par compte passé. Le même contrôle que les
              filtres des tableaux de la DA, plutôt qu'un menu natif — il porte
              son état dans son libellé (« Compte · Topstep 50k »). */}
          {isArchivedView && (
            <TableFilter
              label="Compte"
              value={filterId === "all" ? "" : filterId}
              options={archivedAccts.map(a => ({ id: a.id, label: a.name || "Compte" }))}
              onChange={(v) => setFilterId(v || "all")}
            />
          )}
        </div>
      </div>

      {deleteError && (
        <div style={{
          fontSize: 12, color: T.red, background: T.redBg, border: `1px solid ${T.redBd}`,
          borderRadius: 8, padding: "9px 12px",
        }}>
          {deleteError}
        </div>
      )}

      {/* ═══ 2. BANDEAU DU COMPTE ═══
          Une carte blanche qui porte l'identité à gauche (vignette,
          « métriques du compte », nom, broker · type) et les trois chiffres
          qu'on vérifie en ouvrant un compte à droite : solde, win rate, profit
          factor, chacun avec la ligne qui le replace. Sur toute la vie du
          compte, pas sur la période de la courbe : c'est un bilan, pas un zoom.
          L'identité sur le blanc, les chiffres sur la couleur de la maison :
          un aplat entier criait plus fort que ce qu'il portait. */}
      <section
        aria-label="Résumé du compte"
        style={{
          ...CARD, borderRadius: 10, color: T.text, overflow: "hidden",
          display: "flex", alignItems: "stretch",
          flexWrap: "wrap", minHeight: 146, padding: 0, boxSizing: "border-box",
        }}
      >
        <div style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 13, minWidth: 0, padding: "20px 24px", boxSizing: "border-box" }}>
          <LogoTile src={brokerLogo} size={40} name={displayName} />
          <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
            <span style={{ ...TYPE.caption2, textTransform: "uppercase", opacity: 0.55 }}>
              Métriques du compte
            </span>
            {heroTitle}
            {brokerLine && (
              <span style={{ ...TYPE.caption2, opacity: 0.55, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {brokerLine}
              </span>
            )}
          </div>
        </div>

        {/* L'identité reste sur le blanc de la carte ; les trois chiffres
            partagent UNE zone à la couleur de la maison, coupée par des filets
            de leur encre — une seule pièce, pas trois tuiles. */}
        <dl style={{
          flex: "2 1 480px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          rowGap: 14, margin: 0, minWidth: 0, padding: "20px 24px", boxSizing: "border-box",
          background: heroBg, color: heroInk,
          borderLeft: `1px solid color-mix(in srgb, ${heroInk} 22%, transparent)`,
        }}>
          {kpiCards.map((k, i) => (
            <div key={k.label} style={{
              borderLeft: i > 0 ? `1px solid color-mix(in srgb, ${heroInk} 22%, transparent)` : "none",
              paddingLeft: i > 0 ? 20 : 0, paddingRight: 20,
              display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3, minWidth: 0,
            }}>
              <dt style={{ ...TYPE.caption2, textTransform: "uppercase", opacity: 0.72 }}>{k.label}</dt>
              <dd style={{ ...TYPE.title2, ...TABULAR, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {k.value}
              </dd>
              {k.sub && (
                <dd style={{ ...TYPE.caption, ...TABULAR, margin: 0, opacity: 0.72, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {k.sub}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </section>

      {/* ═══ 3. COURBE ═══
          Sur toute la largeur de la page, hors carte et à fond perdu à gauche
          (`bleedLeft`) : c'est la pièce maîtresse, la serrer à côté des trades
          la réduisait à une vignette. Les trades récents passent en bas. */}
      <div>
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, rowGap: 8, minHeight: 32 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.callout, color: T.text, whiteSpace: "nowrap" }}>
              Courbe du compte
            </span>
            <PeriodPills value={period} onChange={setPeriod} />
          </div>

          {/* Chiffre héros + variation sur la période affichée. */}
          <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 4, minHeight: 72, padding: "17px 0 18px", boxSizing: "border-box" }}>
            <span style={{ ...TYPE.display, ...TABULAR, color: T.text, whiteSpace: "nowrap" }}>
              {fmt(heroValue, false)}
            </span>
            {curve.length > 1 && (
              <span title="Variation sur la période affichée" style={{ ...TYPE.label, ...TABULAR, color: deltaColor, whiteSpace: "nowrap" }}>
                {deltaAbs > 0 ? "+" : ""}{fmt(deltaAbs, false)}
                {deltaPct != null ? ` ${deltaAbs >= 0 ? "+" : "-"}${deltaPct.toFixed(2)}%` : ""}
              </span>
            )}
          </div>

          <PnlChart
            points={curve}
            guides={chartGuides}
            valueOffset={capital || 0}
            /* Vue « eval passés » agrégée : plusieurs comptes, donc pas de type
               unique — on prend l'accent des agrégats. */
            color={T.textSub}
          />
        </div>
      </div>

      {/* ═══ 4. OBJECTIFS ═══
          Réservés aux comptes de prop firm : un compte live n'a ni cible à
          atteindre ni retrait à demander. Absents aussi de la vue agrégée des
          eval passés, qui porte plusieurs comptes et donc plusieurs contrats. */}
      {showContract && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <ContractCard
            funded={type === "funded"}
            firmName={firmById.get(account.firm_id)?.name}
            since={contractSince}
            capital={capital}
            contract={contract}
            objectives={objectives}
            rules={accountRules}
            progress={evalState}
            payout={payout}
            onPatch={patchContract}
            onAddPayout={addPayout}
            onRemovePayout={removePayout}
            onPassFunded={passFunded}
          />
          {passError && (
            <div style={{ ...TYPE.label, color: T.red }}>{passError}</div>
          )}
        </div>
      )}

      {/* ================= CALENDRIER + STATISTIQUES (node 369:4167) =========
          Côte à côte : le calendrier dit « quand », les statistiques
          « combien », et les deux décrivent la même période — les poser l'un
          sous l'autre obligeait à faire défiler pour les comparer. Le
          calendrier porte les trades du compte affiché (ou du filtre, en vue
          archivée) et s'ouvre sur le dernier mois tradé. */}
      <StatsSection
        stats={stats}
        periodStats={periodStats}
        capital={capital}
        balance={balance}
        expanded={statsExpanded}
        onToggle={() => setStatsExpanded(v => !v)}
        calendar={
          <MonthCalendar
            trades={accountTrades}
            title="Performance journalière"
            onDayClick={!isArchivedView ? () => setPage?.("trades") : undefined}
          />
        }
      />

      {/* Les derniers trades, en pied de page : la courbe a pris toute la
          largeur, ils ne la bordent plus. */}
      <RecentTradesCard
        trades={sortedTrades}
        onOpen={() => setPage?.("trades")}
        onMore={!isArchivedView ? () => setPage?.("trades") : undefined}
      />

      {confirmDelete && account && (
        <ConfirmModal
          title={t("firms.deleteAccountTitle")}
          message={t("firms.deleteAccountMsg").replace("{name}", account.name || "")}
          confirmLabel={t("common.delete")}
          busy={deleting}
          onConfirm={onDeleteAccount}
          onClose={() => setConfirmDelete(false)}
        />
      )}

      {showRules && account && (
        <AccountRulesSheet
          account={account}
          firm={firmById.get(account.firm_id) || null}
          contract={contract}
          objectives={objectives}
          phase={isFunded ? "funded" : "eval"}
          onSetProgram={(key) => patchContract({ program: key })}
          onClose={() => setShowRules(false)}
        />
      )}

      {editing && account && (
        <AccountModal
          account={account}
          firms={firms}
          userId={user?.id}
          onClose={() => setEditing(false)}
          onSaved={(next) =>
            setAccounts?.((prev) => (prev || []).map((a) => (a.id === next.id ? { ...a, ...next } : a)))
          }
        />
      )}
    </div>
  );
}

/* Pastille d'action de la barre du haut — partagée par « Modifier » et par le
   rattachement à une firme, pour que les deux ne divergent pas. */
/**
 * Pilule de la barre d'actions. `solid` pose l'aplat d'encre de l'action
 * première — une seule par barre, sans quoi rien n'est mis en avant.
 *
 * L'encre posée dessus est `textInverted` et non `onSolid` : l'aplat est celle
 * du thème, qui s'inverse en sombre, et la lettre doit s'inverser avec lui.
 */
/* Actions de la barre en icône seule (le libellé passe en infobulle), dans
   la même pastille ronde que la corbeille qui ferme la barre : trois
   boutons de même forme, l'action se lit à l'icône. */
function pillActionStyle() {
  return {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: 34, height: 34, padding: 0, borderRadius: 999,
    border: `1px solid ${T.border}`, background: T.white, color: T.textMut,
    cursor: "pointer", fontFamily: "inherit",
    transition: "color 120ms var(--ease-out, ease)",
  };
}

const hoverGhost = {
  onMouseEnter: (e) => { e.currentTarget.style.color = T.text; },
  onMouseLeave: (e) => { e.currentTarget.style.color = T.textMut; },
};

/* ---------------------------------------------------------------------------
   Rattachement du compte à une prop firm.

   Le lien est une simple colonne `firm_id` sur le compte. Deux règles métier
   l'accompagnent, reprises de la modale de compte :
     - tous les comptes d'une même firme passent par la MÊME plateforme, donc
       rattacher réaligne le broker du compte sur celui de la firme ;
     - un compte peut redevenir isolé (`firm_id = null`), d'où l'entrée
       « Compte isolé » quand une firme est déjà liée.
   ------------------------------------------------------------------------- */
function LinkFirmMenu({ account, firms = [], onLinked, onCreateFirm }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const ref = React.useRef(null);

  // Clic extérieur et Échap : gérés par le Popover, qui rend la liste hors de `ref`.
  const close = React.useCallback(() => setOpen(false), []);

  const linked = firms.find((f) => f.id === account?.firm_id) || null;

  const link = async (firmId) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const firm = firms.find((f) => f.id === firmId) || null;
      const patch = { firm_id: firmId || null };
      // Rattaché : le broker suit la plateforme de la firme. Détaché : le compte
      // garde le sien, il n'y a plus de firme pour l'imposer.
      if (firm) patch.broker = platformName(firm.platform) || null;
      await updateTradingAccount(account.id, patch);
      onLinked?.({ ...account, ...patch });
      setOpen(false);
    } catch (e) {
      setError(firmErrorLabel(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={linked ? "Changer de prop firm" : "Relier à une prop firm"}
        title={linked ? "Changer de prop firm" : "Relier à une prop firm"}
        style={pillActionStyle()}
        {...hoverGhost}
      >
        <Link2 size={14} strokeWidth={1.75} />
      </button>

      <Popover
        anchorRef={ref}
        open={open}
        onClose={close}
        align="end"
        minWidth={240}
        maxHeight={300}
        role="listbox"
        className="anim-pop"
        style={{
          background: T.white, border: "none", borderRadius: 12,
          boxShadow: "var(--elev-overlay)", padding: 6,
        }}
      >
        <>
          {error && (
            <div style={{ padding: "6px 8px", fontSize: 11, color: T.red, lineHeight: 1.4 }}>{error}</div>
          )}

          {firms.length === 0 ? (
            <>
              <div style={{ padding: "8px 10px", fontSize: 12, color: T.textSub, lineHeight: 1.45 }}>
                Aucune prop firm enregistrée pour l&apos;instant.
              </div>
              <button type="button" onClick={() => { setOpen(false); onCreateFirm?.(); }} style={firmOptionStyle(false)}>
                <span style={{
                  width: 20, height: 20, borderRadius: "50%", flexShrink: 0,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: T.accentBg, color: T.textSub,
                }}>
                  <Plus size={12} strokeWidth={2} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>Créer une prop firm</span>
              </button>
            </>
          ) : (
            firms.map((f) => {
              const active = f.id === account?.firm_id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  disabled={busy}
                  onClick={() => link(f.id)}
                  style={firmOptionStyle(active)}
                  onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = T.accentBg; }}
                  onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
                >
                  <LogoTile src={firmLogo(f)} size={20} name={f.name} />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.name}
                  </span>
                  {active && <Check size={14} strokeWidth={2} style={{ flexShrink: 0, color: T.textSub }} />}
                </button>
              );
            })
          )}

          {linked && (
            <>
              <div style={{ height: 1, background: T.border, margin: "6px 4px" }} />
              <button type="button" disabled={busy} onClick={() => link("")} style={firmOptionStyle(false)}
                onMouseEnter={(e) => { e.currentTarget.style.background = T.accentBg; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}>
                <span style={{ width: 20, flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, color: T.textSub }}>Compte isolé (aucune firme)</span>
              </button>
            </>
          )}
        </>
      </Popover>
    </div>
  );
}

function firmOptionStyle(active) {
  return {
    width: "100%", display: "flex", alignItems: "center", gap: 8,
    padding: "8px 10px", borderRadius: 8, border: "none",
    background: active ? T.accentBg : "transparent",
    color: T.text, fontSize: 13, fontWeight: 500,
    cursor: "pointer", fontFamily: "inherit", textAlign: "left",
    transition: "background 120ms var(--ease-out, ease)",
  };
}

/* ---------------------------------------------------------------------------
   Statistiques : 4 cartes de listes « libellé → valeur » (volume d'activité,
   argent, avantage statistique, régularité quotidienne). La maquette n'en
   montre que 4 lignes par carte ; « Voir plus » déplie la totalité des mesures
   déjà calculées par la page (aucune statistique n'est perdue).
   ------------------------------------------------------------------------- */
function StatsSection({ stats, periodStats, capital, balance, expanded, onToggle, calendar = null }) {
  const money = (v) => fmt(v);
  const num = (v, dec = 2) => Number(v).toFixed(dec);
  const mins = (m) => {
    if (!m) return "—";
    if (m < 1) return `${Math.round(m * 60)}s`;
    const mm = Math.round(m);
    if (mm < 60) return `${mm} min`;
    const h = Math.floor(mm / 60);
    const r = mm % 60;
    return r === 0 ? `${h} h` : `${h} h ${r} min`;
  };

  const groups = [
    {
      title: "Trades",
      rows: [
        { label: t("accountsPage.totalTradesL"), value: String(stats.total) },
        { label: t("accountsPage.winners"), value: String(stats.wins) },
        { label: t("accountsPage.losers"), value: String(stats.losses) },
        { label: t("accountsPage.scratch"), value: String(stats.scratch) },
        { label: t("accountsPage.longTrades"), value: String(stats.longCount) },
        { label: t("accountsPage.shortTrades"), value: String(stats.shortCount) },
        { label: t("accountsPage.maxWinStreakL"), value: String(stats.maxWinStreak) },
        { label: t("accountsPage.maxLossStreakL"), value: String(stats.maxLossStreak) },
        { label: t("accountsPage.totalExecsL"), value: String(stats.totalExecutions) },
        { label: t("accountsPage.avgTradeVolume"), value: stats.avgTradeVolume ? num(stats.avgTradeVolume, 1) : "—" },
        { label: t("accountsPage.avgHoldWin"), value: mins(stats.avgHoldWinMin) },
        { label: t("accountsPage.avgHoldLoss"), value: mins(stats.avgHoldLossMin) },
        { label: t("accountsPage.openPositions"), value: String(stats.openPositions) },
      ],
    },
    {
      title: "P&L",
      rows: [
        { label: t("accountsPage.totalPnL"), value: money(stats.pnl) },
        { label: t("accountsPage.accountBalance"), value: balance !== null ? fmtNoCents(balance) : "—" },
        { label: t("accountsPage.bestTrade"), value: stats.bestTrade ? money(stats.bestTrade.pnl) : "—" },
        { label: t("accountsPage.worstTrade"), value: stats.worstTrade ? money(stats.worstTrade.pnl) : "—" },
        { label: t("accountsPage.maxDrawdown"), value: stats.maxDD > 0 ? `-${fmtNoCents(stats.maxDD)}` : "—" },
        { label: t("accountsPage.totalFees"), value: money(stats.totalFees) },
        { label: t("accountsPage.pnlStdDevL"), value: stats.pnlStdDev > 0 ? money(stats.pnlStdDev) : "—" },
        { label: t("accountsPage.sqn"), value: stats.pnlStdDev > 0 ? num(stats.sqn) : "—" },
        { label: t("accountsPage.kRatio"), value: stats.curve.length > 2 ? num(stats.kRatio) : "—" },
      ],
    },
    {
      // Espérance et « P&L moy. / trade » sont la même mesure (pnl / nb trades) :
      // une seule ligne, sinon la carte affiche deux fois le même chiffre.
      title: t("accountsPage.catEdge"),
      rows: [
        { label: t("accountsPage.profitFactor"), value: periodStats.profitFactor === Infinity ? "∞" : (periodStats.total > 0 ? num(periodStats.profitFactor) : "—") },
        { label: t("accountsPage.winRateL"), value: periodStats.total > 0 ? `${periodStats.winRate.toFixed(1)}%` : "—" },
        { label: t("accountsPage.expectancyL"), value: stats.total > 0 ? money(stats.expectancy) : "—" },
        { label: t("accountsPage.avgWinner"), value: stats.wins ? money(stats.avgWin) : "—" },
        { label: t("accountsPage.avgLoser"), value: stats.losses ? `-${fmt(stats.avgLoss)}` : "—" },
        { label: t("accountsPage.expectancyRatioL"), value: stats.expectancyRatio > 0 ? num(stats.expectancyRatio) : "—" },
      ],
    },
    {
      title: t("accountsPage.catDaily"),
      rows: [
        { label: t("accountsPage.winLoseDays"), value: `${stats.winDays} / ${stats.loseDays}` },
        { label: t("accountsPage.avgWinDayPnL"), value: stats.winDays ? money(stats.avgWinDayPnL) : "—" },
        { label: t("accountsPage.avgLoseDayPnL"), value: stats.loseDays ? money(stats.avgLoseDayPnL) : "—" },
        { label: t("accountsPage.avgDailyPnL"), value: stats.tradingDays ? money(stats.avgDailyPnL) : "—" },
        { label: t("accountsPage.totalDaysL"), value: String(periodStats.tradingDays) },
        { label: t("accountsPage.avgDailyVolume"), value: stats.tradingDays ? num(stats.avgDailyVolume, 1) : "—" },
      ],
    },
  ];

  // Capital connu → on l'expose plutôt que de le perdre (absent de la maquette).
  if (capital !== null) {
    groups[1].rows.splice(1, 0, { label: "Capital", value: fmtNoCents(capital) });
  }

  /* Une seule carte de tuiles plutôt que quatre colonnes de lignes : posée à
     côté du calendrier, elle n'a plus la largeur de quatre cartes, et une
     tuile (libellé au-dessus, chiffre en grand) se lit d'un coup d'œil là où
     une ligne libellé…valeur obligeait à suivre la ligne du regard.
     Douze mesures d'abord — celles qu'on vient chercher —, « Voir plus »
     déplie toutes les autres, déjà calculées. */
  const byLabel = new Map(groups.flatMap(g => g.rows).map(r => [r.label, r]));
  const pick = (key) => byLabel.get(t(key));
  const tone = (v) => (v > 0 ? T.pnlPos : v < 0 ? T.pnlNeg : undefined);
  const featured = [
    pick("accountsPage.totalTradesL"),
    { label: `${t("accountsPage.winners")} / ${t("accountsPage.losers")}`, value: `${stats.wins} / ${stats.losses}` },
    { ...pick("accountsPage.totalPnL"), value: fmt(stats.pnl, true), color: tone(stats.pnl) },
    pick("accountsPage.avgWinner"),
    pick("accountsPage.avgLoser"),
    pick("accountsPage.expectancyL"),
    pick("accountsPage.bestTrade"),
    pick("accountsPage.worstTrade"),
    pick("accountsPage.maxDrawdown"),
    pick("accountsPage.profitFactor"),
    pick("accountsPage.winRateL"),
    pick("accountsPage.avgHoldWin"),
  ].filter(Boolean);
  const taken = new Set([...featured.map(r => r.label), t("accountsPage.winners"), t("accountsPage.losers"), t("accountsPage.totalPnL")]);
  const tiles = expanded ? [...featured, ...[...byLabel.values()].filter(r => !taken.has(r.label))] : featured;
  const COLS = 3;
  const lastRowStart = tiles.length - (tiles.length % COLS || COLS);

  const statsCard = (
    <div style={{ ...CARD, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 14, height: "100%", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 32, flexWrap: "wrap" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.callout, color: T.text, flex: 1 }}>
          Statistiques
        </span>
        <span style={{ ...TYPE.label, color: T.textMut }}>
          {stats.total} trade{stats.total > 1 ? "s" : ""}
        </span>
        {/* Simple : les douze mesures qu'on vient chercher ; Avancé : toutes
            celles déjà calculées. Deux états nommés plutôt que « Voir plus » :
            on sait d'avance ce qu'on va obtenir. */}
        {/* Onglets en texte soulignés, comme le filtre de la page Comptes. */}
        <div role="group" aria-label="Niveau de détail" style={{ display: "inline-flex", alignItems: "stretch", gap: 18 }}>
          {[["simple", "Simple", false], ["advanced", "Avancé", true]].map(([id, label, on]) => {
            const active = expanded === on;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => { if (!active) onToggle(); }}
                style={{
                  ...TYPE.label, height: 32, padding: 0, border: "none", cursor: "pointer",
                  fontFamily: "inherit", background: "transparent",
                  color: active ? T.text : T.textMut, boxShadow: active ? `inset 0 -2px 0 ${T.text}` : "none",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      {/* Les rangées se partagent la hauteur de la carte (`1fr`) : posée à
          côté du calendrier, elle en prend la hauteur sans laisser de vide en
          bas. `repeat(3` : globals.css le ramène à deux colonnes sur mobile. */}
      <div style={{
        flex: 1, display: "grid", gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
        gridAutoRows: "1fr", columnGap: 36,
      }}>
        {tiles.map((r, i) => (
          <div key={r.label} style={{
            display: "flex", flexDirection: "column", justifyContent: "center", gap: 4,
            padding: "10px 0", minHeight: 36, minWidth: 0,
            borderBottom: i < lastRowStart ? `1px solid ${HAIRLINE}` : "none",
          }}>
            <span style={{ ...TYPE.label, color: T.textMut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.label}
            </span>
            <span style={{ ...TYPE.title3, ...TABULAR, color: r.color || T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  /* Les statistiques à gauche, le calendrier à droite, dans le rapport 5 / 6
     et à la même hauteur (`stretch`). Sous ~880 px, le `flex-wrap` passe le
     calendrier dessous. */
  return (
    <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "stretch" }}>
      <div style={{ flex: "5 1 400px", minWidth: 0 }}>{statsCard}</div>
      {calendar && <div style={{ flex: "6 1 440px", minWidth: 0 }}>{calendar}</div>}
    </div>
  );
}
