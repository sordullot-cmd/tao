"use client";

/**
 * Ajout d'un compte — prop firm ou personnel, puis le catalogue de la firme.
 *
 * ── Une fenêtre, deux colonnes ───────────────────────────────────────────
 * Après le choix « prop firm », la fenêtre s'élargit : les firmes en colonne à
 * gauche, la firme ouverte à droite. Une première version ouvrait une nouvelle
 * modale au clic sur une firme : la liste disparaissait, et comparer deux
 * firmes obligeait à revenir en arrière. Ici on passe de l'une à l'autre en un
 * clic, et la colonne de droite n'est jamais vide — la firme déjà créée par
 * l'utilisateur (ou la première du catalogue) s'ouvre d'emblée.
 *
 * ── À droite ─────────────────────────────────────────────────────────────
 * Les programmes en onglets, puis les OPTIONS du programme quand la firme en
 * vend (drawdown EOD / intraday, avec ou sans perte journalière) et l'unité
 * ($ ou % du capital). Les options vivent au-dessus des cartes et non dans
 * chacune : elles se choisissent à l'achat pour toute la grille. Deux onglets
 * « EOD » et « Intraday » faisaient lire deux produits là où il n'y a qu'un
 * réglage — les jumeaux sont réunis en un onglet (lib/propCatalog, familles).
 *
 * La PHASE
 * (évaluation ou financé) se retourne carte par carte, d'un petit bouton au
 * pied de la carte ; une pastille en tête de carte la nomme, pour qu'une carte
 * retournée parmi d'autres ne se lise pas comme la même grille.
 *
 * Les cartes passent à la ligne au lieu de défiler : toutes les tailles d'un
 * programme se voient d'un coup. Chacune dit sa taille, son prix, ses règles en
 * lignes alignées d'une carte à l'autre, et porte son bouton d'ajout.
 *
 * La fenêtre reste ouverte après un ajout : on achète souvent plusieurs
 * comptes d'un coup, la quantité se règle en cliquant autant de fois.
 *
 * La firme Supabase est créée À LA VOLÉE au premier ajout si l'utilisateur
 * n'en a pas pour cette marque, réutilisée sinon : la marque (`brand`) est la
 * clé de rattachement, pas le nom, qui reste libre.
 */

import React from "react";
import ReactDOM from "react-dom";
import { ArrowLeft, ArrowLeftRight, Building2, Copy, User, X, Check, Plus } from "lucide-react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { t, useLang } from "@/lib/i18n";
import { getCurrencySymbol } from "@/lib/userPrefs";
import { backdropDismiss } from "@/lib/hooks/useBackdropDismiss";
import { useEscapeDismiss } from "@/lib/hooks/useEscapeDismiss";
import { LogoTile } from "@/components/ui/accountRows";
import { CARD } from "@/components/ui/da";
import { PillButton } from "@/components/ui/form";
import { firmErrorLabel, AccountModal } from "@/components/modals/AccountModals";
import { platformById, primaryPlatformForFirm } from "@/lib/brokers/platforms";
import { firmBrandId } from "@/lib/accountBrand";
import {
  FIRM_CATALOGS, firmCatalog, programKey, programPhase, programPhases, programTabs, tabAxes, pickVariant,
} from "@/lib/propCatalog";
import { createFirm, createFirmAccounts } from "@/lib/propFirms";
import { CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, normalizeStore, withContract } from "@/lib/accountContracts";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { getLocalDateString } from "@/lib/dateUtils";

const money = (n) => {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? "-" : ""}${getCurrencySymbol()}${Math.abs(v).toLocaleString("en-US")}`;
};

/** « 50k » → « 50K », le libellé héros d'une carte. */
const bigSize = (s) => String(s || "").toUpperCase();

/* ─────────────────────────── Coquille ─────────────────────────── */

/**
 * La fenêtre du parcours. Elle reste MONTÉE d'une étape à l'autre (même type,
 * même place dans l'arbre) : au passage à la liste des firmes, sa largeur
 * s'anime au lieu qu'une fenêtre en remplace une autre.
 */
function WizardShell({ title, subtitle, logo, onBack, onClose, children, label, aside, wide = false }) {
  useEscapeDismiss(onClose);
  if (typeof document === "undefined") return null;
  return ReactDOM.createPortal(
    <div
      {...backdropDismiss(onClose)}
      className="anim-backdrop"
      style={{
        position: "fixed", inset: 0, background: "rgba(13, 13, 13, 0.32)", zIndex: 10000,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        fontFamily: "var(--font-sans)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={label || title}
        className="anim-modal"
        style={{
          width: wide ? "min(1180px, 100%)" : "min(640px, 100%)",
          /* Hauteur FIXE une fois large : sans elle, la fenêtre sautait à
             chaque firme cliquée, selon le nombre de cartes de son programme. */
          height: wide ? "min(780px, calc(100vh - 32px))" : "auto",
          maxHeight: "calc(100vh - 32px)",
          transition: "width 260ms var(--ease-out, ease)",
          background: T.white, borderRadius: "var(--radius-modal)", boxShadow: "var(--elev-overlay)",
          overflow: "hidden", display: "flex", flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderBottom: `1px solid ${HAIRLINE}` }}>
          {onBack && (
            <IconBtn label={t("wizard.back")} onClick={onBack}><ArrowLeft size={16} strokeWidth={1.75} /></IconBtn>
          )}
          {logo}
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: 1 }}>
            <span style={{ ...TYPE.headline, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</span>
            {subtitle && <span style={{ ...TYPE.label, color: T.textMut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{subtitle}</span>}
          </div>
          <IconBtn label={t("common.close")} onClick={onClose}><X size={16} strokeWidth={1.75} /></IconBtn>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: "flex", flexWrap: "wrap" }}>
          {aside && (
            <aside className="scroll-thin" aria-label={t("wizard.firmTitle")} style={{
              flex: "1 1 240px", maxWidth: 280, minWidth: 0, maxHeight: "100%", overflowY: "auto",
              background: FIELD_BG, padding: 8, display: "flex", flexDirection: "column", gap: 2,
            }}>
              {aside}
            </aside>
          )}
          <div className="scroll-thin" style={{
            flex: "999 1 420px", minWidth: 0, maxHeight: "100%", overflowY: "auto",
            padding: 20, display: "flex", flexDirection: "column", gap: 16,
          }}>
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function IconBtn({ label, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: 32, height: 32, borderRadius: 999, border: "none",
        background: "transparent", color: T.textSub, cursor: "pointer", flexShrink: 0,
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = FIELD_BG; e.currentTarget.style.color = T.text; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textSub; }}
    >
      {children}
    </button>
  );
}

/** Bascule segmentée sur aplat gris, la position active en blanc relevé. */
function Segmented({ options, value, onChange, ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} style={{ display: "inline-flex", padding: 2, gap: 2, borderRadius: 999, background: FIELD_BG }}>
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            onClick={() => onChange(o.id)}
            style={{
              minWidth: 32, height: 24, padding: "0 10px", borderRadius: 999, border: "none",
              cursor: o.disabled ? "default" : "pointer", fontFamily: "inherit",
              background: active ? T.white : "transparent",
              boxShadow: active ? T.elevCard : "none",
              color: active ? T.text : o.disabled ? T.textMut : T.textSub,
              ...TYPE.label, fontWeight: active ? 600 : 500,
              transition: "background 140ms ease, color 140ms ease",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── Premier choix ─────────────────────────── */

function KindTile({ icon, title, sub, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10,
        padding: 20, borderRadius: 12, border: `1px solid ${T.border}`,
        background: T.white, cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        transition: "border-color 140ms ease",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = T.text; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = T.border; }}
    >
      <span style={{ display: "inline-flex", width: 36, height: 36, borderRadius: 999, alignItems: "center", justifyContent: "center", background: FIELD_BG, color: T.text }}>
        {icon}
      </span>
      <span style={{ ...TYPE.callout, color: T.text }}>{title}</span>
      <span style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>{sub}</span>
    </button>
  );
}

/* ─────────────────────────── Colonne des firmes ─────────────────────────── */

/**
 * Une ligne de la liste, sur l'aplat gris de la colonne : la firme ouverte à
 * droite passe sur le blanc relevé, comme une ligne sélectionnée.
 */
function FirmRow({ brand, active, owned, onClick }) {
  const p = platformById(brand);
  const c = firmCatalog(brand);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      style={{
        display: "flex", alignItems: "center", gap: 10, width: "100%",
        padding: "8px 10px", minHeight: 52, border: "none", borderRadius: 10,
        background: active ? T.white : "transparent",
        boxShadow: active ? T.elevCard : "none",
        cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        transition: "background 140ms ease",
      }}
      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = T.white; }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
    >
      <LogoTile src={p?.iconPath || null} size={30} name={p?.name || brand} />
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ ...TYPE.body, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {p?.name || brand}
        </span>
        <span style={{ ...TYPE.caption, color: T.textMut, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {owned ? t("wizard.owned") : t("wizard.nPrograms").replace("{n}", String(c ? programTabs(c).length : 0))}
        </span>
      </span>
    </button>
  );
}

/* ─────────────────────────── Onglets de programmes ─────────────────────────── */

/**
 * Onglets soulignés, ceux des filtres de la page Comptes : le nom, et sous
 * lui les quelques mots qui distinguent le programme (« Sans évaluation »).
 * Les pilules pleines pesaient plus lourd que les cartes qu'elles filtrent.
 */
function ProgramTabs({ programs, value, onChange }) {
  return (
    <div role="tablist" aria-label={t("propRules.program")} style={{
      display: "flex", flexWrap: "wrap", columnGap: 24, rowGap: 4, borderBottom: `1px solid ${HAIRLINE}`,
    }}>
      {programs.map((p) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(p.id)}
            title={p.tagline || p.name}
            style={{
              display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2,
              padding: "6px 0 10px", marginBottom: -1, maxWidth: 220, border: "none",
              borderBottom: `2px solid ${active ? T.text : "transparent"}`,
              background: "transparent", cursor: "pointer", fontFamily: "inherit", textAlign: "left",
              transition: "border-color 140ms ease",
            }}
          >
            <span style={{
              ...TYPE.callout, fontWeight: active ? 600 : 500, color: active ? T.text : T.textSub,
              maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{p.name}</span>
            {p.short && <span style={{ ...TYPE.caption, color: T.textMut, whiteSpace: "nowrap" }}>{p.short}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── Carte d'offre ─────────────────────────── */

/**
 * Les lignes d'une phase, toujours les mêmes et dans le même ordre : on
 * compare en lisant à l'horizontale, et une ligne absente décalait toutes les
 * suivantes. Une valeur non publiée s'écrit « — ». Aucune explication à côté
 * des chiffres : le détail vit dans la fiche « Règles » du compte.
 */
function offerRows(rules, phase, fmt) {
  const funded = phase === "funded";
  const none = t("propRules.none");
  const c = rules.maxContracts;
  const contracts = c?.minis != null
    ? `${c.minis} minis${c.micros != null ? ` / ${c.micros} micros` : ""}`
    : c?.micros != null ? `${c.micros} micros` : null;
  const amount = (v) => (v == null ? null : fmt(v));
  const consistency = rules.consistencyPct === null ? none : rules.consistencyPct != null ? `${rules.consistencyPct} %` : null;
  const dll = rules.dailyLoss === null ? none : amount(rules.dailyLoss);
  const rows = funded
    ? [
        ["maxDD", t("wizard.k.maxDD"), amount(rules.maxDD)],
        ["dll", t("wizard.k.dll"), dll],
        ["contracts", t("wizard.k.contracts"), contracts],
        ["consistency", t("wizard.k.consistency"), consistency],
        ["payoutDays", t("wizard.k.payoutDays"), rules.payoutDays != null ? String(rules.payoutDays) : null],
        ["payoutMin", t("wizard.k.payoutMin"), amount(rules.payoutMin)],
        ["split", t("wizard.k.split"), rules.profitSplit || null],
      ]
    : [
        ["target", t("wizard.k.target"), amount(rules.target)],
        ["maxDD", t("wizard.k.maxDD"), amount(rules.maxDD)],
        ["dll", t("wizard.k.dll"), dll],
        ["contracts", t("wizard.k.contracts"), contracts],
        ["minDays", t("wizard.k.minDays"), rules.minDays != null ? String(rules.minDays) : null],
        ["consistency", t("wizard.k.consistency"), consistency],
      ];
  return rows.map(([key, label, value]) => ({ key, label, value }));
}

/**
 * Le code promo, copiable d'un clic : il se colle chez la firme, pas dans
 * l'app, et le recopier à la main fait rater la remise sur une faute de frappe.
 */
function PromoCode({ code }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* presse-papiers refusé : le code reste lisible à l'écran */ }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={t("wizard.copyCode")}
      aria-label={`${t("wizard.copyCode")} ${code}`}
      style={{
        alignSelf: "flex-end", display: "inline-flex", alignItems: "center", gap: 6,
        padding: "3px 8px", borderRadius: 999, border: `1px dashed ${T.border}`,
        background: "transparent", cursor: "pointer", fontFamily: "inherit",
        ...TYPE.caption, color: T.textSub, whiteSpace: "nowrap",
      }}
    >
      {copied ? <Check size={11} strokeWidth={2} /> : <Copy size={11} strokeWidth={2} />}
      {copied ? t("wizard.copied") : <>{t("wizard.promoCode")} <b style={{ color: T.text, letterSpacing: "0.04em" }}>{code}</b></>}
    </button>
  );
}

function OfferCard({ program, size, phase, canSwitch, onSwitch, unit, onAdd, busy, count, logo }) {
  const rules = programPhase(program, size, phase) || {};
  const fmt = unit === "pct"
    ? (n) => `${+((Number(n) / size.capital) * 100).toFixed(2)} %`
    : money;
  const rows = offerRows(rules, phase, fmt);
  /* Le prix appartient à ce qu'on ACHÈTE : l'évaluation, ou le compte direct.
     Côté financé d'un programme à éval, on montre les frais d'activation. */
  const buying = phase === "eval" || program.direct;
  const per = size.monthly ? `/${t("wizard.month")}` : "";
  const usd = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  /* La promo ne touche que ce qu'on achète : jamais les frais d'activation. */
  const promoPct = size.promoPct ?? program.promoPct;
  const promoCode = size.promoCode ?? program.promoCode;
  const promo = buying && size.price != null && promoPct > 0 ? promoPct : 0;
  const price = buying
    ? (size.price != null ? `${usd(promo ? Math.round(size.price * (100 - promo)) / 100 : size.price)}${per}` : null)
    : (size.activationFee != null ? `${t("wizard.activation")} $${size.activationFee}` : null);

  return (
    <article style={{ ...CARD, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Deux étages alignés de bord à bord : le titre et la phase en haut, la
          taille et son prix en dessous. Le logo de la firme sur chaque carte :
          la grille se lit seule, sans remonter à l'en-tête de la fenêtre. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ ...TYPE.caption, color: T.textMut }}>{t("wizard.accountSize")}</span>
          {/* Pastille neutre : la couleur dirait « bon / mauvais » là où il
              n'y a qu'une phase à nommer. */}
          <span style={{
            ...TYPE.caption, fontWeight: 600, whiteSpace: "nowrap", padding: "3px 8px", borderRadius: 999,
            background: FIELD_BG, color: T.textSub,
          }}>
            {phase === "funded" ? t("wizard.funded") : t("wizard.evaluation")}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {logo}
            <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{bigSize(size.size)}</span>
          </span>
          {price && (
            <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6, whiteSpace: "nowrap" }}>
              {promo > 0 && (
                <>
                  <span style={{ ...TYPE.caption, fontWeight: 600, color: T.green }}>−{promo} %</span>
                  <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut, textDecoration: "line-through" }}>{usd(size.price)}</span>
                </>
              )}
              <span style={{ ...TYPE.label, ...TABULAR, color: promo ? T.text : T.textSub, fontWeight: promo ? 600 : undefined }}>{price}</span>
            </span>
          )}
        </div>
        {promo > 0 && promoCode && <PromoCode code={promoCode} />}
      </div>

      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {rows.map((r) => (
          <div key={r.key} style={{
            display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10,
            padding: "7px 0", borderTop: `1px solid ${HAIRLINE}`,
          }}>
            <span style={{ ...TYPE.label, color: T.textSub, flexShrink: 0 }}>{r.label}</span>
            <span title={r.value || undefined} style={{
              ...TYPE.label, ...TABULAR, fontWeight: 600, color: r.value ? T.text : T.textMut,
              minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "right",
            }}>
              {r.value || "—"}
            </span>
          </div>
        ))}
      </div>

      {/* Le bouton dit ce qui a déjà été ajouté depuis cette carte : la
          fenêtre reste ouverte, il faut voir que le clic a porté. */}
      {/* `stretch` : la bascule prend la hauteur du bouton d'ajout, quelle
          que soit la taille que `PillButton` lui donne. */}
      <div style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
        {/* La phase se retourne carte par carte, au pied de la carte : le
            choix est posé à côté des chiffres qu'il fait changer. */}
        {canSwitch && (
          <button
            type="button"
            onClick={onSwitch}
            aria-label={phase === "funded" ? t("wizard.showEval") : t("wizard.showFunded")}
            title={phase === "funded" ? t("wizard.showEval") : t("wizard.showFunded")}
            style={{
              display: "inline-flex", alignItems: "center", gap: 4, padding: "0 10px",
              borderRadius: 999, border: `1px solid ${T.border}`, background: "transparent",
              color: T.textSub, cursor: "pointer", fontFamily: "inherit", ...TYPE.caption, fontWeight: 500,
              whiteSpace: "nowrap", flexShrink: 0,
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = T.text; e.currentTarget.style.borderColor = T.text; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = T.textSub; e.currentTarget.style.borderColor = T.border; }}
          >
            <ArrowLeftRight size={12} strokeWidth={2} />
            {phase === "funded" ? t("wizard.evaluation") : t("wizard.funded")}
          </button>
        )}
        <PillButton variant={count ? "ghost" : "primary"} onClick={onAdd} disabled={busy} style={{ flex: 1, justifyContent: "center" }}>
          {count ? <Check size={13} strokeWidth={2} /> : <Plus size={13} strokeWidth={2} />}
          {count ? t("wizard.addedOnCard").replace("{n}", String(count)) : t("wizard.add")}
        </PillButton>
      </div>
    </article>
  );
}

/* ─────────────────────────── Parcours ─────────────────────────── */

/**
 * @param {object}    props
 * @param {Array}     props.firms        Firmes existantes de l'utilisateur.
 * @param {string}    props.userId
 * @param {string=}   props.initialBrand Ouvre directement sur une firme.
 * @param {Function}  props.onClose
 * @param {Function=} props.onFirmCreated     Reçoit la firme créée à la volée.
 * @param {Function=} props.onAccountsCreated Reçoit les comptes créés.
 */
export default function AddAccountWizard({ firms = [], userId, initialBrand = "", onClose, onFirmCreated, onAccountsCreated }) {
  useLang();
  const startBrand = firmCatalog(initialBrand) ? initialBrand : "";
  const [step, setStep] = React.useState(startBrand ? "firm" : "kind");
  const [brand, setBrand] = React.useState(startBrand);
  const [programId, setProgramId] = React.useState(() => firmCatalog(startBrand)?.programs[0]?.id || "");
  /* Phase retournée par carte, clé `firme:programme:taille` ; absente = la
     première phase du programme. */
  const [cardPhases, setCardPhases] = React.useState({});
  const [unit, setUnit] = React.useState("usd");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  /* Ajouts faits depuis cette fenêtre, par carte et par phase. */
  const [added, setAdded] = React.useState({});
  /* La firme créée au premier ajout doit servir aux suivants : les props
     `firms` ne la contiennent qu'après un aller-retour chez le parent. */
  const createdFirm = React.useRef(null);
  const [, setContractStore] = useCloudState(CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, {});

  const preset = platformById(brand);
  const catalog = firmCatalog(brand);
  const program = catalog?.programs.find((p) => p.id === programId) || catalog?.programs[0] || null;
  const tabs = catalog ? programTabs(catalog) : [];
  const tab = tabs.find((x) => x.members.includes(program)) || null;
  const axes = tab ? tabAxes(tab) : { track: [], dd: [], dailyLoss: [] };
  /* Changer d'onglet garde les options déjà choisies quand le nouvel onglet
     les propose : on compare deux programmes à réglage égal. */
  const pickTab = (id) => {
    const next = tabs.find((x) => x.id === id);
    if (next) setProgramId(pickVariant(next.members, program?.variant || {}).id);
  };
  const pickAxis = (axis, value) => {
    if (tab) setProgramId(pickVariant(tab.members, { ...program?.variant, [axis]: value }, axis).id);
  };
  const phases = program ? programPhases(program) : ["eval", "funded"];
  /* Un programme direct n'a pas d'évaluation : la phase affichée suit, sans
     écraser le choix de l'utilisateur pour les programmes suivants. */
  const phaseOf = (s) => {
    const p = cardPhases[`${brand}:${program?.id}:${s.size}`];
    return phases.includes(p) ? p : phases[0];
  };
  const totalAdded = Object.values(added).reduce((s, n) => s + n, 0);
  const owns = (b) => (firms || []).some((f) => firmBrandId(f) === b);

  const pickFirm = (id) => {
    setBrand(id);
    setProgramId(firmCatalog(id)?.programs[0]?.id || "");
    setError("");
  };

  /* « Prop firm » ouvre la colonne de droite sur une firme, jamais sur du
     vide : celle que l'utilisateur a déjà, sinon la première du catalogue. */
  const openProp = () => {
    if (!brand) pickFirm(FIRM_CATALOGS.find((c) => owns(c.brand))?.brand || FIRM_CATALOGS[0].brand);
    setStep("firm");
  };

  const add = async (size) => {
    if (!userId || !brand || !program) return;
    const ph = phaseOf(size);
    setBusy(true);
    setError("");
    try {
      let firm = createdFirm.current || (firms || []).find((f) => firmBrandId(f) === brand) || null;
      if (!firm) {
        firm = await createFirm(userId, {
          name: preset?.name || brand,
          brand,
          platform: primaryPlatformForFirm(brand)?.id || null,
        });
        createdFirm.current = firm;
        onFirmCreated?.(firm);
      }
      const created = await createFirmAccounts(userId, firm, {
        count: 1,
        accountType: ph,
        size: size.size,
        namePrefix: [preset?.name, program.name].filter(Boolean).join(" ") || firm.name,
      });
      /* Le programme vit dans le contrat de chaque compte (magasin générique,
         aucune migration). Un financé ajouté tel quel part du jour même : ses
         compteurs de retrait ne doivent rien à un passé qu'il n'a pas. */
      const key = programKey(brand, program.id);
      const day = getLocalDateString(new Date());
      setContractStore((prev) => {
        let next = normalizeStore(prev);
        for (const acc of created) {
          next = withContract(next, acc.id, { program: key, ...(ph === "funded" ? { fundedAt: day } : {}) });
        }
        return next;
      });
      const cardKey = `${brand}:${program.id}:${size.size}:${ph}`;
      setAdded((prev) => ({ ...prev, [cardKey]: (prev[cardKey] || 0) + 1 }));
      onAccountsCreated?.(created);
    } catch (e) {
      setError(firmErrorLabel(e));
    } finally {
      setBusy(false);
    }
  };

  if (step === "personal") {
    return (
      <AccountModal personal firms={[]} userId={userId} onClose={onClose} onSaved={(acc) => onAccountsCreated?.([acc])} />
    );
  }

  /* Les deux étapes rendent la MÊME coquille à la même place : React la garde
     montée, seule sa largeur change. */
  if (step === "kind") {
    return (
      <WizardShell title={t("wizard.title")} subtitle={t("wizard.kindSub")} onClose={onClose}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <KindTile icon={<Building2 size={18} strokeWidth={1.75} />} title={t("wizard.kindProp")} sub={t("wizard.kindPropSub")} onClick={openProp} />
          <KindTile icon={<User size={18} strokeWidth={1.75} />} title={t("wizard.kindLive")} sub={t("wizard.kindLiveSub")} onClick={() => setStep("personal")} />
        </div>
      </WizardShell>
    );
  }

  return (
    <WizardShell
      wide
      title={preset?.name || brand}
      label={preset?.name || t("wizard.title")}
      logo={<LogoTile src={preset?.iconPath || null} size={32} name={preset?.name || brand} />}
      subtitle={totalAdded > 0
        ? (totalAdded === 1 ? t("wizard.addedOne") : t("wizard.addedN").replace("{n}", String(totalAdded)))
        : t("wizard.offersSub")}
      onBack={() => setStep("kind")}
      onClose={onClose}
      aside={FIRM_CATALOGS.map((c) => (
        <FirmRow key={c.brand} brand={c.brand} active={c.brand === brand} owned={owns(c.brand)} onClick={() => pickFirm(c.brand)} />
      ))}
    >
      {catalog && <ProgramTabs programs={tabs} value={tab?.id} onChange={pickTab} />}

      {/* Trois colonnes : les variantes au centre, l'unité à droite, et une
          colonne vide à gauche du même poids — sans elle, le centre serait
          décalé de la largeur de la bascule d'unité. */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 12 }}>
        <span />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", columnGap: 32, rowGap: 8, flexWrap: "wrap" }}>
        {/* Le nom de l'axe devant la bascule : les options s'écrivent alors en
            un mot (« Intraday », « Sans ») au lieu de répéter l'axe dans
            chacune. */}
        {/* La formule d'abord : c'est le produit, les deux autres n'en sont
            que des réglages. */}
        {axes.track.length > 0 && (
          <Segmented
            ariaLabel={t("wizard.trackChoice")}
            value={program?.variant?.track}
            onChange={(v) => pickAxis("track", v)}
            options={axes.track.map((x) => ({ id: x, label: x }))}
          />
        )}
        {axes.dd.length > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ ...TYPE.label, color: T.textSub }}>{t("wizard.ddLabel")}</span>
            <Segmented
              ariaLabel={t("wizard.ddChoice")}
              value={program?.variant?.dd}
              onChange={(v) => pickAxis("dd", v)}
              options={axes.dd.map((d) => ({ id: d, label: t(`wizard.dd.${d}`) }))}
            />
          </span>
        )}
        {axes.dailyLoss.length > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span style={{ ...TYPE.label, color: T.textSub }}>{t("wizard.dllLabel")}</span>
            <Segmented
              ariaLabel={t("wizard.dllChoice")}
              value={program?.variant?.dailyLoss === false ? "off" : "on"}
              onChange={(v) => pickAxis("dailyLoss", v === "on")}
              options={[
                { id: "on", label: t("wizard.dll.on") },
                { id: "off", label: t("wizard.dll.off") },
              ]}
            />
          </span>
        )}
        </div>
        {/* L'unité reste seule à droite : elle change la lecture, pas le produit. */}
        <span style={{ justifySelf: "end" }}>
          <Segmented
            ariaLabel={t("wizard.unit")}
            value={unit}
            onChange={setUnit}
            options={[{ id: "usd", label: getCurrencySymbol() }, { id: "pct", label: "%" }]}
          />
        </span>
      </div>

      {error && (
        <div role="alert" style={{ ...TYPE.label, color: T.red, background: T.redBg, borderRadius: "var(--radius-field)", padding: "10px 12px", lineHeight: 1.5 }}>
          {error}
        </div>
      )}

      {program && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 16, alignItems: "stretch" }}>
          {program.sizes.map((s) => (
            <OfferCard
              key={`${brand}:${program.id}:${s.size}`}
              program={program}
              size={s}
              phase={phaseOf(s)}
              canSwitch={phases.length > 1}
              onSwitch={() => setCardPhases((prev) => ({
                ...prev, [`${brand}:${program.id}:${s.size}`]: phaseOf(s) === "funded" ? "eval" : "funded",
              }))}
              unit={unit}
              busy={busy}
              count={added[`${brand}:${program.id}:${s.size}:${phaseOf(s)}`] || 0}
              onAdd={() => add(s)}
              logo={<LogoTile src={preset?.iconPath || null} size={20} name={preset?.name || brand} />}
            />
          ))}
        </div>
      )}
    </WizardShell>
  );
}
