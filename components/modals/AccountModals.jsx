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
import { X, Trash2, Lock } from "lucide-react";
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
import { firmCatalog, findProgram, programKey, programPhase, programPhases, programSize } from "@/lib/propCatalog";
import { CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, FAILED_TYPE, contractOf, normalizeStore, withContract } from "@/lib/accountContracts";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { getLocalDateString } from "@/lib/dateUtils";
import { getCurrencySymbol } from "@/lib/userPrefs";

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
  if (msg === "DEMO_READONLY") return t("firms.err.demoReadonly");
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

/**
 * Création d'un compte PERSONNEL, ou modification de n'importe quel compte.
 *
 * ── Deux comptes, deux formulaires ───────────────────────────────────────
 * Depuis l'assistant d'ajout, un compte de prop firm naît d'une OFFRE du
 * catalogue : une firme (sa marque), un programme, une taille de ce
 * programme, une phase. La version d'avant proposait encore le formulaire
 * d'avant l'assistant — firme choisie dans une liste libre, éval / financé /
 * live / démo pour tout le monde, les tailles génériques — et laissait ainsi
 * régler un compte Apex en « démo » à une taille qu'Apex ne vend pas, sans
 * jamais parler du programme, qui est pourtant ce qui donne au compte ses
 * règles. Ici le compte de prop firm se règle avec les mots de l'assistant ;
 * le compte personnel garde les siens (type, solde, plateforme).
 *
 * ── Ce qu'on ne change plus ──────────────────────────────────────────────
 * La firme d'un compte de prop firm ne se change pas : un compte FTMO ne
 * devient pas un compte Apex, on en achète un autre. Elle n'est choisie ici
 * que pour un compte d'avant les firmes qui n'en a aucune. La plateforme
 * suit la firme, comme à la création.
 *
 * Le programme vit dans le contrat du compte (lib/accountContracts) et non
 * dans sa ligne : la modale écrit donc aux deux endroits.
 */
export function AccountModal({
  account = null,
  firms = [],
  defaultFirmId = "",
  userId,
  onClose,
  onSaved,
  onDelete,
  /* Création d'un compte PERSONNEL (live / démo), depuis l'assistant d'ajout.
     Les comptes de prop firm ne se créent que par l'assistant, qui seul
     connaît les offres. */
  personal = false,
}) {
  useLang();
  const isEdit = !!account;
  const initialType = account?.account_type || (personal ? "live" : "eval");
  /* Un compte de prop firm : rattaché à une firme, ou porteur d'une phase de
     prop firm même sans firme (compte d'avant le rattachement). */
  const isProp = !personal && (!!(account?.firm_id || defaultFirmId) || PROP_TYPES.includes(initialType));

  const [contractStore, setContractStore] = useCloudState(CONTRACTS_KEY, CONTRACTS_CLOUD_KEY, {});
  const contract = isEdit ? contractOf(normalizeStore(contractStore), account.id) : null;

  const [name, setName] = React.useState(account?.name || "");
  const [firmId, setFirmId] = React.useState(account?.firm_id || defaultFirmId || "");
  const [type, setType] = React.useState(initialType);
  /* `program` : l'id DANS la firme, pas la clé `marque:id` — la marque vient
     de la firme. Lu une fois : le magasin peut arriver du nuage après le
     montage, d'où l'effet plus bas tant que l'utilisateur n'y a pas touché. */
  const [programId, setProgramId] = React.useState(() => findProgram(contract?.program)?.program.id || "");
  const programTouched = React.useRef(false);
  /* Taille (prop firm) et solde initial (personnel) partagent la colonne
     `eval_account_size`, mais se saisissent par deux champs distincts. */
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

  const storedProgramKey = contract?.program || null;
  React.useEffect(() => {
    if (programTouched.current) return;
    setProgramId(findProgram(storedProgramKey)?.program.id || "");
  }, [storedProgramKey]);

  const linkedFirm = firms.find((f) => f.id === firmId) || null;
  const brand = firmBrandId(linkedFirm);
  const catalog = firmCatalog(brand);
  const program = catalog?.programs.find((p) => p.id === programId) || null;
  /* Les tailles et les phases sont celles du PROGRAMME quand il est connu :
     ce sont les seules que la firme vend. */
  const sizes = program ? program.sizes.map((s) => s.size) : ACCOUNT_SIZES;
  const sizeInProgram = program ? programSize(program, size) : null;
  const phases = program ? programPhases(program) : ["eval", "funded"];
  const typeOptions = isProp
    ? [
        ...phases.map((ph) => ({ id: ph, label: ph === "funded" ? t("wizard.funded") : t("wizard.evaluation") })),
        /* « Échec » n'est proposé qu'au compte qui l'est déjà : on n'y entre
           pas à la main, c'est le plancher touché qui y mène. */
        ...(account?.account_type === FAILED_TYPE ? [{ id: FAILED_TYPE, label: t("scaling.statusFailed") }] : []),
      ]
    : [
        { id: "live", label: t("addTrade.live") },
        { id: "demo", label: t("addTrade.demo") },
      ];

  /* Changer de programme recale la taille sur la sienne au même capital, et
     la phase sur une qu'il propose (un direct n'a pas d'évaluation). */
  const pickProgram = (id) => {
    programTouched.current = true;
    setProgramId(id);
    const next = catalog?.programs.find((p) => p.id === id);
    if (!next) return;
    const same = programSize(next, size);
    if (!same) setSize(next.sizes[0]?.size || size);
    else if (same.size !== size) setSize(same.size);
    const nextPhases = programPhases(next);
    if (type !== FAILED_TYPE && !nextPhases.includes(type)) setType(nextPhases[0]);
  };

  /* La taille montrée comme choisie : celle du programme au même capital
     (« 50K » stocké d'une ancienne saisie = « 50k » du catalogue). */
  const shownSize = sizeInProgram?.size || size;

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError(t("accountModal.err.nameRequired")); return; }
    setBusy(true);
    setError("");
    try {
      // Rattaché à une firme → la plateforme de la firme fait foi.
      const effectivePlatform = linkedFirm ? (linkedFirm.platform || "") : platform;
      const brokerName = effectivePlatform ? platformName(effectivePlatform) || null : null;
      const patch = {
        name: trimmed,
        broker: brokerName,
        account_type: type,
        eval_account_size: isProp ? shownSize || null : balance || null,
        firm_id: isProp ? firmId || null : null,
      };
      if (isEdit) {
        await updateTradingAccount(account.id, patch);
        if (isProp) {
          /* Le contrat suit : programme choisi, et un compte passé financé à
             la main part du jour même — ses compteurs de retrait ne doivent
             rien à un passé qu'il n'a pas. Rien n'est écrit si rien ne
             change, pour ne pas créer de contrat vide. */
          const nextKey = program && brand ? programKey(brand, program.id) : storedProgramKey;
          const becameFunded = type === "funded" && initialType !== "funded" && !contract?.fundedAt;
          if (nextKey !== storedProgramKey || becameFunded) {
            setContractStore((prev) => withContract(normalizeStore(prev), account.id, {
              program: nextKey,
              ...(becameFunded ? { fundedAt: getLocalDateString(new Date()) } : {}),
            }));
          }
        }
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

  /* L'aperçu suit la saisie : ce qu'on tape est ce qu'on verra dans la liste.
     Pour un compte de prop firm, il ajoute ce que le programme impose — la
     raison d'être du choix du programme. */
  const typeLabel = typeOptions.find((o) => o.id === type)?.label || type;
  const effectivePlatform = linkedFirm ? (linkedFirm.platform || "") : platform;
  const previewLogo = (linkedFirm && firmLogo(linkedFirm)) || resolvePlatformIcon(effectivePlatform) || null;
  const previewName = name.trim() || t("accountModal.namePh");
  const previewSize = isProp ? (shownSize ? String(shownSize).toUpperCase() : null) : (balance || null);
  const rulesPhase = type === FAILED_TYPE ? (contract?.failedFrom || "eval") : type;
  const rules = program && sizeInProgram ? programPhase(program, sizeInProgram, rulesPhase) : null;
  const money = (n) => `${getCurrencySymbol()}${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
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
      {isProp && (
        <PreviewLine label={t("accountModal.firm")}>
          {linkedFirm ? linkedFirm.name : t("accountModal.noFirm")}
        </PreviewLine>
      )}
      {isProp && catalog && (
        <PreviewLine label={t("propRules.program")}>
          {program ? program.name : <span style={{ color: T.textMut, fontWeight: 400 }}>{t("propRules.noProgram")}</span>}
        </PreviewLine>
      )}
      {rules?.target != null && <PreviewLine label={t("propRules.target")}>{money(rules.target)}</PreviewLine>}
      {rules?.maxDD != null && <PreviewLine label={t("propRules.maxDD")}>{money(rules.maxDD)}</PreviewLine>}
      {rules && rules.dailyLoss !== undefined && (
        <PreviewLine label={t("propRules.dailyLoss")}>
          {rules.dailyLoss === null ? t("propRules.none") : money(rules.dailyLoss)}
        </PreviewLine>
      )}
      <PreviewLine label={t("accountModal.platform")}>
        {effectivePlatform ? platformName(effectivePlatform) : t("firms.noPlatform")}
      </PreviewLine>
    </>
  );

  return (
    <PreviewSheet
      title={isEdit ? t("accountModal.editTitle") : t("accountModal.createTitle")}
      subtitle={isEdit
        ? (isProp ? t("accountModal.editPropSub") : t("accountModal.editPersonalSub"))
        : t("accountModal.createSub")}
      onClose={onClose}
      preview={preview}
      footer={
        <>
          {/* Le destructif en texte rouge, à l'opposé des deux autres : il se
              trouve sans rivaliser avec l'enregistrement. */}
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

      {isProp ? (
        <>
          {/* La phase et la taille d'abord, juste sous le nom : c'est ce qu'on
              lit du compte partout ailleurs (« Financé · 50K »). La firme et le
              programme, qui changent rarement, viennent ensuite. */}
          <Field label={t("propRules.phase")}>
            <PillGroup ariaLabel={t("propRules.phase")} value={type} onChange={setType} options={typeOptions} />
          </Field>

          <Field
            label={t("accountModal.size")}
            hint={program && !sizeInProgram ? t("propRules.sizeMissing") : undefined}
          >
            <SizePicker value={shownSize} onChange={setSize} sizes={sizes} />
          </Field>

          {/* La firme d'un compte rattaché se lit, elle ne se choisit pas. Seul
              un compte d'avant les firmes, qui n'en a aucune, peut en prendre
              une — parmi celles que l'utilisateur a déjà. */}
          {linkedFirm && account?.firm_id ? (
            <Field label={t("accountModal.firm")} hint={t("accountModal.firmLockedHint")}>
              <LockedValue icon={firmLogo(linkedFirm)}>{linkedFirm.name}</LockedValue>
            </Field>
          ) : (
            <Field label={t("accountModal.firm")} hint={t("accountModal.firmAttachHint")}>
              <SearchableSelect
                value={firmId}
                onChange={(id) => { setFirmId(id); programTouched.current = true; setProgramId(""); }}
                options={[
                  { id: "", label: t("accountModal.noFirm") },
                  ...firms.map((f) => ({ id: f.id, label: f.name, iconUrl: firmLogo(f) || undefined })),
                ]}
                searchable={firms.length > 6}
                searchPlaceholder={t("firms.searchFirm")}
                placeholder={t("accountModal.noFirm")}
              />
            </Field>
          )}

          {catalog && (
            <Field label={t("propRules.program")} hint={t("propRules.pickHint")}>
              <SearchableSelect
                value={programId}
                onChange={pickProgram}
                options={[
                  { id: "", label: t("propRules.noProgram") },
                  ...catalog.programs.map((p) => ({ id: p.id, label: p.name })),
                ]}
                searchable={catalog.programs.length > 8}
                placeholder={t("propRules.noProgram")}
              />
            </Field>
          )}

        </>
      ) : (
        <>
          <Field label={t("accountModal.type")}>
            <PillGroup ariaLabel={t("accountModal.type")} value={type} onChange={setType} options={typeOptions} />
          </Field>

          <Field label={t("accountModal.balance")}>
            <TextInput type="number" value={balance} onChange={setBalance} placeholder="10000" min="0" step="any" />
          </Field>

          <Field label={t("accountModal.platform")} hint={t("accountModal.platformHint")}>
            <SearchableSelect
              value={platform}
              onChange={setPlatform}
              options={[{ id: "", label: t("firms.noPlatform") }, ...platformOptions(null)]}
              searchPlaceholder={t("firms.searchPlatform")}
              placeholder={t("firms.noPlatform")}
            />
          </Field>
        </>
      )}
    </PreviewSheet>
  );
}

/** Types d'un compte de prop firm — tout le reste est personnel. */
const PROP_TYPES = ["eval", "funded", FAILED_TYPE];

/**
 * Une valeur imposée, montrée dans la forme d'un champ mais verrouillée : on
 * la lit au même endroit qu'à la saisie, avec le cadenas qui dit pourquoi on
 * ne peut pas la changer.
 */
function LockedValue({ icon, children }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      padding: "10px 14px", minHeight: 40, borderRadius: "var(--radius-field)",
      background: FIELD_BG, ...TYPE.body, color: T.textSub,
    }}>
      {icon && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" width={16} height={16} style={{ borderRadius: 4, objectFit: "contain", flexShrink: 0 }} />
      )}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{children}</span>
      <Lock size={13} strokeWidth={1.75} style={{ marginLeft: "auto", flexShrink: 0, color: T.textMut }} />
    </div>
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
