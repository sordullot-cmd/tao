"use client";

/**
 * Règles d'un compte de prop firm — la liste, et la fiche qui la porte.
 *
 * `RulesList` sert aux deux endroits où l'on lit une grille : l'aperçu de
 * l'assistant de création (avant d'acheter, on veut savoir ce qu'on achète) et
 * la fiche « Règles » d'un compte existant. Une seule mise en forme, pour que
 * le chiffre vu à la création soit celui retrouvé ensuite.
 *
 * Une valeur que la grille ne publie pas n'est PAS affichée : un tiret parmi
 * quinze lignes se lit comme « aucune limite », exactement le contresens à
 * éviter. Seul `null` (la firme dit explicitement « aucune ») s'écrit.
 */

import React from "react";
import { ExternalLink } from "lucide-react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { t, useLang } from "@/lib/i18n";
import { getCurrencySymbol } from "@/lib/userPrefs";
import { LogoTile } from "@/components/ui/accountRows";
import { PreviewSheet, PillGroup, Field, PrimaryBtn, GhostBtn } from "@/components/modals/AccountModals";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { PreviewLine, PreviewRule } from "@/components/ui/form";
import {
  firmCatalog, findProgram, programKey, programPhase, programPhases, programSize,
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
  if (p.maxDD != null) {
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
    ddKind: obj.trailing ? "eod" : "static",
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

/**
 * Fiche « Règles » d'un compte.
 *
 * Trois blocs, parce que ce sont trois questions différentes :
 *  - les règles de CE compte (sa taille, sa phase) — onglets éval / financé,
 *    la phase en cours d'abord, l'autre pour savoir ce qui attend ensuite ;
 *  - les règles de la FIRME, valables pour tous ses comptes (news, overnight,
 *    algos…) ;
 *  - d'où vient la grille, et de quand.
 *
 * Un compte d'avant le catalogue n'a pas de programme : si sa firme est au
 * catalogue, la fiche propose de le choisir — c'est ce choix qui donne au
 * suivi la grille exacte au lieu du barème par taille.
 *
 * @param {object}   props.account
 * @param {object=}  props.firm
 * @param {object}   props.contract     Contrat du compte (lib/accountContracts).
 * @param {object=}  props.objectives   Objectifs effectifs, pour un compte sans programme.
 * @param {string}   props.phase        « eval » ou « funded » — la phase en cours.
 * @param {Function} props.onSetProgram Reçoit la clé choisie (ou null).
 */
export function AccountRulesSheet({ account, firm, contract, objectives, phase, onSetProgram, onClose }) {
  useLang();
  const brand = firmBrandId(firm);
  const catalog = firmCatalog(brand);
  const ref = findProgram(contract?.program);
  const size = ref ? programSize(ref.program, account?.eval_account_size) : null;
  const phases = ref ? programPhases(ref.program) : [];
  const [shown, setShown] = React.useState(phases.includes(phase) ? phase : (phases[0] || phase));
  const [picking, setPicking] = React.useState(!ref && !!catalog);
  const [pickId, setPickId] = React.useState(ref?.program.id || catalog?.programs[0]?.id || "");

  const phaseRules = ref ? programPhase(ref.program, size, shown) : null;
  const fallback = !ref ? objectivesAsPhase(objectives, phase === "funded") : null;
  const sizeMissing = ref && !size;

  const preview = (
    <>
      <LogoTile src={firmLogo(firm)} size={48} name={firm?.name || account?.name || ""} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{ ...TYPE.title3, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {account?.name || t("accountsPage.account")}
        </div>
        <div style={{ ...TYPE.label, color: T.textSub }}>
          {[phase === "funded" ? t("wizard.funded") : t("wizard.evaluation"), account?.eval_account_size?.toUpperCase()].filter(Boolean).join(" · ")}
        </div>
      </div>
      <PreviewRule />
      <PreviewLine label={t("accountModal.firm")}>
        {firm?.name || (brand ? platformName(brand) : t("accountModal.noFirm"))}
      </PreviewLine>
      <PreviewLine label={t("propRules.program")}>
        {ref ? ref.program.name : <span style={{ color: T.textMut, fontWeight: 400 }}>{t("propRules.noProgram")}</span>}
      </PreviewLine>
      {ref?.firm.verifiedAt && (
        <div style={{ ...TYPE.caption, color: T.textMut, lineHeight: 1.5, marginTop: "auto" }}>
          {t("propRules.verifiedAt").replace("{d}", fmtDay(ref.firm.verifiedAt))}
          {ref.firm.sourceUrl && (
            <>
              {" · "}
              <a href={ref.firm.sourceUrl} target="_blank" rel="noreferrer noopener"
                style={{ color: T.textSub, display: "inline-flex", alignItems: "center", gap: 3 }}>
                {t("propRules.source")} <ExternalLink size={11} strokeWidth={1.75} />
              </a>
            </>
          )}
        </div>
      )}
    </>
  );

  const savePick = () => {
    if (!brand || !pickId) return;
    onSetProgram?.(programKey(brand, pickId));
    setPicking(false);
  };

  return (
    <PreviewSheet
      title={t("propRules.title")}
      subtitle={t("propRules.subtitle")}
      onClose={onClose}
      preview={preview}
      footer={picking ? (
        <>
          {ref && <GhostBtn onClick={() => setPicking(false)}>{t("common.cancel")}</GhostBtn>}
          <PrimaryBtn onClick={savePick} disabled={!pickId}>{t("propRules.applyProgram")}</PrimaryBtn>
        </>
      ) : (
        <>
          {catalog && <GhostBtn onClick={() => setPicking(true)}>{t("propRules.changeProgram")}</GhostBtn>}
          <PrimaryBtn onClick={onClose}>{t("common.close")}</PrimaryBtn>
        </>
      )}
    >
      {picking && catalog ? (
        <Field label={t("propRules.program")} hint={t("propRules.pickHint")}>
          <SearchableSelect
            value={pickId}
            onChange={setPickId}
            options={catalog.programs.map((p) => ({ id: p.id, label: p.name }))}
            searchable={false}
            placeholder={t("propRules.noProgram")}
          />
        </Field>
      ) : (
        <>
          {ref && phases.length > 1 && (
            <PillGroup
              ariaLabel={t("propRules.phase")}
              value={shown}
              onChange={setShown}
              options={phases.map((ph) => ({
                id: ph,
                label: `${ph === "funded" ? t("wizard.funded") : t("wizard.evaluation")}${ph === phase ? ` · ${t("propRules.current")}` : ""}`,
              }))}
            />
          )}

          <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{t("propRules.accountRules")}</span>
            {sizeMissing && (
              <div style={{ ...TYPE.label, color: T.textSub, background: FIELD_BG, borderRadius: "var(--radius-field)", padding: "10px 12px" }}>
                {t("propRules.sizeMissing")}
              </div>
            )}
            {ref ? <RulesList rules={phaseRules} /> : (
              <>
                <div style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>
                  {catalog ? t("propRules.fallbackCatalog") : t("propRules.fallbackGeneric")}
                </div>
                <RulesList rules={fallback} />
              </>
            )}
            {objectives?.source === "custom" && (
              <div style={{ ...TYPE.caption, color: T.textMut, lineHeight: 1.5 }}>{t("propRules.customNote")}</div>
            )}
          </section>

          {(catalog?.general?.length || 0) > 0 && (
            <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>
                {t("propRules.firmRules").replace("{firm}", platformName(brand) || firm?.name || "")}
              </span>
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
                {catalog.general.map((g, i) => (
                  <li key={i} style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>{g}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </PreviewSheet>
  );
}
