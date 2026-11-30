"use client";

/**
 * Modales de création / modification — firmes et comptes.
 *
 * Séparation volontaire des responsabilités :
 *  - PropFirmModal : crée ou modifie UNE firme (l'objet parent). À la création
 *    elle ne touche pas aux comptes ; en MODIFICATION elle gère aussi les
 *    comptes de la firme : retirer ceux qu'on ne veut plus (marqués, puis
 *    appliqués à l'enregistrement) et régler ce que montre son montant
 *    principal. L'ajout de comptes reste dans la page de la firme.
 *  - AccountModal  : crée ou modifie UN compte isolé (live/démo perso, ou
 *    compte rattaché à une firme).
 *
 * La page Ajouter un trade ne crée plus de compte : elle sélectionne
 * uniquement parmi les comptes existants.
 */

import React from "react";
import ReactDOM from "react-dom";
import { X, Trash2, Lock, Check, Link2, ArrowRight } from "lucide-react";
import { T, FIELD_BG, HAIRLINE } from "@/lib/ui/tokens";
import { backdropDismiss } from "@/lib/hooks/useBackdropDismiss";
import { useEscapeDismiss } from "@/lib/hooks/useEscapeDismiss";
import { LogoTile } from "@/components/ui/accountRows";
import { TYPE } from "@/lib/ui/type";
import { FIELD, FIELD_FOCUS_RING, Modal as DAModal, PillButton, Field as DAField, PreviewLine, PreviewRule } from "@/components/ui/form";
import { t, useLang } from "@/lib/i18n";
import SearchableSelect from "@/components/ui/SearchableSelect";
import {
  PROP_FIRM_PRESETS,
  platformById,
  platformName,
  platformsForFirm,
  resolveExecutionPlatform,
  resolvePlatformIcon,
} from "@/lib/brokers/platforms";
import { accountColor } from "@/lib/ui/accountTypes";
import { firmLogo, firmBrandId } from "@/lib/accountBrand";
import { refreshTradesCache } from "@/lib/tradesCache";
import {
  ACCOUNT_SIZES,
  createFirm,
  createTradingAccount,
  deleteTradingAccount,
  readFirmHeroMode,
  updateFirm,
  updateTradingAccount,
  writeFirmHeroMode,
} from "@/lib/propFirms";

/** « Eval · 50k » — type du compte, suivi de sa taille quand elle existe. */
function accountTypeSizeLabel(acc) {
  const type = acc?.account_type || "live";
  const base =
    type === "eval" ? t("addTrade.eval")
      : type === "funded" ? t("addTrade.funded")
        : type === "demo" ? t("accountsPage.demo")
          : t("accountsPage.live");
  return acc?.eval_account_size ? `${base} · ${acc.eval_account_size}` : base;
}

/* ─────────────────────────── Primitives ─────────────────────────── */

/* La fenêtre de la direction artistique (`Modal`, components/ui/form.jsx),
   la même que partout ailleurs sur le site — Daily flow, Habitudes, Focus :
   déplaçable par sa poignée, sans titre en en-tête, le pied d'actions sous un
   filet. Les modales de comptes avaient la leur, titrée et cernée d'un
   liseré, et se reconnaissaient comme venues d'une autre application.
   Le titre reste le nom accessible de la fenêtre ; le sous-titre, qui disait
   ce qu'on modifie, ouvre le corps. */
export function ModalShell({ title, subtitle, onClose, children, footer, width = 480, preview }) {
  return (
    <DAModal title={title} onClose={onClose} footer={footer} width={width}
      /* La phrase qui dit ce qu'on règle va sous le titre, dans la colonne de
         gauche de la fiche : en tête des champs, elle repoussait le premier. */
      preview={(subtitle || preview) ? (
        <>
          {/* L'aperçu d'abord (sa vignette ouvre la colonne, comme sur les
              autres fiches), la phrase d'explication en pied. */}
          {preview}
          {subtitle && <div style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5, marginTop: preview ? "auto" : 0 }}>{subtitle}</div>}
        </>
      ) : undefined}>
      {children}
    </DAModal>
  );
}

/* Libellé au-dessus, aide dessous : les conventions de `Field` dans
   components/ui/form.jsx — casse normale atténuée, pas de capitales, qui
   répétées sur six champs crieraient. */
export function Field({ label, hint, children }) {
  /* Le champ étiqueté commun : il suit le style de contrôles du site. */
  return <DAField label={label} hint={hint}>{children}</DAField>;
}

/* Le champ PLEIN de la direction artistique (`FIELD`) : aplat gris, pas de
   liseré, anneau d'accent au focus. Le champ bordé d'avant était le dernier
   du site, il faisait de ces modales un formulaire d'un autre âge. */
const inputStyle = FIELD;

export function TextInput({ value, onChange, placeholder, type = "text", ...rest }) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={inputStyle}
      onFocus={(e) => { e.currentTarget.style.boxShadow = FIELD_FOCUS_RING; }}
      onBlur={(e) => { e.currentTarget.style.boxShadow = "none"; }}
      {...rest}
    />
  );
}

/**
 * Sélecteur d'options (type de compte, taille) : des ONGLETS SOULIGNÉS, dans
 * l'esprit des champs. Les options en texte sur une ligne fine, celle qui est
 * choisie passe à l'encre avec un trait d'accent dessous — le même trait que
 * le focus d'un champ. Les pilules puis la barre à segments en faisaient des
 * boutons posés les uns à côté des autres, plus visibles que les champs qu'ils
 * accompagnent.
 */
export function PillGroup({ options, value, onChange, ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} style={{
      display: "flex", flexWrap: "wrap", columnGap: 20, rowGap: 0,
      borderBottom: `1px solid ${T.border}`,
    }}>
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            style={{
              /* Le trait d'accent se pose SUR la ligne du groupe (marge
                 négative) : il la remplace sous l'option choisie au lieu de
                 s'y ajouter un pixel plus haut. */
              marginBottom: -1, padding: "8px 0", border: "none",
              borderBottom: `2px solid ${active ? "var(--accent)" : "transparent"}`,
              background: "transparent",
              color: active ? T.text : T.textSub,
              ...TYPE.body, fontWeight: active ? 600 : 500, cursor: "pointer", fontFamily: "inherit",
              transition: "color 140ms ease, border-color 140ms ease",
            }}
            onMouseEnter={(e) => { if (!active) e.currentTarget.style.color = T.text; }}
            onMouseLeave={(e) => { if (!active) e.currentTarget.style.color = T.textSub; }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Choix de la taille du compte en boutons (pas de menu déroulant) : les
 * tailles sont peu nombreuses et figées, tout voir d'un coup d'œil est plus
 * rapide qu'ouvrir une liste.
 */
export function SizePicker({ value, onChange, sizes = ACCOUNT_SIZES }) {
  return (
    <PillGroup
      ariaLabel={t("accountModal.size")}
      value={value}
      onChange={onChange}
      options={sizes.map((s) => ({ id: s, label: `$${s.toUpperCase()}` }))}
    />
  );
}

/* Les boutons de la direction artistique (`PillButton`), ceux des autres
   modales du site : l'action principale en encre pleine, l'annulation en
   fantôme, le destructif sur un aplat rouge doux. */
export function PrimaryBtn({ children, onClick, disabled, tone = "text" }) {
  return (
    <PillButton variant={tone === "danger" ? "danger" : "primary"} onClick={onClick} disabled={disabled}>
      {children}
    </PillButton>
  );
}

export function GhostBtn({ children, onClick, tone }) {
  return (
    <PillButton variant={tone === "danger" ? "danger" : "ghost"} onClick={onClick}>
      {children}
    </PillButton>
  );
}

/**
 * Traduit les erreurs normalisées de lib/propFirms en message lisible.
 * MIGRATION_MISSING = la migration 031 n'est pas appliquée sur la base.
 */
export function firmErrorLabel(e) {
  const msg = String(e?.message || e || "");
  if (msg === "MIGRATION_MISSING") return t("firms.err.migrationMissing");
  if (msg === "DUPLICATE_FIRM") return t("firms.err.duplicate");
  return msg;
}

function ErrorLine({ children }) {
  if (!children) return null;
  return (
    /* Un aplat rouge très doux, sans liseré : l'erreur doit se voir pendant la
       saisie, pas encadrer le formulaire. */
    <div role="alert" style={{
      ...TYPE.label, color: T.red, background: T.redBg,
      borderRadius: "var(--radius-field)", padding: "10px 12px", lineHeight: 1.5,
    }}>
      {children}
    </div>
  );
}

/**
 * Options du champ « plateforme » — jamais une prop firm : Apex ne s'exécute
 * pas, elle donne accès à Tradovate ou WealthCharts. `brandId` restreint la
 * liste aux plateformes que la maison propose vraiment ; sans maison, tout le
 * catalogue d'exécution.
 */
const platformOptions = (brandId) =>
  platformsForFirm(brandId).map((p) => ({ id: p.id, label: p.name, iconUrl: p.iconPath }));

/* ─────────────────────── Modale firme ─────────────────────── */

/**
 * @param {object}   props
 * @param {object=}  props.firm     Firme à modifier ; absent = création.
 * @param {string}   props.userId
 * @param {Function} props.onClose
 * @param {Function} props.onSaved  Reçoit la firme créée/modifiée.
 */
export function PropFirmModal({ firm = null, accounts = [], userId, onClose, onSaved, onAccountsChanged, onHeroModeChanged }) {
  useLang();
  const isEdit = !!firm;
  const [name, setName] = React.useState(firm?.name || "");
  /* La marque est indépendante du nom : c'est elle qui rattache la firme à une
     maison connue (et lui donne son logo). Une firme d'avant la migration 032
     n'a pas de `brand` : on la déduit une fois de son nom, puis elle survit à
     tous les renommages. */
  const [brand, setBrand] = React.useState(() => firmBrandId(firm) || "");
  const [platform, setPlatform] = React.useState(firm?.platform || "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  // Ce que montre le chiffre héros de la page firme (préférence d'affichage).
  const [heroMode, setHeroMode] = React.useState(() => (firm ? readFirmHeroMode(firm.id) : "value"));

  /* Gestion des comptes de la firme, en édition seulement.

     Les retraits sont MARQUÉS, pas exécutés au clic : supprimer un compte
     supprime aussi ses trades, on ne le fait donc qu'à l'enregistrement, et la
     marque reste annulable jusque-là. */
  const [removeIds, setRemoveIds] = React.useState(() => new Set());

  const toggleRemove = (id) => {
    setRemoveIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  /* Un preset renseigne la plateforme et, seulement si l'utilisateur n'a rien
     écrit de personnel, le nom. Un nom déjà saisi n'est jamais écrasé : on ne
     remplace que le champ vide ou le nom laissé par un preset précédent. */
  const isUntouchedName = () => {
    const current = name.trim().toLowerCase();
    if (!current) return true;
    return PROP_FIRM_PRESETS.some((p) => p.name.toLowerCase() === current);
  };

  /* Choisir une maison la rattache (`brand`) et, à la création seulement,
     propose son nom. Recliquer la maison active la détache. */
  const applyPreset = (preset) => {
    if (brand === preset.id) { setBrand(""); return; }
    setBrand(preset.id);
    if (!isEdit) {
      if (isUntouchedName()) setName(preset.name);
      /* La plateforme suit la maison : sa PRINCIPALE (première déclarée), pas
         Tradovate en dur — FTMO passe par MetaTrader, Alpha Futures par
         DepthChart. */
      setPlatform(preset.platformIds?.[0] || "");
    }
  };

  /* La maison qui restreint n'est pas seulement celle cliquée dans les presets :
     un nom tapé au clavier rattache aussi, et c'est déjà ce que voit le reste de
     l'app (`firmBrandId` sert au logo et à la couleur). Sans cette dérivation,
     une firme créée en écrivant « Apex 50k » gardait le catalogue entier. */
  const effectiveBrand = brand || firmBrandId({ name }) || "";
  const allowedPlatforms = React.useMemo(() => platformOptions(effectiveBrand), [effectiveBrand]);
  /* La maison n'est « restreignante » que si le catalogue la connaît ET qu'elle
     déclare ses plateformes : une firme hors catalogue ne restreint rien. */
  const brandedFirm = React.useMemo(() => {
    const hit = platformById(effectiveBrand);
    return hit?.platformIds?.length ? hit : null;
  }, [effectiveBrand]);
  /* Changer de maison efface une plateforme qu'elle ne propose pas — le champ
     montrerait sinon un choix absent de sa propre liste. Au MONTAGE en revanche
     on ne touche à rien : une firme d'avant la séparation peut porter une
     plateforme hors liste, et ouvrir sa modale ne doit pas la lui retirer dans
     son dos. */
  const mountedBrand = React.useRef(effectiveBrand);
  React.useEffect(() => {
    if (effectiveBrand === mountedBrand.current) return;
    mountedBrand.current = effectiveBrand;
    if (platform && !allowedPlatforms.some((o) => o.id === platform)) setPlatform("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveBrand, allowedPlatforms]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError(t("firms.err.nameRequired")); return; }
    setBusy(true);
    setError("");
    try {
      const patch = {
        name: trimmed,
        brand: brand || null,
        platform: platform || null,
      };
      if (isEdit) {
        await updateFirm(firm.id, patch);
        const nextFirm = { ...firm, ...patch };
        writeFirmHeroMode(firm.id, heroMode);
        onHeroModeChanged?.(heroMode);

        // Les retraits marqués ne sont appliqués qu'ici. L'AJOUT de comptes
        // reste dans la page de la firme (bouton « Ajouter des comptes ») :
        // cette modale ne fait que retirer.
        for (const id of removeIds) {
          await deleteTradingAccount(id, userId);
        }
        onSaved?.(nextFirm);
        if (removeIds.size > 0) {
          // Un compte retiré emporte ses trades : le cache local doit suivre.
          await refreshTradesCache(userId);
          onAccountsChanged?.({ removedIds: Array.from(removeIds), created: [] });
        }
      } else {
        onSaved?.(await createFirm(userId, patch));
      }
      onClose?.();
    } catch (e) {
      setError(firmErrorLabel(e));
    } finally {
      setBusy(false);
    }
  };

  /* L'aperçu suit la saisie : la firme telle qu'elle apparaîtra dans la liste.
     Le logo vient de la marque RETENUE, pas seulement de celle cliquée — un nom
     tapé (« Apex 50k ») rattache déjà, et l'aperçu doit le montrer avant
     l'enregistrement plutôt que de laisser croire que la firme restera anonyme.
     Les retraits marqués sont décomptés tout de suite : c'est le nombre qui
     restera, pas celui d'avant. */
  const previewName = name.trim() || t("firms.namePh");
  const keptCount = accounts.length - removeIds.size;
  const countLabel = (n) => (n === 1 ? t("firms.oneAccount") : t("firms.nAccounts").replace("{n}", String(n)));
  const preview = (
    <>
      <LogoTile src={firmLogo({ name, brand: effectiveBrand || null })} size={48} name={previewName} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{
          ...TYPE.title3, color: name.trim() ? T.text : T.textMut,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>{previewName}</div>
        <div style={{ ...TYPE.label, color: T.textSub }}>
          {isEdit ? `${t("firms.badge")} · ${countLabel(keptCount)}` : t("firms.badge")}
        </div>
      </div>
      <PreviewRule />
      <PreviewLine label={t("firms.platform")}>
        {platform && resolvePlatformIcon(platform) && (
          <LogoTile src={resolvePlatformIcon(platform)} size={16} name={platformName(platform)} />
        )}
        {platform
          ? platformName(platform) || platform
          : <span style={{ color: T.textMut, fontWeight: 400 }}>{t("firms.noPlatform")}</span>}
      </PreviewLine>
      <PreviewLine label={t("firms.accountsTitle")}>
        {isEdit ? (
          <>
            {countLabel(keptCount)}
            {removeIds.size > 0 && <span style={{ color: T.red }}>−{removeIds.size}</span>}
          </>
        ) : (
          <span style={{ color: T.textMut, fontWeight: 400 }}>{t("firms.noAccountYet")}</span>
        )}
      </PreviewLine>
      {isEdit && (
        <PreviewLine label={t("firms.heroLabel")}>
          {heroMode === "pnl" ? t("firms.heroPnl") : t("firms.heroValue")}
        </PreviewLine>
      )}
    </>
  );

  return (
    <ModalShell
      title={isEdit ? t("firms.editTitle") : t("firms.createTitle")}
      subtitle={isEdit ? t("firms.editSub") : t("firms.createSub")}
      preview={preview}
      onClose={onClose}
      footer={
        <>
          <GhostBtn onClick={onClose}>{t("common.cancel")}</GhostBtn>
          <PrimaryBtn onClick={submit} disabled={busy || !name.trim()}>
            {busy ? t("common.saving") : isEdit ? t("common.save") : t("firms.createCta")}
          </PrimaryBtn>
        </>
      }
    >
      <ErrorLine>{error}</ErrorLine>

      {/* Le choix de la maison reste disponible en MODIFICATION : c'est là que
          le nom change, et c'est le seul endroit où rattacher (ou détacher)
          une firme dont le nom ne dit plus la maison. */}
      <Field
        label={t("firms.presets")}
        hint={isEdit ? t("firms.brandHintEdit") : t("firms.presetsHint")}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {PROP_FIRM_PRESETS.map((preset) => {
            /* Actif = la MARQUE retenue, plus le nom saisi : c'est tout
               l'objet du changement, le rattachement survit au renommage. */
            const active = brand === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset)}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "8px 16px", minHeight: 34, borderRadius: 999,
                  border: `1px solid ${active ? T.text : T.border}`,
                  background: active ? T.accentBg : T.white,
                  color: T.text, fontSize: 13, fontWeight: 500,
                  cursor: "pointer", fontFamily: "inherit",
                }}
              >
                {preset.iconPath && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preset.iconPath} alt="" style={{ height: 14, maxWidth: 40, objectFit: "contain" }} />
                )}
                {preset.name}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label={t("firms.name")}>
        <TextInput value={name} onChange={setName} placeholder={t("firms.namePh")} autoFocus />
      </Field>

      {/* Le champ dit sur quoi porte la restriction quand une maison est
          choisie : sinon la liste courte passe pour un catalogue incomplet. */}
      <Field
        label={t("firms.platform")}
        hint={
          brandedFirm
            ? t("firms.platformHintBrand").replace("{name}", brandedFirm.name)
            : t("firms.platformHint")
        }
      >
        <SearchableSelect
          value={platform}
          onChange={setPlatform}
          options={[{ id: "", label: t("firms.noPlatform") }, ...allowedPlatforms]}
          searchPlaceholder={t("firms.searchPlatform")}
          placeholder={t("firms.noPlatform")}
        />
      </Field>

      {/* ── Affichage & comptes de la firme (édition seulement) ──────────── */}
      {isEdit && (
        <>
          <div style={{ height: 1, background: T.border }} />

          {/* Chiffre héros de la page : la valeur des comptes n'a de sens que si
              leur capital est connu ; sinon le P&L seul est plus honnête. */}
          <Field label={t("firms.heroLabel")} hint={t("firms.heroHint")}>
            <PillGroup
              ariaLabel={t("firms.heroLabel")}
              value={heroMode}
              onChange={setHeroMode}
              options={[
                { id: "value", label: t("firms.heroValue") },
                { id: "pnl", label: t("firms.heroPnl") },
              ]}
            />
          </Field>

          <div style={{ height: 1, background: T.border }} />

          <Field
            label={`${t("firms.accountsTitle")} (${accounts.length - removeIds.size})`}
            hint={t("firms.manageAccountsHint")}
          >
            {accounts.length === 0 ? (
              <div style={{ fontSize: 12, color: T.textMut }}>{t("firms.noAccountYet")}</div>
            ) : (
              /* Une seule surface encadrée, des lignes séparées par un filet :
                 une liste se lit comme un bloc. Des cartes individuelles à
                 bordure faisaient bégayer huit fois le même contour. */
              <div style={{
                border: `1px solid ${T.border}`, borderRadius: "var(--radius-field)",
                overflow: "hidden", background: T.white,
              }}>
                {accounts.map((acc, i) => {
                  const marked = removeIds.has(acc.id);
                  return (
                    <div
                      key={acc.id}
                      style={{
                        display: "flex", alignItems: "center", gap: 10,
                        padding: "8px 10px", minHeight: 44,
                        borderTop: i === 0 ? "none" : `1px solid ${T.border}`,
                        background: marked ? T.redBg : "transparent",
                        transition: "background var(--dur-fast) var(--ease-out)",
                      }}
                    >
                      {/* Pastille de couleur du TYPE de compte : le même repère
                          que la liste des comptes et les courbes. */}
                      <span aria-hidden style={{
                        width: 8, height: 8, borderRadius: 999, flexShrink: 0,
                        background: accountColor(acc),
                        opacity: marked ? 0.4 : 1,
                      }} />
                      <span style={{
                        flex: "1 1 auto", minWidth: 0, display: "flex", flexDirection: "column", gap: 2,
                      }}>
                        <span style={{
                          fontSize: 13, fontWeight: 500, color: marked ? T.textMut : T.text,
                          textDecoration: marked ? "line-through" : "none",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}>
                          {acc.name || acc.eval_account_size || "Compte"}
                        </span>
                        <span style={{ fontSize: 11, color: T.textMut, whiteSpace: "nowrap" }}>
                          {accountTypeSizeLabel(acc)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleRemove(acc.id)}
                        aria-label={marked ? t("common.cancel") : t("common.delete")}
                        style={{
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                          gap: 6, height: 34, padding: "0 16px",
                          borderRadius: 999, flexShrink: 0,
                          border: `1px solid ${marked ? T.border : "transparent"}`,
                          background: "transparent",
                          color: marked ? T.text : T.textMut, cursor: "pointer",
                          fontFamily: "inherit", fontSize: 12, fontWeight: 500,
                          transition: "background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out)",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = marked ? T.accentBg : T.redBg;
                          if (!marked) e.currentTarget.style.color = T.red;
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "transparent";
                          if (!marked) e.currentTarget.style.color = T.textMut;
                        }}
                      >
                        {marked ? t("common.cancel") : <Trash2 size={14} strokeWidth={1.75} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Field>

          {/* L'avertissement n'apparaît qu'en cas de retrait marqué : supprimer
              un compte supprime aussi ses trades, ça doit être dit avant de
              valider, pas après. */}
          {removeIds.size > 0 && (
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              padding: "10px 12px", borderRadius: "var(--radius-field)",
              border: `1px solid ${T.redBd}`, background: T.redBg,
              fontSize: 12, color: T.red, lineHeight: 1.5,
            }}>
              <Trash2 size={13} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{t("firms.removeAccountsWarn").replace("{n}", String(removeIds.size))}</span>
            </div>
          )}

        </>
      )}
    </ModalShell>
  );
}

/* ────────── Rattachement de comptes EXISTANTS à une firme ────────── */

/**
 * Rattache à une firme des comptes qui existent déjà — elle n'en crée aucun.
 *
 * C'est le pendant de la création en lot (page de la firme, « Ajouter des
 * comptes ») : un compte saisi avant sa firme, ou créé hors firme, n'avait qu'un
 * seul chemin de rattachement — la modale du compte, un compte à la fois, à
 * condition de savoir que le champ « Firme » s'y trouve. Ici on part de la
 * firme, c'est-à-dire du sens dans lequel la question se pose.
 *
 * Les comptes d'une AUTRE firme sont proposés aussi : déplacer un compte est le
 * même geste que le rattacher. L'origine est affichée sur la ligne et le
 * déplacement récapitulé avant validation, pour qu'il ne soit jamais implicite.
 *
 * @param {object}    props.firm       Firme d'accueil.
 * @param {Array}     props.accounts   Comptes actifs de l'utilisateur (archivés exclus).
 * @param {Array=}    props.firms      Sert à nommer la firme d'origine d'un compte.
 * @param {Function}  props.onClose
 * @param {Function=} props.onAttached Reçoit { updated: [comptes patchés] }.
 */
export function AttachAccountsModal({ firm, accounts = [], firms = [], onClose, onAttached }) {
  useLang();
  const [picked, setPicked] = React.useState(() => new Set());
  const [query, setQuery] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  const candidates = React.useMemo(
    () => (accounts || []).filter((a) => a && a.firm_id !== firm.id),
    [accounts, firm.id]
  );

  const q = query.trim().toLowerCase();
  const shown = q
    ? candidates.filter((a) => `${a.name || ""} ${accountTypeSizeLabel(a)}`.toLowerCase().includes(q))
    : candidates;

  const firmNameOf = (id) => firms.find((f) => f.id === id)?.name || "";
  const movedCount = candidates.filter((a) => picked.has(a.id) && a.firm_id).length;

  const toggle = (id) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const submit = async () => {
    if (picked.size === 0) return;
    setBusy(true);
    setError("");
    try {
      /* La plateforme de la firme fait foi : tous les comptes d'une même prop
         firm passent par le même broker (même règle que la modale du compte).
         Mais on n'EFFACE pas le broker d'un compte pour une firme dont la
         plateforme n'est pas réglée : rattacher ne doit pas perdre une donnée
         déjà saisie. */
      const brokerName = firm.platform ? platformName(firm.platform) || null : null;
      const updated = [];
      for (const acc of candidates.filter((a) => picked.has(a.id))) {
        const patch = brokerName ? { firm_id: firm.id, broker: brokerName } : { firm_id: firm.id };
        await updateTradingAccount(acc.id, patch);
        updated.push({ ...acc, ...patch });
      }
      onAttached?.({ updated });
      onClose?.();
    } catch (e) {
      setError(firmErrorLabel(e));
    } finally {
      setBusy(false);
    }
  };

  /* L'aperçu résume la SÉLECTION, pas la liste : combien de comptes la firme
     aura après validation, et lesquels arrivent. Dans une liste qui défile, les
     cases cochées sortent du champ de vision — on ne savait plus ce qu'on
     s'apprêtait à rattacher sans remonter la liste. Quatre noms au plus : au-delà
     l'aperçu deviendrait une seconde liste, le reste se compte. */
  const countLabel = (n) => (n === 1 ? t("firms.oneAccount") : t("firms.nAccounts").replace("{n}", String(n)));
  const ownedCount = (accounts || []).filter((a) => a && a.firm_id === firm.id).length;
  const pickedAccounts = candidates.filter((a) => picked.has(a.id));
  const PREVIEW_MAX = 4;
  const preview = (
    <>
      <LogoTile src={firmLogo(firm)} size={48} name={firm.name} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{ ...TYPE.title3, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {firm.name}
        </div>
        <div style={{ ...TYPE.label, color: T.textSub }}>
          {firm.platform ? platformName(firm.platform) || t("firms.badge") : t("firms.badge")}
        </div>
      </div>
      <PreviewRule />
      <PreviewLine label={t("firms.accountsTitle")}>
        {countLabel(ownedCount + picked.size)}
        {picked.size > 0 && <span style={{ color: T.textSub }}>+{picked.size}</span>}
      </PreviewLine>
      <PreviewLine label={`+ ${countLabel(picked.size)}`}>
        {pickedAccounts.length === 0 ? (
          <span style={{ color: T.textMut, fontWeight: 400 }}>—</span>
        ) : (
          <span style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
            {pickedAccounts.slice(0, PREVIEW_MAX).map((acc) => {
              const from = acc.firm_id ? firmNameOf(acc.firm_id) : "";
              return (
                <span key={acc.id} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", flexShrink: 0, background: accountColor(acc) }} />
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {acc.name || acc.eval_account_size || t("accountsPage.account")}
                  </span>
                  {/* Un compte qui quitte une autre firme garde son origine sous
                      les yeux : le déplacement ne doit jamais passer inaperçu. */}
                  {from && (
                    <span style={{ ...TYPE.caption, color: T.textMut, flexShrink: 0, whiteSpace: "nowrap" }}>{from}</span>
                  )}
                </span>
              );
            })}
            {pickedAccounts.length > PREVIEW_MAX && (
              <span style={{ ...TYPE.caption, color: T.textMut }}>+{pickedAccounts.length - PREVIEW_MAX}</span>
            )}
          </span>
        )}
      </PreviewLine>
    </>
  );

  return (
    <ModalShell
      title={t("firms.attachTitle")}
      subtitle={t("firms.attachSub").replace("{name}", firm.name || "")}
      preview={preview}
      width={520}
      onClose={onClose}
      footer={
        <>
          <GhostBtn onClick={onClose}>{t("common.cancel")}</GhostBtn>
          <PrimaryBtn onClick={submit} disabled={busy || picked.size === 0}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Link2 size={13} strokeWidth={2} />
              {busy
                ? t("common.saving")
                : picked.size === 1
                  ? t("firms.attachOneCta")
                  : t("firms.attachNCta").replace("{n}", String(picked.size || 0))}
            </span>
          </PrimaryBtn>
        </>
      }
    >
      <ErrorLine>{error}</ErrorLine>

      {candidates.length === 0 ? (
        <div style={{ fontSize: 13, color: T.textMut, lineHeight: 1.6 }}>{t("firms.attachNone")}</div>
      ) : (
        <>
          {/* La recherche n'apparaît que quand la liste cesse d'être lisible d'un
              coup d'œil — même seuil que les autres sélecteurs de l'app. */}
          {candidates.length > 6 && (
            <TextInput value={query} onChange={setQuery} placeholder={t("firms.attachSearch")} autoFocus />
          )}

          <Field label={`${t("firms.accountsTitle")} (${picked.size}/${candidates.length})`} hint={t("firms.attachHint")}>
            {shown.length === 0 ? (
              <div style={{ fontSize: 12, color: T.textMut }}>{t("firms.attachNoMatch")}</div>
            ) : (
              /* Une seule surface encadrée, des lignes séparées par un filet —
                 la même présentation que la liste des comptes de la modale
                 firme, pour que les deux se lisent pareil. */
              <div
                className="scroll-thin"
                style={{
                  border: `1px solid ${T.border}`, borderRadius: "var(--radius-field)",
                  overflow: "hidden", background: T.white,
                  maxHeight: 280, overflowY: "auto",
                }}
              >
                {shown.map((acc, i) => {
                  const on = picked.has(acc.id);
                  const from = acc.firm_id ? firmNameOf(acc.firm_id) : "";
                  return (
                    /* La ligne ENTIÈRE est le bouton : pas de zone cliquable
                       contenant un autre bouton — cette imbrication déplace la
                       cible sous le curseur à l'appui et le clic se perd. */
                    <button
                      key={acc.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      data-no-press
                      onClick={() => toggle(acc.id)}
                      style={{
                        width: "100%", display: "flex", alignItems: "center", gap: 10,
                        padding: "8px 10px", minHeight:44, textAlign: "left",
                        border: "none", borderTop: i === 0 ? "none" : `1px solid ${T.border}`,
                        /* `backgroundColor`, pas le raccourci `background` : on ne
                           remplace qu'une couleur, et le raccourci réinitialise
                           tout le reste du fond au passage. */
                        backgroundColor: on ? T.accentBg : "transparent",
                        fontFamily: "inherit", cursor: "pointer",
                        transition: "background-color var(--dur-fast) var(--ease-out)",
                      }}
                      onMouseEnter={(e) => { if (!on) e.currentTarget.style.backgroundColor = T.rowHighlight; }}
                      onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = on ? T.accentBg : "transparent"; }}
                    >
                      <span aria-hidden style={{
                        width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                        border: `1px solid ${on ? T.text : T.border2}`,
                        background: on ? T.text : T.white,
                        color: T.textInverted,
                      }}>
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                      {/* Même pastille de type que partout ailleurs. */}
                      <span aria-hidden style={{
                        width: 8, height: 8, borderRadius: 999, flexShrink: 0,
                        background: accountColor(acc),
                      }} />
                      <span style={{ flex: "1 1 auto", minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{
                          fontSize: 13, fontWeight: 500, color: T.text,
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}>
                          {acc.name || acc.eval_account_size || t("accountsPage.account")}
                        </span>
                        <span style={{
                          fontSize: 11, color: T.textMut, whiteSpace: "nowrap",
                          overflow: "hidden", textOverflow: "ellipsis",
                        }}>
                          {accountTypeSizeLabel(acc)}
                          {" · "}
                          {from ? t("firms.attachMoveFrom").replace("{name}", from) : t("firms.attachFree")}
                        </span>
                      </span>
                      {/* Un compte qui change de firme le dit sur sa ligne : la
                          flèche rend le déplacement lisible avant validation. */}
                      {on && from && (
                        <span style={{
                          display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
                          fontSize: 11, color: T.textSub, whiteSpace: "nowrap",
                        }}>
                          <ArrowRight size={11} strokeWidth={2} />
                          {firm.name}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </Field>

          {movedCount > 0 && (
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              padding: "10px 12px", borderRadius: "var(--radius-field)",
              border: `1px solid ${T.border}`, background: T.bg,
              fontSize: 12, color: T.textSub, lineHeight: 1.5,
            }}>
              <ArrowRight size={13} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{t("firms.attachMoveWarn").replace("{n}", String(movedCount))}</span>
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
}

/* ─────────────────────── Modale compte ─────────────────────── */

/**
 * @param {object}   props
 * @param {object=}  props.account  Compte à modifier ; absent = création.
 * @param {Array}    props.firms    Firmes disponibles pour le rattachement.
 * @param {string=}  props.defaultFirmId
 * @param {string}   props.userId
 * @param {Function} props.onClose
 * @param {Function} props.onSaved
 * @param {Function=} props.onDelete Affiche l'action de suppression en édition.
 */
/**
 * Fiche d'édition : l'APERÇU à gauche, les champs à droite. Exportée : la
 * modale d'un compte l'a inaugurée, celle d'un objectif la reprend.
 *
 * Le compte qu'on règle se voit pendant qu'on le règle — logo, nom, type et
 * taille, firme, plateforme —, tel qu'il apparaîtra dans la liste des comptes.
 * Dans une colonne de champs seule, on remplissait un formulaire sans jamais
 * voir à quoi il aboutissait. L'aperçu se lit sur un aplat gris, les champs
 * sur le blanc : deux surfaces, deux rôles. Sous ~640 px, l'aperçu passe
 * au-dessus des champs (`flex-wrap`).
 */
export function PreviewSheet({ title, subtitle, onClose, footer, preview, children }) {
  useEscapeDismiss(onClose);
  if (typeof document === "undefined") return null;
  return ReactDOM.createPortal(
    <div
      {...backdropDismiss(onClose)}
      className="anim-backdrop"
      style={{
        position: "fixed", inset: 0, background: "rgba(13, 13, 13, 0.32)", zIndex: 10000,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        overflowY: "auto", fontFamily: "var(--font-sans)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-modal"
        style={{
          width: "min(760px, 100%)", maxHeight: "calc(100vh - 32px)",
          background: T.white, borderRadius: "var(--radius-modal)", boxShadow: "var(--elev-overlay)",
          overflow: "hidden", display: "flex", flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", minHeight: 0, flex: 1, overflowY: "auto" }} className="scroll-thin">
          {/* L'aperçu */}
          <aside style={{
            flex: "1 1 220px", minWidth: 0, background: FIELD_BG, padding: "28px 24px",
            display: "flex", flexDirection: "column", gap: 16,
          }}>
            {preview}
          </aside>

          {/* Les champs */}
          <div style={{ flex: "2 1 360px", minWidth: 0, padding: "24px 24px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ ...TYPE.title3, color: T.text }}>{title}</div>
                {subtitle && <div style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.5 }}>{subtitle}</div>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("common.close")}
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  width: 32, height: 32, margin: "-6px -8px 0 0", borderRadius: 999, border: "none",
                  background: "transparent", color: T.textMut, cursor: "pointer", flexShrink: 0,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = FIELD_BG; e.currentTarget.style.color = T.text; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
            {children}
          </div>
        </div>

        {footer && (
          <div style={{
            flexShrink: 0, padding: "14px 24px", borderTop: `1px solid ${HAIRLINE}`,
            display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end", flexWrap: "wrap",
          }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* `PreviewLine` vit dans components/ui/form.jsx, commune à toutes les fiches ;
   réexportée ici pour les appelants qui la prenaient de ce fichier. */
export { PreviewLine };

export function AccountModal({
  account = null,
  firms = [],
  defaultFirmId = "",
  userId,
  onClose,
  onSaved,
  onDelete,
  /* Compte PERSONNEL (live / démo), ouvert depuis l'assistant d'ajout : ni
     firme ni éval/financé à proposer — ceux-là passent par le parcours prop
     firm, qui seul connaît les programmes. */
  personal = false,
}) {
  useLang();
  const isEdit = !!account;
  const [name, setName] = React.useState(account?.name || "");
  const [firmId, setFirmId] = React.useState(account?.firm_id || defaultFirmId || "");
  const [type, setType] = React.useState(account?.account_type || (personal ? "live" : "eval"));
  // Taille normalisée (eval/funded) et solde initial libre (live/démo) sont
  // stockés dans la même colonne, mais saisis par deux champs distincts.
  const isNumericSize = /^\d+(\.\d+)?$/.test(String(account?.eval_account_size || ""));
  const [size, setSize] = React.useState(
    account?.eval_account_size && !isNumericSize ? account.eval_account_size : "50k"
  );
  const [balance, setBalance] = React.useState(isNumericSize ? String(account.eval_account_size) : "");
  /* `broker` est enregistré en clair. Sur un compte d'avant la séparation il
     porte parfois le nom de la FIRME (« Apex Trader Funding ») : on retombe
     alors sur la plateforme qu'elle fournit, plutôt que sur un champ vide. */
  const [platform, setPlatform] = React.useState(
    () => resolveExecutionPlatform(account?.broker)?.id || ""
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  /* Un compte rattaché à une firme suit OBLIGATOIREMENT la plateforme de sa
     firme : tous les comptes d'une même prop firm passent par le même broker.
     Le champ n'est donc plus modifiable tant qu'une firme est choisie, et la
     valeur est réalignée à chaque changement de firme (pas seulement quand elle
     est vide, sinon un compte gardait l'ancienne plateforme en changeant de
     firme). */
  const linkedFirm = firms.find((f) => f.id === firmId) || null;
  React.useEffect(() => {
    if (!linkedFirm) return;
    setPlatform(linkedFirm.platform || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmId, linkedFirm?.platform]);

  /* Un compte en échec garde sa taille : la perdre ici, au simple
     renommage d'un compte tombé, effacerait le capital de sa page. */
  const isSized = type === "eval" || type === "funded" || type === "failed";

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError(t("accountModal.err.nameRequired")); return; }
    setBusy(true);
    setError("");
    try {
      // Rattaché à une firme → la plateforme de la firme fait foi, quoi qu'il y
      // ait dans l'état local.
      const effectivePlatform = linkedFirm ? (linkedFirm.platform || "") : platform;
      const brokerName = effectivePlatform ? platformName(effectivePlatform) || null : null;
      const patch = {
        name: trimmed,
        broker: brokerName,
        account_type: type,
        eval_account_size: isSized ? size || null : balance || null,
        firm_id: firmId || null,
      };
      if (isEdit) {
        await updateTradingAccount(account.id, patch);
        onSaved?.({ ...account, ...patch });
      } else {
        onSaved?.(await createTradingAccount(userId, patch));
      }
      onClose?.();
    } catch (e) {
      setError(firmErrorLabel(e));
    } finally {
      setBusy(false);
    }
  };

  /* L'aperçu suit la saisie : ce qu'on tape est ce qu'on verra dans la liste. */
  const typeLabel = { eval: t("addTrade.eval"), funded: t("addTrade.funded"), live: t("addTrade.live"), demo: t("addTrade.demo"), failed: "Échec" }[type] || type;
  const effectivePlatform = linkedFirm ? (linkedFirm.platform || "") : platform;
  const previewLogo = (linkedFirm && firmLogo(linkedFirm)) || resolvePlatformIcon(effectivePlatform) || null;
  const previewName = name.trim() || t("accountModal.namePh");
  const previewSize = isSized ? (size ? `${String(size).toUpperCase()}` : null) : (balance ? `${balance}` : null);
  const preview = (
    <>
      <LogoTile src={previewLogo} size={48} name={previewName} />
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <div style={{
          ...TYPE.title3, color: name.trim() ? T.text : T.textMut,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>{previewName}</div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.label, color: T.textSub }}>
          <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: accountColor({ account_type: type }) }} />
          {[typeLabel, previewSize].filter(Boolean).join(" · ")}
        </div>
      </div>
      <div style={{ height: 1, background: HAIRLINE }} />
      <PreviewLine label={t("accountModal.firm")}>
        {linkedFirm ? linkedFirm.name : t("accountModal.noFirm")}
      </PreviewLine>
      <PreviewLine label={t("accountModal.platform")}>
        {effectivePlatform ? platformName(effectivePlatform) : t("firms.noPlatform")}
      </PreviewLine>
    </>
  );

  return (
    <PreviewSheet
      title={isEdit ? t("accountModal.editTitle") : t("accountModal.createTitle")}
      subtitle={isEdit ? t("accountModal.editSub") : t("accountModal.createSub")}
      onClose={onClose}
      preview={preview}
      footer={
        <>
          {/* Le destructif en texte rouge, à l'opposé des deux autres : il se
              trouve sans rivaliser avec l'enregistrement. Le bouton commun,
              pour suivre le style de contrôles du site. */}
          {isEdit && onDelete && (
            <PillButton variant="ghost" onClick={() => onDelete(account)} style={{ marginRight: "auto", color: T.red }}>
              <Trash2 size={13} strokeWidth={1.75} /> {t("common.delete")}
            </PillButton>
          )}
          <GhostBtn onClick={onClose}>{t("common.cancel")}</GhostBtn>
          <PrimaryBtn onClick={submit} disabled={busy || !name.trim()}>
            {busy ? t("common.saving") : isEdit ? t("common.save") : t("accountModal.createCta")}
          </PrimaryBtn>
        </>
      }
    >
      <ErrorLine>{error}</ErrorLine>

      <Field label={t("accountModal.name")} hint={t("accountModal.nameHint")}>
        <TextInput value={name} onChange={setName} placeholder={t("accountModal.namePh")} autoFocus />
      </Field>

      {!personal && <Field label={t("accountModal.firm")} hint={t("accountModal.firmHint")}>
        <SearchableSelect
          value={firmId}
          onChange={setFirmId}
          options={[
            { id: "", label: t("accountModal.noFirm") },
            ...firms.map((f) => ({
              id: f.id,
              label: f.name,
              // Logo de la firme (son nom), pas de sa plateforme d'exécution.
              iconUrl: firmLogo(f) || undefined,
            })),
          ]}
          searchable={firms.length > 6}
          searchPlaceholder={t("firms.searchFirm")}
          placeholder={t("accountModal.noFirm")}
        />
      </Field>}

      <Field label={t("accountModal.type")}>
        <PillGroup
          ariaLabel={t("accountModal.type")}
          value={type}
          onChange={setType}
          options={[
            ...(personal ? [] : [
              { id: "eval", label: t("addTrade.eval") },
              { id: "funded", label: t("addTrade.funded") },
            ]),
            { id: "live", label: t("addTrade.live") },
            { id: "demo", label: t("addTrade.demo") },
            /* « Échec » n'est proposé qu'au compte qui l'est déjà : on n'y
               entre pas à la main, c'est le plancher touché qui y mène. */
            ...(account?.account_type === "failed" ? [{ id: "failed", label: "Échec" }] : []),
          ]}
        />
      </Field>

      {isSized ? (
        <Field label={t("accountModal.size")}>
          <SizePicker value={size} onChange={setSize} />
        </Field>
      ) : (
        <Field label={t("accountModal.balance")}>
          <TextInput type="number" value={balance} onChange={setBalance} placeholder="10000" min="0" step="any" />
        </Field>
      )}

      {/* Plateforme : héritée et verrouillée dès qu'une firme est choisie —
          tous les comptes d'une prop firm partagent le même broker. Elle reste
          affichée (pas masquée) pour que l'information soit lisible, avec la
          raison du verrou. */}
      <Field
        label={t("accountModal.platform")}
        hint={linkedFirm ? t("accountModal.platformLockedHint") : t("accountModal.platformHint")}
      >
        {linkedFirm ? (
          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "10px 14px", minHeight: 40, borderRadius: "var(--radius-field)",
            background: FIELD_BG, ...TYPE.body, color: T.textSub,
          }}>
            {/* Ce champ parle de la plateforme d'EXÉCUTION : son icône est celle
                de la plateforme, pas celle de la firme — sans plateforme
                réglée, aucune icône plutôt que le logo de la firme. */}
            {resolvePlatformIcon(linkedFirm.platform) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvePlatformIcon(linkedFirm.platform)}
                alt=""
                width={16}
                height={16}
                style={{ borderRadius: 4, objectFit: "contain", flexShrink: 0 }}
              />
            )}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {linkedFirm.platform ? platformName(linkedFirm.platform) : t("firms.noPlatform")}
            </span>
            <Lock size={13} strokeWidth={1.75} style={{ marginLeft: "auto", flexShrink: 0, color: T.textMut }} />
          </div>
        ) : (
          <SearchableSelect
            value={platform}
            onChange={setPlatform}
            options={[{ id: "", label: t("firms.noPlatform") }, ...platformOptions(null)]}
            searchPlaceholder={t("firms.searchPlatform")}
            placeholder={t("firms.noPlatform")}
          />
        )}
      </Field>
    </PreviewSheet>
  );
}

/* ─────────────── Confirmation générique (suppressions) ─────────────── */

export function ConfirmModal({ title, message, confirmLabel, onConfirm, onClose, busy = false, extra }) {
  useLang();
  return (
    <ModalShell title={title} onClose={onClose} width={430}
      footer={
        <>
          <GhostBtn onClick={onClose}>{t("common.cancel")}</GhostBtn>
          <PrimaryBtn onClick={onConfirm} disabled={busy} tone="danger">
            {busy ? t("common.saving") : confirmLabel || t("common.delete")}
          </PrimaryBtn>
        </>
      }
    >
      <div style={{ ...TYPE.body, color: T.textSub, lineHeight: 1.6 }}>{message}</div>
      {extra}
    </ModalShell>
  );
}
