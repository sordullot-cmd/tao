"use client";

/**
 * Règles d'un compte de prop firm — la liste, et la fiche qui la porte.
 *
 * `RulesList` sert aux deux endroits où l'on lit une grille : l'aperçu de
 * l'assistant de création (avant d'acheter, on veut savoir ce qu'on achète) et
 * la fiche d'un compte existant. Une seule mise en forme, pour que le chiffre
 * vu à la création soit celui retrouvé ensuite.
 *
 * Une valeur que la grille ne publie pas n'est PAS affichée : un tiret parmi
 * quinze lignes se lit comme « aucune limite », exactement le contresens à
 * éviter. Seul `null` (la firme dit explicitement « aucune ») s'écrit.
 */

import React from "react";
import { ExternalLink, Pencil } from "lucide-react";
import { T, HAIRLINE } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { t, useLang } from "@/lib/i18n";
import { getCurrencySymbol } from "@/lib/userPrefs";
import { LogoTile } from "@/components/ui/accountRows";
import { PrimaryBtn, PillGroup } from "@/components/modals/AccountModals";
import { Modal, PreviewLine, PreviewRule, IconButton } from "@/components/ui/form";
import { parseAccountSize } from "@/lib/propFirms";
import {
  findProgram, programPhase, programSize,
} from "@/lib/propCatalog";
import { platformName } from "@/lib/brokers/platforms";
import { firmBrandId, firmLogo } from "@/lib/accountBrand";

const money = (n) => {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? "-" : ""}${getCurrencySymbol()}${Math.abs(v).toLocaleString("en-US")}`;
};

const ddKindLabel = (k) =>
  k === "intraday" ? t("propRules.ddIntraday") : k === "static" ? t("propRules.ddStatic") : t("propRules.ddEod");

/**
 * Les lignes d'une phase, dans l'ordre où on se les pose : ce qu'il faut
 * atteindre, ce qu'il ne faut pas perdre, puis comment on est payé.
 *
 * `fmt` met en forme les MONTANTS : en dollars par défaut, en % du capital
 * quand la carte d'offre bascule (le prix, lui, n'est pas une règle et reste
 * hors de cette liste).
 */
export function ruleRows(p, { fmt = money } = {}) {
  if (!p) return [];
  const rows = [];
  const push = (key, label, value, hint) => rows.push({ key, label, value, hint });

  if (p.target != null) push("target", t("propRules.target"), fmt(p.target));
  if (p.maxDD === 0) push("maxDD", t("propRules.maxDD"), t("propRules.none"));
  else if (p.maxDD != null) {
    const lock = p.ddLockAt != null ? ` · ${t("propRules.ddLock").replace("{n}", money(p.ddLockAt))}` : "";
    push("maxDD", t("propRules.maxDD"), fmt(p.maxDD), `${p.ddKind ? ddKindLabel(p.ddKind) : ""}${lock}` || undefined);
  }
  if (p.dailyLoss === null) push("dailyLoss", t("propRules.dailyLoss"), t("propRules.none"));
  else if (p.dailyLoss != null) {
    push("dailyLoss", t("propRules.dailyLoss"), fmt(p.dailyLoss),
      p.dailyLossKind === "hard" ? t("propRules.dllHard") : p.dailyLossKind === "soft" ? t("propRules.dllSoft") : undefined);
  }
  if (p.minDays != null) push("minDays", t("propRules.minDays"), String(p.minDays));
  if (p.consistencyPct === null) push("consistency", t("propRules.consistency"), t("propRules.none"));
  else if (p.consistencyPct != null) {
    push("consistency", t("propRules.consistency"), `${p.consistencyPct} %`, t("propRules.consistencyHint").replace("{n}", String(p.consistencyPct)));
  }
  if (p.maxContracts && (p.maxContracts.minis != null || p.maxContracts.micros != null)) {
    const parts = [];
    if (p.maxContracts.minis != null) parts.push(`${p.maxContracts.minis} ${t("propRules.minis")}`);
    if (p.maxContracts.micros != null) parts.push(`${p.maxContracts.micros} ${t("propRules.micros")}`);
    push("contracts", t("propRules.maxContracts"), parts.join(" · "));
  }
  if (p.payoutDays != null) {
    push("payoutDays", t("propRules.payoutDays"), String(p.payoutDays),
      p.qualifyingDayMin != null ? t("propRules.qualifyingMin").replace("{n}", fmt(p.qualifyingDayMin)) : undefined);
  } else if (p.qualifyingDayMin != null) {
    push("qualifying", t("propRules.qualifyingDay"), fmt(p.qualifyingDayMin));
  }
  if (p.payoutBuffer != null) push("buffer", t("propRules.buffer"), fmt(p.payoutBuffer));
  if (p.payoutMin != null) push("payoutMin", t("propRules.payoutMin"), fmt(p.payoutMin));
  if (p.payoutMax != null) push("payoutMax", t("propRules.payoutMax"), fmt(p.payoutMax));
  if (p.profitSplit) push("split", t("propRules.split"), p.profitSplit);
  if (p.payoutFrequency) push("frequency", t("propRules.frequency"), p.payoutFrequency);
  return rows;
}

/** La liste des règles d'une phase, en lignes séparées par un filet. */
export function RulesList({ rules, dense = false }) {
  useLang();
  const rows = ruleRows(rules);
  const notes = rules?.notes || [];
  if (rows.length === 0 && notes.length === 0) {
    return <div style={{ ...TYPE.label, color: T.textMut }}>{t("propRules.empty")}</div>;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <RulesListRows rows={rows} dense={dense} />
      {notes.length > 0 && (
        <ul style={{ margin: rows.length ? "8px 0 0" : 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
          {notes.map((n, i) => (
            <li key={i} style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Les objectifs effectifs (lib/accountContracts) ramenés à la forme d'une
 * phase, pour un compte SANS programme : la fiche montre alors ce que le suivi
 * applique vraiment, plutôt qu'une page vide.
 */
function objectivesAsPhase(obj, funded) {
  if (!obj) return null;
  return {
    target: !funded && obj.target > 0 ? obj.target : undefined,
    maxDD: obj.maxDD > 0 ? obj.maxDD : undefined,
    ddKind: !obj.trailing ? "static" : obj.intraday ? "intraday" : "eod",
    dailyLoss: obj.dailyLoss > 0 ? obj.dailyLoss : null,
    dailyLossKind: obj.dailyLoss > 0 ? "hard" : undefined,
    minDays: !funded && obj.minDays > 0 ? obj.minDays : undefined,
    consistencyPct: obj.consistencyPct > 0 ? obj.consistencyPct : null,
    payoutDays: funded && (obj.payoutDays || obj.payoutWinDays) ? (obj.payoutDays || obj.payoutWinDays) : undefined,
    qualifyingDayMin: funded && obj.payoutWinDays && obj.winDayMin ? obj.winDayMin : undefined,
    payoutMin: funded && obj.payoutMin > 0 ? obj.payoutMin : undefined,
    payoutBuffer: funded && obj.payoutBuffer > 0 ? obj.payoutBuffer : undefined,
  };
}

const fmtDay = (iso) => {
  const [y, m, d] = String(iso || "").split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

const fill = (key, vars = {}) =>
  Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(key));

/** Lignes séparées d'un filet. */
function Lines({ children }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {items.map((child, i) => (
        <div key={i} style={{ borderTop: i === 0 ? "none" : `1px solid ${HAIRLINE}` }}>{child}</div>
      ))}
    </div>
  );
}

/** Un chiffre du compte : son nom, ce qu'il mesure en une phrase, sa valeur. */
function InfoLine({ label, sub, value, color }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "12px 0" }}>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ ...TYPE.body, color: T.text }}>{label}</span>
        {sub && <span style={{ ...TYPE.label, color: T.textMut }}>{sub}</span>}
      </div>
      <span style={{ ...TYPE.body, ...TABULAR, fontWeight: 600, color: color || T.text, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

/** Chiffre d'une grille : libellé discret, valeur, précision dessous. */
function Kpi({ label, value, sub }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ ...TYPE.label, color: T.textSub }}>{label}</span>
      <span style={{ ...TYPE.headline, ...TABULAR, fontWeight: 600, color: T.text }}>{value}</span>
      {sub && <span style={{ ...TYPE.label, color: T.textMut }}>{sub}</span>}
    </div>
  );
}

/**
 * Curseur du simulateur de régularité.
 *
 * Le curseur natif du navigateur (pouce et piste du système) détonnait dans la
 * fiche : on dessine une piste fine, remplie à l'encre jusqu'au jour simulé,
 * et une petite pastille pour poignée. Le vrai `<input type="range">` reste
 * posé dessus, transparent : clavier, lecteur d'écran et doigt passent par lui.
 *
 * La piste ne change PAS de couleur avec le verdict : sans profit, tout jour
 * simulé pèse 100 % et la barre était rouge à l'ouverture, ce qui se lisait
 * comme une erreur. Le verdict est dans la phrase dessous, et seulement là.
 *
 * `mark` pose un trait au plus gros jour encore permis. Il porte TOUJOURS son
 * montant écrit dessous : sans légende, on ne savait pas ce qu'il marquait.
 */
function DaySlider({ value, max, mark = null, markLabel = null, onChange, label }) {
  const at = (v) => Math.max(0, Math.min(1, v / max));
  const pct = `${at(value) * 100}%`;
  const showMark = mark != null && mark < max && markLabel;
  /* La légende se cale sur le bord quand le trait en est proche, sinon elle
     déborderait de la fiche. */
  const m = showMark ? at(mark) : 0;
  const labelAlign = m < 0.12 ? { left: 0 } : m > 0.88 ? { right: 0 } : { left: `${m * 100}%`, transform: "translateX(-50%)" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ position: "relative", height: 16, display: "flex", alignItems: "center" }}>
        <div style={{ position: "absolute", left: 0, right: 0, height: 4, borderRadius: 999, background: HAIRLINE }} />
        <div style={{ position: "absolute", left: 0, width: pct, height: 4, borderRadius: 999, background: T.text }} />
        {showMark && (
          <div aria-hidden style={{ position: "absolute", left: `${m * 100}%`, top: 2, bottom: 2, width: 2, marginLeft: -1, borderRadius: 1, background: T.textMut }} />
        )}
        <div aria-hidden style={{
          position: "absolute", left: pct, width: 12, height: 12, marginLeft: -6, borderRadius: "50%",
          background: T.white, boxShadow: `0 0 0 1px ${T.border}, 0 1px 2px rgba(0, 0, 0, 0.12)`,
          pointerEvents: "none",
        }} />
        <input
          type="range"
          min={0}
          max={max}
          step={50}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0, opacity: 0, cursor: "pointer" }}
        />
      </div>
      {showMark && (
        <div style={{ position: "relative", height: 14 }}>
          <span style={{ position: "absolute", ...labelAlign, ...TYPE.caption, ...TABULAR, color: T.textMut, whiteSpace: "nowrap" }}>
            {markLabel}
          </span>
        </div>
      )}
    </div>
  );
}

/* La part du profit qu'un retrait peut emporter n'a pas de champ : elle vit
   dans une note (« limité à 50 % du profit »). */
const withdrawShare = (notes = []) => {
  for (const n of notes) {
    const m = String(n).match(/limit[ée]e? à (\d+)\s*%\s*du profit/i);
    if (m) return Number(m[1]);
  }
  return null;
};

/* Le partage s'écrit parfois en phrase (« 90/10 dès le départ, sans
   palier ») : le résumé n'en garde que le ratio, la phrase reste à la source. */
const shortSplit = (v) => {
  const m = String(v || "").match(/^\s*(\d+\s*\/\s*\d+|\d+\s*%)/);
  return m ? m[1].replace(/\s+/g, "") : v || null;
};

/* Le reset n'a pas de champ dans le catalogue : il vit dans une note
   (« Réinitialisation de l'évaluation : 109 $ »). On le repêche là plutôt que
   d'afficher la note entière. */
const resetPrice = (notes = []) => {
  for (const n of notes) {
    const m = String(n).match(/(?:r[ée]initialisation|reset)[^:]*:\s*([\d\s.,]+)\s*(\$|€)/i);
    if (m) return Number(m[1].replace(/[\s,]/g, ""));
  }
  return null;
};

const priceText = (n, eur) => {
  const v = Number(n);
  const txt = v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return eur ? `${txt} €` : `$${txt}`;
};

/**
 * Le résumé d'un programme pour une taille : une ligne par chiffre, dans
 * l'ordre de la carte d'offre, et quelques mentions courtes en pied. Le même
 * résumé quelle que soit la phase du compte — objectif et prix compris : c'est
 * la fiche du programme, pas l'état du compte (les autres onglets s'en chargent).
 *
 * La consistance s'écrit sur les DEUX phases (« aucune éval / 40 % financé ») :
 * c'est souvent là que deux programmes de la même firme diffèrent, et la
 * phase en cours ne dit rien de ce qui attend après le passage.
 *
 * Sans programme, on retombe sur la grille que le suivi applique (`fallback`),
 * sans prix ni mentions — on ne les connaît pas.
 */
function rulesSummary({ program, size, phase, fallback }) {
  const funded = phase === "funded";
  const ev = program && size ? programPhase(program, size, "eval") : null;
  const fu = program && size ? programPhase(program, size, "funded") : null;
  const cur = (funded ? fu : ev) || fallback || {};
  const none = t("propRules.none");
  const rows = [];
  const push = (key, label, value) => { if (value != null && value !== "") rows.push({ key, label, value }); };

  const evOrCur = ev || (funded ? {} : cur);
  push("target", t("propRules.target"), evOrCur.target != null ? money(evOrCur.target) : null);
  if (cur.maxDD != null) push("maxDD", t("propRules.maxDD"), `${money(cur.maxDD)}${cur.ddKind ? ` · ${ddKindLabel(cur.ddKind)}` : ""}`);
  push("dll", t("propInfo.dllLimit"), cur.dailyLoss === null ? none : cur.dailyLoss != null ? money(cur.dailyLoss) : null);
  const mc = cur.maxContracts;
  if (mc && (mc.minis != null || mc.micros != null)) {
    push("contracts", t("propRules.maxContracts"),
      [mc.minis != null && `${mc.minis} ${t("propRules.minis")}`, mc.micros != null && `${mc.micros} ${t("propRules.micros")}`].filter(Boolean).join(" / "));
  }
  const cons = (r) => (r?.consistencyPct === null ? none : r?.consistencyPct != null ? `${r.consistencyPct} %` : null);
  if (ev && fu && (cons(ev) || cons(fu))) {
    push("consistency", t("propInfo.consistency"), cons(ev) === cons(fu) ? cons(ev)
      : `${cons(ev) || "—"} ${t("propInfo.evalShort")} / ${cons(fu) || "—"} ${t("propInfo.fundedShort")}`);
  } else {
    push("consistency", t("propInfo.consistency"), cons(cur));
  }
  push("minDays", t("propRules.minDays"), evOrCur.minDays != null ? String(evOrCur.minDays) : null);
  push("split", t("propRules.split"), shortSplit((fu || cur).profitSplit));
  if (size?.price != null) {
    push("price", t("propInfo.price"), `${priceText(size.price, program?.currency === "EUR")}${size.monthly ? ` ${t("propInfo.perMonth")}` : ""}`);
  }

  const extras = [];
  if (cur.dailyLossKind === "soft" && cur.dailyLoss != null) extras.push(`Daily Loss Guard ${money(cur.dailyLoss)}`);
  const reset = resetPrice([...(ev?.notes || []), ...(fu?.notes || [])]);
  if (reset != null) extras.push(`Reset ${priceText(reset, program?.currency === "EUR")}`);
  if (fu?.payoutDays != null) {
    extras.push(fill(fu.qualifyingDayMin != null ? "propInfo.qualifiedWin" : "propInfo.qualifiedDays",
      { n: fu.payoutDays, min: money(fu.qualifyingDayMin) }));
  }
  return { rows, extras };
}

/**
 * Fiche d'information d'un compte de prop firm.
 *
 * Construite avec les briques du site et rien d'autre : la fiche de `Modal`
 * (colonne grise qui nomme le compte, contenu à droite), le rail de pastilles
 * des périodes pour les onglets, et la grammaire de la carte de contrat — un
 * libellé, ce qui reste à droite, une barre, deux détails. Une première
 * version avait sa propre mise en page (pilules noires, panneaux gris) : elle
 * détonnait à côté de la page qui l'ouvre.
 *
 * Trois onglets, dans l'ordre des questions qu'on se pose :
 *  - Vue d'ensemble : où en est le compte face à chaque limite ;
 *  - Payouts : ce qu'on peut retirer (ou ce qui attend une éval) ;
 *  - Règles : les seuils de la grille, en dernier — on les consulte, on ne les surveille pas.
 *
 * @param {object}   props.account
 * @param {object=}  props.firm
 * @param {object}   props.contract     Contrat du compte (lib/accountContracts).
 * @param {object=}  props.objectives   Objectifs effectifs (ce que le suivi applique).
 * @param {object=}  props.progress     `evalProgress` du compte.
 * @param {object=}  props.payout       `payoutState` du compte (financé).
 * @param {string}   props.phase        « eval » ou « funded » — la phase en cours.
 * @param {Function=} props.onEdit     Ouvre la modale de modification du compte.
 *
 * La fiche est la SEULE porte d'entrée d'un compte de prop firm : la barre de
 * la page portait « Règles » et un crayon côte à côte, deux boutons pour le
 * même objet. La modification se fait donc d'ici, et le choix du programme
 * avec elle — la modale de compte le propose déjà, un second sélecteur dans
 * la fiche n'était qu'un doublon qui pouvait diverger.
 */
export function AccountRulesSheet({
  account, firm, contract, objectives, progress, payout, phase,
  onEdit, onClose,
}) {
  useLang();
  const funded = phase === "funded";
  const brand = firmBrandId(firm);
  const ref = findProgram(contract?.program);
  const size = ref ? programSize(ref.program, account?.eval_account_size) : null;
  const phaseRules = ref && size ? programPhase(ref.program, size, phase) : null;
  const fundedRules = ref && size ? programPhase(ref.program, size, "funded") : null;
  const gridRules = ref ? phaseRules : objectivesAsPhase(objectives, funded);

  const [tab, setTab] = React.useState("overview");

  const o = objectives || {};
  const p = progress || {};
  const pnl = p.pnl || 0;

  /* La phrase d'état de la colonne : une seule, la plus urgente. */
  const status = p.breached
    ? `${fill("propInfo.statusFailed", { d: fmtDay(p.failedAt) })} — ${p.failReason === "daily" ? t("propInfo.failDaily") : t("propInfo.failDrawdown")}`
    : !funded && p.passed ? t("propInfo.statusPassed")
    : funded && payout?.eligible ? t("propInfo.payoutReady")
    : funded && payout?.blocker ? payout.blocker
    : t("propInfo.statusActive");
  const statusColor = p.breached ? T.red : (!funded && p.passed) || (funded && payout?.eligible) ? T.pnlPos : T.textSub;

  const preview = (
    <>
      <LogoTile src={firmLogo(firm)} size={48} name={firm?.name || account?.name || ""} />
      <div style={{ ...TYPE.label, color: T.textSub }}>
        {[funded ? t("wizard.funded") : t("wizard.evaluation"), account?.eval_account_size?.toUpperCase()].filter(Boolean).join(" · ")}
      </div>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.label, color: T.text }}>
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor, flexShrink: 0 }} />
        {status}
      </div>
      <PreviewRule />
      <PreviewLine label={t("accountModal.firm")}>
        {firm?.name || (brand ? platformName(brand) : t("accountModal.noFirm"))}
      </PreviewLine>
      <PreviewLine label={t("propRules.program")}>
        {ref ? ref.program.name : <span style={{ color: T.textMut, fontWeight: 400 }}>{t("propRules.noProgram")}</span>}
      </PreviewLine>
    </>
  );

  const notYet = t("propInfo.notYet");
  const limit = o.consistencyPct > 0 ? o.consistencyPct : 0;
  const inProfit = (p.tradingPnl || 0) > 0;
  const consValue = limit
    ? fill("propInfo.ofN", { v: inProfit ? `${Math.round(p.bestDayPct || 0)}%` : "–", n: `${limit}%` })
    : null;
  const payDaysReq = payout?.winDaysRequired || payout?.daysRequired || 0;
  const payDaysDone = payout?.winDaysRequired ? payout.winDays : payout?.daysTraded || 0;

  /* ── Vue d'ensemble ──
     La valeur du compte en grand, puis quelques lignes : un nom, une phrase
     qui dit ce qu'il mesure, une valeur. Pas de barre — la version à barres et
     à détails sous chaque règle se lisait comme un tableau de bord, on n'y
     trouvait plus la réponse. */
  const capital = parseAccountSize(account?.eval_account_size);
  const overview = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {capital ? (
        <div style={{ ...TYPE.title2, ...TABULAR, color: T.text, padding: "4px 0 8px" }}>{money(capital + pnl)}</div>
      ) : null}
      <Lines>
        <InfoLine label={t("propInfo.pnlNet")} value={money(pnl)} color={pnl > 0 ? T.pnlPos : pnl < 0 ? T.pnlNeg : undefined} />
        {funded ? (
          <InfoLine label={t("propInfo.available")} value={payout?.available > 0 ? money(payout.available) : notYet} />
        ) : o.target > 0 && (
          <InfoLine
            label={t("propRules.target")}
            sub={t("propInfo.targetSub")}
            value={p.passed ? t("propInfo.met") : fill("propInfo.ofN", { v: money(pnl), n: money(o.target) })}
            color={p.passed ? T.pnlPos : undefined}
          />
        )}
        {o.maxDD > 0 && (
          <InfoLine
            label={t("propRules.maxDD")}
            sub={t("propInfo.ddSub")}
            value={p.breached && p.failReason !== "daily" ? t("propInfo.limitHit") : money(p.ddLeft ?? o.maxDD)}
            color={p.breached && p.failReason !== "daily" ? T.red : undefined}
          />
        )}
        {consValue && (
          <InfoLine label={t("propInfo.consistency")} sub={t("propInfo.consistencySub")} value={consValue}
            color={inProfit && p.consistencyMet === false ? T.amber : undefined} />
        )}
        {funded ? (
          <>
            {payDaysReq > 0 && (
              <InfoLine label={t("propInfo.payoutDays")} sub={t("propInfo.payoutDaysSub")}
                value={fill("propInfo.ofN", { v: payDaysDone, n: payDaysReq })} />
            )}
            <InfoLine label={t("propInfo.nextPayout")} sub={payout?.eligible ? undefined : payout?.blocker || undefined}
              value={payout?.eligible ? t("propInfo.now") : notYet} />
          </>
        ) : o.minDays > 0 && (
          <InfoLine label={t("propRules.minDays")} sub={t("propInfo.minDaysSub")}
            value={fill("propInfo.ofN", { v: p.daysTraded || 0, n: o.minDays })} />
        )}
      </Lines>
    </div>
  );

  /* ── Régularité ──
     La règle qu'on comprend le moins, donc la seule qui ait un simulateur :
     « si je fais tant demain, où j'en suis ? ». C'est la question qu'on se
     pose avant la séance, et la réponse dépend du meilleur jour ET du profit
     total — impossible à faire de tête. */
  const best = Math.max(0, p.bestDay || 0);
  const lastPayoutDay = funded ? (contract?.payouts || []).map((x) => x.date).filter(Boolean).sort().pop() || null : null;
  const total = p.tradingPnl || 0;
  /* Le jour de demain, x, garde la règle si max(meilleur, x) / (total + x) < L.
     Deux cas : x au-dessus du meilleur jour exige x < L·total / (1 − L) = M ;
     x en dessous exige total + x > meilleur / L. Les deux ne tiennent que si
     le meilleur jour actuel est lui-même sous M — sinon AUCUN jour seul ne
     répare la règle, il en faut plusieurs. L'ancien calcul ne regardait que
     le premier cas : avec un seul jour à 1 000 et 40 %, il annonçait « max
     666 », qui laissait le compte à 60 %. Strictement sous la limite : pile
     la limite compte comme au-dessus. */
  const L = limit / 100;
  const ceilingNext = limit && total > 0 ? L * total / (1 - L) : 0;
  const oneDayFix = ceilingNext > best;
  const maxNext = oneDayFix ? Math.ceil(ceilingNext * 100) / 100 - 0.01 : 0;
  /* Règle déjà hors d'atteinte en un jour : « pas en 1 jour » laissait sans
     consigne. Le plafond utile devient alors le meilleur jour lui-même — en
     deçà, la part baisse et le profit exigé ne bouge pas ; au-delà, ce jour
     devient le nouveau meilleur et la cible remonte avec lui (÷ L). On aurait
     pu viser le gain qui garde seulement le POURCENTAGE stable, mais il est
     bien plus haut (infini à 100 %) et ferait monter la cible : un mauvais
     conseil sous couvert d'exactitude. */
  const holdNext = !oneDayFix && total > 0 && best > 0 ? best : 0;
  const capNext = maxNext > 0 ? maxNext : holdNext;
  /* Course large : le curseur sert aussi à voir ce qu'un GROS jour coûterait
     (au-delà du trait), pas seulement à trouver le plafond. */
  const sliderMax = Math.max(2000, Math.ceil(Math.max(maxNext, best) * 3 / 500) * 500);
  /* Position de départ : franchement sous le plafond, jamais pile dessus
     (le curseur avance de 50 en 50, et un arrondi tombait sur la limite). */
  const [tomorrow, setTomorrow] = React.useState(() => Math.min(sliderMax, Math.max(50, Math.floor(capNext * 0.8 / 50) * 50 || 500)));
  const simBest = Math.max(best, tomorrow);
  const simTotal = total + tomorrow;
  const simPct = simTotal > 0 ? (simBest / simTotal) * 100 : 0;
  const simOk = simPct < limit;
  /* Solde à atteindre, qui SUIT le curseur : un jour simulé au-delà du
     permis devient le nouveau meilleur jour, et le profit exigé grimpe avec
     lui (meilleur jour ÷ limite). C'est la question qu'on se pose avant de
     laisser courir un gros trade : « si je fais ça, jusqu'où devrai-je monter
     ensuite ? ». En deçà du trait, rien ne change : on garde l'état actuel.
     Base = valeur du compte hors profit compté (capital, retraits déduits) ;
     sans taille connue, on parle en profit. */
  const simulating = !simOk && tomorrow > best;
  const neededProfit = simulating
    ? tomorrow / (limit / 100)
    : inProfit && !p.consistencyMet ? total + (p.consistencyRemaining || 0) : null;
  const targetValue = neededProfit == null ? null : (capital ? capital + pnl - total : 0) + neededProfit;
  const consistency = !limit ? (
    <div style={{ ...TYPE.label, color: T.textSub, paddingTop: 4 }}>{t("propInfo.consistencyNone")}</div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ ...TYPE.label, color: T.textSub }}>{t("propInfo.consistencyTabSub")}</div>

      {/* Les chiffres côte à côte : ils se lisent ensemble (le meilleur jour
          n'a de sens que rapporté au profit compté). */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 16, padding: "4px 0 12px", borderBottom: `1px solid ${HAIRLINE}` }}>
        <Kpi label={t("propInfo.bestDay")} value={best > 0 ? money(best) : "–"} />
        <Kpi label={t("propInfo.countedProfit")} value={money(total)} />
        <Kpi
          label={t("propInfo.biggestNext")}
          value={capNext > 0 ? money(Math.floor(capNext)) : total > 0 ? t("propInfo.notInOneDay") : "–"}
          sub={holdNext > 0 ? t("propInfo.holdSub") : undefined}
        />
        <Kpi label={t("propInfo.toFixProfit")} value={!inProfit || p.consistencyMet ? t("propInfo.nothingToDo") : money(p.consistencyRemaining)} />
      </div>

      <Lines>
        {/* La part du meilleur jour, PAS la règle : l'ancien libellé « Règle de
            consistance » à côté de « 100 % » se lisait comme une limite à 100 %. */}
        <InfoLine
          label={t("propInfo.bestDayShareLine")}
          sub={`${fill("propInfo.limitN", { n: limit })} · ${lastPayoutDay ? fill("propInfo.sincePayout", { d: fmtDay(lastPayoutDay) }) : t("propInfo.measuredInProfit")}`}
          value={inProfit ? `${Math.round(p.bestDayPct || 0)}%` : "–"}
          color={!inProfit ? T.textSub : p.consistencyMet ? T.pnlPos : T.amber}
        />
        {/* Le montant qu'on surveille vraiment sur la plateforme : la VALEUR du
            compte à dépasser, pas un profit à additionner de tête. Sans taille
            connue, on retombe sur le profit total à atteindre. */}
        <InfoLine
          label={capital ? t("propInfo.balanceTarget") : t("propInfo.profitTarget")}
          sub={simulating
            ? fill("propInfo.balanceTargetSim", { x: money(tomorrow), n: limit })
            : fill("propInfo.balanceTargetSub", { n: limit })}
          value={targetValue == null ? (inProfit ? t("propInfo.met") : "–") : money(targetValue)}
          color={targetValue == null && inProfit ? T.pnlPos : undefined}
        />
        {/* Simulateur : le curseur rejoue la règle avec un jour de plus. */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 0" }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
            <span style={{ ...TYPE.body, color: T.text }}>{t("propInfo.ifTomorrow")}</span>
            <span style={{ ...TYPE.body, ...TABULAR, fontWeight: 600, color: T.pnlPos }}>+{money(tomorrow)}</span>
          </div>
          <DaySlider
            value={tomorrow}
            max={sliderMax}
            mark={capNext > 0 ? capNext : null}
            markLabel={capNext > 0 ? fill("propInfo.markMax", { n: money(Math.floor(capNext)) }) : null}
            onChange={setTomorrow}
            label={t("propInfo.ifTomorrow")}
          />
          <span style={{ ...TYPE.label, color: simOk ? T.textSub : T.red, lineHeight: 1.5 }}>
            {fill(simOk ? "propInfo.simOk" : "propInfo.simOver", { pct: simPct.toFixed(1), n: limit })}
            {maxNext > 0 ? ` ${fill("propInfo.simKeep", { n: money(Math.floor(maxNext)) })}` : ""}
            {holdNext > 0 ? ` ${fill("propInfo.simHold", { n: money(Math.floor(holdNext)) })}` : ""}
          </span>
        </div>
      </Lines>

      <div style={{ ...TYPE.label, color: T.textMut, lineHeight: 1.5 }}>{fill("propInfo.consAbove", { n: limit })}</div>
    </div>
  );

  /* ── Payouts ──
     Le prochain retrait d'abord (ses conditions, remplies ou non), puis les
     quatre chiffres du programme et une phrase qui résume. Une éval n'a rien
     à retirer : elle voit les chiffres, annoncés « une fois financé ». */
  const pr = fundedRules || (funded ? gridRules : null) || {};
  const splitShort = shortSplit(pr.profitSplit);
  const splitHead = splitShort ? String(splitShort).match(/^(\d+)/) : null;
  const splitMine = splitHead ? fill("propInfo.splitMine", { n: `${splitHead[1]}%` }) : splitShort;
  const share = withdrawShare(pr.notes || []);
  const payoutNote = [
    pr.payoutDays != null
      ? fill(pr.qualifyingDayMin != null ? "propInfo.needWinDays" : "propInfo.needDays", { n: pr.payoutDays, min: money(pr.qualifyingDayMin) })
      : null,
    share != null ? fill("propInfo.withdrawShare", { n: share }) : null,
  ].filter(Boolean).join(" ");
  const taken = contract?.payouts?.length || 0;
  const payouts = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ ...TYPE.label, color: T.textSub }}>{funded ? t("propInfo.payoutsSub") : t("propInfo.payoutAfter")}</div>
      <Lines>
        {funded && (
          <InfoLine
            label={fill("propInfo.payoutN", { n: taken + 1 })}
            sub={!payout?.eligible && payout?.blocker ? payout.blocker : undefined}
            value={payout?.eligible ? money(payout.available) : notYet}
            color={payout?.eligible ? T.pnlPos : T.textSub}
          />
        )}
        {funded && payDaysReq > 0 && (
          <InfoLine
            label={pr.qualifyingDayMin != null ? fill("propInfo.daysOf", { min: money(pr.qualifyingDayMin) }) : t("propInfo.payoutDays")}
            value={fill("propInfo.ofN", { v: payDaysDone, n: payDaysReq })}
            color={payDaysDone >= payDaysReq ? T.pnlPos : undefined}
          />
        )}
        {funded && limit > 0 && (
          <InfoLine
            label={fill("propInfo.consUnder", { n: limit })}
            value={inProfit ? `${Math.round(p.bestDayPct || 0)}%` : "–"}
            color={inProfit && p.consistencyMet ? T.pnlPos : undefined}
          />
        )}
        <InfoLine label={t("propInfo.maxPayout")} value={pr.payoutMax != null ? money(pr.payoutMax) : funded ? money(payout?.withdrawable || 0) : "—"} />
        <InfoLine label={t("propRules.split")} value={splitMine || "—"} />
        {funded && <InfoLine label={t("propInfo.payoutsTaken")} value={`${taken} · ${money(payout?.withdrawn || 0)}`} />}
        <InfoLine label={t("propInfo.smallestPayout")} value={pr.payoutMin != null ? money(pr.payoutMin) : "—"} />
      </Lines>
      {payoutNote && <div style={{ ...TYPE.label, color: T.textMut, lineHeight: 1.5 }}>{payoutNote}</div>}
    </div>
  );

  /* ── Règles : le résumé du programme, en une dizaine de lignes ──
     Le format de la carte d'offre : les chiffres qu'on compare, puis deux ou
     trois mentions courtes. Ni notes ni règles communes de la firme — une
     vingtaine de paragraphes qui noyaient les seuils ; la source reste à un
     clic pour le texte entier. */
  const summary = rulesSummary({ program: ref?.program, size, phase, fallback: gridRules });
  const rulesTab = (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4 }}>
      <div style={{ ...TYPE.headline, color: T.text }}>
        {ref ? fill("propInfo.rulesOf", { name: ref.program.name }) : t("propInfo.navRules")}
      </div>
      {ref && !size && <div style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>{t("propRules.sizeMissing")}</div>}
      <RulesListRows rows={summary.rows} />
      {summary.extras.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {summary.extras.map((x) => <span key={x} style={{ ...TYPE.label, color: T.textSub }}>{x}</span>)}
        </div>
      )}
      {ref?.firm.sourceUrl && (
        <a href={ref.firm.sourceUrl} target="_blank" rel="noreferrer noopener"
          style={{ ...TYPE.label, color: T.textMut, display: "inline-flex", alignItems: "center", gap: 4, alignSelf: "flex-start" }}>
          {t("propInfo.fullRules").replace("{firm}", platformName(brand) || firm?.name || "")} <ExternalLink size={12} strokeWidth={1.75} />
        </a>
      )}
    </div>
  );

  const tabs = [
    { id: "overview", label: t("propInfo.navOverview") },
    { id: "consistency", label: t("propInfo.consistency") },
    { id: "payouts", label: t("propInfo.navPayouts") },
    { id: "rules", label: t("propInfo.navRules") },
  ];

  return (
    <Modal
      title={account?.name || t("accountsPage.account")}
      preview={preview}
      onClose={onClose}
      width={760}
      footer={
        <>
          {onEdit && (
            <span style={{ marginRight: "auto" }}>
              {/* Icône seule : à côté de « Fermer », deux libellés en pied se
                  disputaient l'œil. Le nom reste en infobulle et pour les
                  lecteurs d'écran. */}
              <IconButton
                onClick={onEdit}
                aria-label={t("accountModal.editTitle")}
                title={t("accountModal.editTitle")}
                style={{ width: 34, height: 34 }}
              >
                <Pencil size={15} strokeWidth={1.75} />
              </IconButton>
            </span>
          )}
          <PrimaryBtn onClick={onClose}>{t("common.close")}</PrimaryBtn>
        </>
      }
    >
      {/* Les onglets des modales de compte (soulignés sur un filet) : le
          rail de pastilles est celui des PÉRIODES, il se lisait ici comme
          un filtre de dates. */}
      <PillGroup ariaLabel={account?.name || t("accountsPage.account")} value={tab} onChange={setTab} options={tabs} />
      {tab === "overview" && overview}
      {tab === "consistency" && consistency}
      {tab === "payouts" && payouts}
      {tab === "rules" && rulesTab}
    </Modal>
  );
}

/**
 * Les lignes de `ruleRows`, séparées par un filet. À part de `RulesList` parce
 * que la fiche n'en montre qu'un SOUS-ensemble (les règles de payout), sans les
 * notes de la phase — qui, elles, sont déjà sous les règles.
 */
function RulesListRows({ rows, dense = false }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {rows.map((r, i) => (
        <div key={r.key} style={{
          display: "flex", alignItems: "baseline", gap: 12,
          padding: dense ? "6px 0" : "10px 0",
          borderTop: i === 0 ? "none" : `1px solid ${HAIRLINE}`,
        }}>
          <span style={{ ...TYPE.label, color: T.textSub, flex: "1 1 auto", minWidth: 0 }}>{r.label}</span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, minWidth: 0, textAlign: "right" }}>
            <span style={{ ...TYPE.label, ...TABULAR, fontWeight: 600, color: T.text }}>{r.value}</span>
            {r.hint && <span style={{ ...TYPE.caption, color: T.textMut }}>{r.hint}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
