"use client";

/* ============================================================================
   Champs, formulaires et modales — briques de la nouvelle direction artistique.

   La référence est la modale « Nouvelle séance » (SessionForm, SportPage) :
   c'est elle qui fixe le langage, tout le reste s'aligne dessus.

   Ce que dit cette référence, et qui ne va pas de soi :

   • La modale est une FENÊTRE, pas un écran de blocage. Voile transparent —
     aucun assombrissement —, ombre de couche flottante pour tout détachement,
     et on l'attrape par son en-tête pour la déplacer où l'on veut. On garde
     donc sous les yeux le contexte qu'on est en train de modifier.
   • L'en-tête ne porte PAS de titre. Une poignée centrée, les actions d'icône
     à droite, rien d'autre. Le titre était une ligne de chrome de plus à lire
     avant d'arriver au formulaire — le bouton qui a ouvert la fenêtre a déjà
     dit ce qu'elle fait.
   • Un champ est une PILULE en aplat (rayon 999, `FIELD_BG`), pas un rectangle
     cerné. Sur un formulaire de dix champs, dix contours faisaient dix
     rectangles à lire avant d'atteindre le contenu.
   • Les boutons sont des pilules pleines : `FIELD_BG` en secondaire, encre
     pleine en primaire. Jamais de contour.

   L'aplat est exprimé en TRANSPARENCE d'encre (color-mix sur la couleur de
   texte) et non en gris opaque : il s'inverse tout seul en thème sombre, sans
   valeur dédiée à maintenir.
   ========================================================================== */

import React from "react";
import ReactDOM from "react-dom";
import { Check, X } from "lucide-react";
import { T, FIELD_BG, HAIRLINE } from "@/lib/ui/tokens";
import { BTN } from "@/lib/ui/buttons";
import { luminance } from "@/lib/ui/color";
import { backdropDismiss } from "@/lib/hooks/useBackdropDismiss";
import { useEscapeDismiss } from "@/lib/hooks/useEscapeDismiss";
import { useModalExit } from "@/lib/hooks/useModalExit";
import { useScrollEdges, scrollEdgeShadow } from "@/lib/hooks/useScrollEdges";


/* ── Contrôles ───────────────────────────────────────────────────────────── */

/**
 * Champ de saisie sur une ligne : pilule en aplat.
 *
 * `minWidth: 0` et `boxSizing` sont là pour de bonnes raisons : sans le
 * premier, un champ dans une grille refuse de descendre sous sa largeur
 * intrinsèque et fait déborder la ligne ; sans le second, le padding s'ajoute
 * au `width: 100%`.
 */
/** @type {import("react").CSSProperties} */
const FIELD_BASE = {
  width: "100%",
  minWidth: 0,
  boxSizing: "border-box",
  color: T.text,
  fontFamily: "inherit",
  outline: "none",
};

/* Un champ SOULIGNÉ : ni fond ni cadre, une ligne fine dessous qui passe à
   l'accent au focus. Retenu parmi quatre dessins comparés (liseré fin, ligne
   de réglage, aplat gris) : c'est le plus léger, celui où la valeur saisie
   tient le premier plan au lieu de la boîte qui la contient. */
export const FIELD = { ...FIELD_BASE, padding: "8px 0", minHeight: 36, borderRadius: 0, border: "none", borderBottom: `1px solid ${T.border}`, background: "transparent", fontSize: 14 };

/**
 * Zone d'écriture. Rayon 14 et non 999 : une pilule haute de cent pixels n'est
 * plus une pilule, ses extrémités deviennent deux demi-cercles absurdes.
 * Aplat plus dilué aussi — la même valeur d'encre, étalée sur cette hauteur,
 * ne se lit plus comme un creux mais comme un pavé gris.
 */
/** @type {import("react").CSSProperties} */
export const FIELD_AREA = {
  ...FIELD,
  /* La zone multiligne est la seule à garder un BLOC : souligné comme un
     champ d'une ligne, un pavé de cent pixels sans bord ne se distinguait
     plus du fond — on ne voyait ni où écrire, ni jusqu'où. Un filet clair
     tout autour, sur le blanc : un aplat gris, même très dilué, se lisait
     comme un pavé sombre sur cette hauteur. */
  border: `1px solid ${HAIRLINE}`,
  borderRadius: 12,
  background: T.white,
  minHeight: 92,
  padding: "12px 14px",
  lineHeight: 1.45,
  resize: "vertical",
};

/** Variante compacte, pour les lignes de tableau et les barres d'outils. */
/** @type {import("react").CSSProperties} */
export const FIELD_SM = { ...FIELD, padding: "6px 0", minHeight: 32, fontSize: 12 };

/**
 * Anneau de focus. Sans cadre au repos, c'est lui qui dit « c'est ici que ça
 * écrit » — il ne peut donc pas être décoratif. Posé en `box-shadow` pour ne
 * pas déplacer la mise en page d'un pixel à la prise de focus.
 */
/* Aucun signal de focus sur les champs, à la demande du propriétaire : ni
   anneau, ni trait coloré, ni ligne qui fonce — un champ qu'on remplit ne
   change pas d'aspect. Le curseur qui clignote dit déjà où l'on écrit. La
   constante reste exportée (« none ») : des pages la posent en `box-shadow`
   au focus, elles n'ont rien à changer. */
export const FIELD_FOCUS_RING = "none";

/* Idem pour la zone multiligne. */
export const AREA_FOCUS_RING = "none";

function focusHandlers(onFocus, onBlur, ring = FIELD_FOCUS_RING) {
  return {
    onFocus: (e) => { e.currentTarget.style.boxShadow = ring; onFocus?.(e); },
    onBlur: (e) => { e.currentTarget.style.boxShadow = "none"; onBlur?.(e); },
  };
}

/** @param {{ style?: import("react").CSSProperties, onFocus?: Function, onBlur?: Function, compact?: boolean } & Record<string, any>} props */
export function Input({ style = undefined, onFocus = undefined, onBlur = undefined, compact = false, ...rest }) {
  return (
    <input
      {...focusHandlers(onFocus, onBlur)}
      style={{ ...(compact ? FIELD_SM : FIELD), ...style }}
      {...rest}
    />
  );
}

/**
 * Zone de saisie multiligne.
 *
 * Elle transmet sa `ref` : certaines saisies ont besoin de l'élément lui-même,
 * pas seulement de sa valeur — poser un trou autour de la sélection courante
 * (éditeur de cartes), replacer le curseur après une insertion. Sans
 * transmission, ces gestes obligeraient à redéfinir un champ en local, ce que la
 * charte interdit.
 */
/** @param {{ style?: import("react").CSSProperties, onFocus?: Function, onBlur?: Function } & Record<string, any>} props */
export const Textarea = React.forwardRef(function Textarea(
  { style = undefined, onFocus = undefined, onBlur = undefined, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      {...focusHandlers(onFocus, onBlur, AREA_FOCUS_RING)}
      style={{ ...FIELD_AREA, ...style }}
      {...rest}
    />
  );
});

/** @param {{ style?: import("react").CSSProperties, onFocus?: Function, onBlur?: Function, children?: import("react").ReactNode } & Record<string, any>} props */
export function Select({ style = undefined, onFocus = undefined, onBlur = undefined, children = undefined, ...rest }) {
  return (
    <select
      {...focusHandlers(onFocus, onBlur)}
      style={{ ...FIELD, cursor: "pointer", ...style }}
      {...rest}
    >
      {children}
    </select>
  );
}

/* ── Boutons ─────────────────────────────────────────────────────────────── */

/**
 * Bouton d'action : pilule pleine, jamais de contour.
 *
 * Un bouton désactivé retombe sur l'aplat plutôt que de se contenter d'une
 * opacité : un bouton primaire à 50 % reste plus visible que les actions
 * réellement disponibles autour de lui.
 */
/* Le principal en pilule NOIRE (l'encre), tout le reste en TEXTE : avec des champs
   sans cadre, des boutons secondaires pleins auraient été les seules boîtes
   de la fenêtre — plus visibles que ce qu'on remplit. */
const BUTTON_SKINS = {
  /* L'encre et non l'accent : l'accent coloré a été essayé, il tirait l'œil
     hors de la fenêtre — le noir conclut sans crier. */
  primary: { background: T.text, color: T.textInverted },
  secondary: { background: "transparent", color: T.text },
  ghost: { background: "transparent", color: T.textSub },
  danger: { background: "transparent", color: T.red },
};
const BUTTON_METRICS = { borderRadius: 999, minHeight: 36, padding: "8px 18px" };

/** @param {{ variant?: string, disabled?: boolean, compact?: boolean, style?: import("react").CSSProperties, children?: import("react").ReactNode } & Record<string, any>} props */
export function PillButton({
  variant = "secondary",
  disabled = false,
  compact = false,
  style = undefined,
  children = undefined,
  ...rest
}) {
  const skins = BUTTON_SKINS;
  const skin = disabled ? { background: FIELD_BG, color: T.textSub, boxShadow: "none" } : skins[variant];
  const metrics = { ...(compact ? BTN.sm : BTN.md), ...BUTTON_METRICS };
  return (
    <button
      disabled={disabled}
      /* Métriques : BTN (lib/ui/buttons.ts), jamais des nombres écrits ici.
         `compact` = le palier `sm`, qui a maintenant une hauteur minimale au
         lieu de zéro : sans elle, un bouton compact portant une icône était
         plus haut que son voisin qui n'en porte pas. */
      style={{
        minHeight: metrics.minHeight,
        padding: metrics.padding,
        borderRadius: metrics.borderRadius,
        border: "none",
        fontSize: metrics.fontSize,
        fontWeight: metrics.fontWeight,
        fontFamily: "inherit",
        cursor: disabled ? "not-allowed" : "pointer",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: metrics.gap,
        whiteSpace: "nowrap",
        transition: "var(--tr-ui)",
        ...skin,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Bouton d'icône rond de l'en-tête d'une modale (fermer, supprimer).
 *
 * Sans fond au repos : dans un en-tête qui ne porte rien d'autre, un aplat
 * permanent ferait de la fermeture l'élément le plus visible de la fenêtre.
 */
/** @param {{ tone?: string, style?: import("react").CSSProperties, children?: import("react").ReactNode } & Record<string, any>} props */
export function IconButton({ tone = "neutral", style = undefined, children = undefined, ...rest }) {
  const hover = tone === "danger"
    ? { bg: T.redBg, fg: T.red }
    : { bg: FIELD_BG, fg: T.text };
  return (
    <button
      type="button"
      style={{
        width: 28, height: 28, borderRadius: "50%", border: "none",
        background: "transparent", color: T.textSub, cursor: "pointer",
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        transition: "var(--tr-ui)", flexShrink: 0,
        ...style,
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = hover.bg; e.currentTarget.style.color = hover.fg; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textSub; }}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Case à cocher de l'app : carré au trait dilué au repos, aplat plein coché.
 *
 * Elle remplace `<input type="checkbox">` partout où la ligne entière est
 * cliquable : la case native ne suit ni le rayon ni l'encre de la DA, et son
 * `accentColor` ne dit rien du glyphe posé dessus.
 *
 * `color` attend de préférence un HEX — les principales de la charte sont
 * claires (Owl rend 2,09:1 sur blanc), une coche blanche y disparaîtrait. Le
 * glyphe est donc calculé à partir de la luminance de l'aplat, seuil 0,45,
 * comme les autres coches sur couleur de l'app. Une valeur non hexadécimale
 * (une `var()`) retombe sur l'encre claire, le repli le moins risqué.
 *
 * `partial` sert aux têtes de groupe dont seule une partie des lignes est
 * cochée : un tiret, pas une coche.
 */
/** @param {{ on?: boolean, partial?: boolean, color?: string, size?: number }} props */
export function CheckBox({ on = false, partial = false, color = T.text, size = 16 }) {
  const filled = on || partial;
  const glyph = luminance(color) > 0.45 ? T.text : T.onSolid;
  return (
    <span
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: "var(--radius-field)", flexShrink: 0,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        border: `1.5px solid ${filled ? color : HAIRLINE}`,
        background: filled ? color : "transparent",
        transition: "var(--tr-ui)",
      }}
    >
      {on && <Check size={size - 4} strokeWidth={3} color={glyph} />}
      {!on && partial && (
        <span style={{ width: size - 7, height: 1.5, borderRadius: 1, background: glyph }} />
      )}
    </span>
  );
}

/**
 * Pastille à cocher — la case à cocher de l'app quand les choix se listent à
 * plat : type d'entrée d'un trade, liquidité ciblée, règles d'une stratégie,
 * comptes visés par un import.
 *
 * Elle vient de la page Trades, où trois listes affichaient trois copies du même
 * bloc de 25 lignes. Elle vit ici depuis qu'une quatrième surface l'emploie :
 * une pastille à cocher recopiée est une pastille qui finit par diverger.
 *
 * Ce qui la distingue d'un `PillButton` qu'on colorerait : la CASE reste
 * visible dans les deux états. Sur une rangée de dix choix indépendants, un
 * aplat plein ou vide ne dit pas s'il s'agit d'une sélection unique ou
 * multiple ; une case cochée, oui.
 *
 * `color` vient des DONNÉES (couleur d'un tag) : c'est un hex, la concaténation
 * d'un canal alpha y est permise. Les tokens `T`, eux, sont des `var(…)` et ne
 * se concatènent jamais. Omettre `color` donne la variante en encre, la seule
 * qui convienne là où la couleur ne porterait aucune information.
 */
/** @param {{ label: import("react").ReactNode, color?: string, checked?: boolean, onClick?: Function, title?: string }} props */
export function CheckChip({ label, color = undefined, checked = false, onClick = undefined, title = undefined }) {
  const ink = checked ? (color || T.text) : T.textSub;
  /* Coche toujours blanche. L'ancien seuil de luminance (0,45) faisait basculer
     le vert Owl (0,453) seul en noir : une puce sur cinq dépareillée, pour un
     gain de contraste nul à l'œil. Aucun appelant ne passe de jaune, la seule
     teinte où le blanc décrocherait vraiment. */
  const glyph = T.onSolid;
  return (
    <button
      type="button" role="checkbox" aria-checked={checked}
      aria-label={typeof label === "string" ? label : undefined}
      title={title}
      onClick={onClick}
      style={{
        minHeight: 34, maxWidth: "100%",
        display: "inline-flex", alignItems: "center", gap: 7,
        padding: "6px 12px 6px 9px", borderRadius: 999, border: "none",
        background: checked && color ? `${color}1F` : FIELD_BG,
        cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        transition: "background var(--dur-fast) var(--ease-out)",
      }}
    >
      <span style={{
        width: 15, height: 15, borderRadius: 5, flexShrink: 0,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: checked ? ink : T.white,
        boxShadow: checked ? "none" : `inset 0 0 0 1.5px ${HAIRLINE}`,
        transition: "background var(--dur-fast) var(--ease-out)",
      }}>
        {checked && <Check size={11} strokeWidth={3} color={glyph} />}
      </span>
      <span style={{
        fontSize: 12, fontWeight: 500, color: ink,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {label}
      </span>
    </button>
  );
}

/* ── Étiquetage ──────────────────────────────────────────────────────────── */

/** Libellé d'un champ : 12 px atténué, jamais de capitales espacées. */
/** @param {{ children?: import("react").ReactNode, style?: import("react").CSSProperties }} props */
/**
 * Durée en heures + minutes.
 *
 * Deux petits champs plutôt qu'un nombre de minutes : « 8 h 00 » se lit, « 480 »
 * se calcule. Les deux moitiés éditent la MÊME valeur — passer 90 min à 2 h ne
 * demande donc pas de vider les minutes d'abord.
 */
export function DurationField({ minutes, onChange, max = 16 * 60, step = 5 }) {
  const total = Math.min(max, Math.max(0, Math.round(Number(minutes) || 0)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const emit = (nh, nm) => onChange(Math.min(max, Math.max(0, nh * 60 + nm)));
  const box = { ...FIELD_SM, width: 58, textAlign: "center", padding: "6px 8px" };
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <input type="number" min={0} max={Math.floor(max / 60)} value={h} aria-label="Heures"
        onChange={(e) => emit(num(e.target.value), m)} style={box} />
      <span style={{ fontSize: 12, color: T.textMut }}>h</span>
      <input type="number" min={0} max={59} step={step} value={m} aria-label="Minutes"
        onChange={(e) => emit(h, Math.min(59, num(e.target.value)))} style={box} />
      <span style={{ fontSize: 12, color: T.textMut }}>min</span>
    </span>
  );
}

export function Label({ children, style = undefined }) {
  /* Petites capitales grises : au-dessus d'un champ sans cadre, c'est le
     libellé qui dit où commence le champ — en casse normale, il se
     confondait avec la valeur saisie juste dessous. */
  const look = { fontSize: 10, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: T.textMut };
  return (
    <div style={{ ...look, ...style }}>
      {children}
    </div>
  );
}

/**
 * Champ étiqueté : libellé 12 px atténué au-dessus, contrôle en dessous.
 *
 * Le libellé est en minuscules atténuées et non en capitales espacées : les
 * capitales se lisent moins vite et, répétées sur douze champs, elles crient
 * plus fort que les valeurs qu'elles annoncent.
 */
/** @param {{ label?: import("react").ReactNode, hint?: import("react").ReactNode, error?: import("react").ReactNode, required?: boolean, children?: import("react").ReactNode, style?: import("react").CSSProperties }} props */
export function Field({ label, hint = undefined, error = undefined, required = false, children = undefined, style = undefined }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, ...style }}>
      {label && (
        <Label>
          {label}
          {required && <span style={{ color: T.red, marginLeft: 3 }} aria-hidden="true">*</span>}
        </Label>
      )}
      {children}
      {/* L'erreur remplace l'aide : afficher les deux ferait lire deux fois. */}
      {error
        ? <div role="alert" style={{ fontSize: 11, color: T.red, lineHeight: 1.5 }}>{error}</div>
        : hint ? <div style={{ fontSize: 11, color: T.textMut, lineHeight: 1.5 }}>{hint}</div> : null}
    </div>
  );
}

/** Grille de champs : N colonnes en large, une seule dès que c'est étroit
 *  (le repli est dans globals.css, sur `.tao-field-grid`). */
/** @param {{ columns?: number, gap?: number, children?: import("react").ReactNode, style?: import("react").CSSProperties }} props */
export function FieldGrid({ columns = 2, gap = 14, children = undefined, style = undefined }) {
  return (
    <div
      className="tao-field-grid"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Bloc groupé dans une modale (panneau de choix, encart d'options) : un aplat
 * arrondi, sans contour. C'est le seul niveau d'imbrication autorisé — au-delà,
 * on empile des cadres.
 */
export function FieldGroup({ children = undefined, style = undefined }) {
  return (
    <div style={{ background: FIELD_BG, border: "none", borderRadius: 12, padding: 12, ...style }}>
      {children}
    </div>
  );
}

/* ── Zone défilante ──────────────────────────────────────────────────────── */

/**
 * Zone qui défile, avec ses ombres de bord.
 *
 * Autonome exprès : elle porte sa propre ref et son propre hook. Les dialogues
 * écrits à la main vivent au milieu de composants de page de deux mille lignes,
 * où glisser un `useRef` au bon endroit est laborieux et fragile. Ici le
 * remplacement se fait sur place, une balise contre une balise.
 */
/** @param {{ style?: import("react").CSSProperties, className?: string, children?: import("react").ReactNode } & Record<string, any>} props */
export function ScrollArea({ style = undefined, className = undefined, children = undefined, ...rest }) {
  const ref = React.useRef(null);
  const edges = useScrollEdges(ref);
  return (
    <div
      ref={ref}
      className={["scroll-thin", className].filter(Boolean).join(" ")}
      style={{
        overflowY: "auto",
        minHeight: 0,
        boxShadow: scrollEdgeShadow(edges),
        transition: "box-shadow var(--dur-fast) var(--ease-out)",
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

/* ── Modale ──────────────────────────────────────────────────────────────── */

/**
 * Déplacement de la fenêtre à la souris, par son en-tête.
 *
 * Souris seule, volontairement : sur un écran tactile la modale occupe déjà
 * presque toute la largeur — il n'y a nulle part où la déplacer — et le geste
 * entrerait en concurrence avec le défilement du formulaire.
 */
function useWindowDrag() {
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const [dragging, setDragging] = React.useState(false);
  const ref = React.useRef(null);

  const onMouseDown = React.useCallback((e) => {
    // Un clic sur une action de l'en-tête n'est pas une prise de fenêtre.
    if (e.target.closest("button")) return;
    e.preventDefault();
    setDragging(true);
    ref.current = { x: pos.x, y: pos.y, startX: e.clientX, startY: e.clientY };
    const onMove = (ev) => {
      const d = ref.current;
      if (!d) return;
      setPos({ x: d.x + (ev.clientX - d.startX), y: d.y + (ev.clientY - d.startY) });
    };
    const onUp = () => {
      ref.current = null;
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [pos.x, pos.y]);

  return { pos, dragging, onMouseDown };
}

/**
 * Modale de la DA — calquée sur « Nouvelle séance ».
 *
 * Structure : poignée + actions d'icône en haut, corps défilant, pied
 * d'actions en pilules. Aucun titre dans le chrome.
 *
 * @param title     lu par les lecteurs d'écran uniquement, jamais affiché — le
 *                  chrome n'a pas de barre de titre, mais un dialogue sans nom
 *                  accessible est inutilisable au lecteur d'écran.
 * @param draggable faux pour une fenêtre qui n'a nulle part où aller.
 * @param scrim     vrai pour assombrir le fond. Réservé aux décisions
 *                  irréversibles, où voir le contexte importe moins que
 *                  comprendre qu'on doit répondre.
 * @param onDelete  ajoute l'action de suppression à gauche de la fermeture.
 */
/** @param {{ open?: boolean, title?: string, onClose?: Function, onDelete?: Function, deleteLabel?: string, children?: import("react").ReactNode, footer?: import("react").ReactNode, width?: number, maxHeight?: string, draggable?: boolean, scrim?: boolean, style?: import("react").CSSProperties, bodyStyle?: import("react").CSSProperties }} props */
export function Modal({
  open = true,
  title = undefined,
  onClose = undefined,
  onDelete = undefined,
  deleteLabel = "Supprimer",
  children = undefined,
  footer = undefined,
  width = 560,
  maxHeight = "min(88vh, 820px)",
  draggable = true,
  scrim = false,
  bodyStyle = undefined,
  preview = undefined,
}) {
  const { pos, dragging, onMouseDown } = useWindowDrag();
  const { closing, requestClose } = useModalExit(onClose, 160);

  /* Échap ferme : la fenêtre n'a pas de barre de titre système pour le faire.
     Par la pile partagée, et non par un écouteur à soi : un menu ouvert dans la
     fenêtre doit se refermer seul au premier appui, sans emporter la fenêtre
     — et le travail en cours avec elle. */
  useEscapeDismiss(requestClose, open);

  if (!open || typeof document === "undefined") return null;

  const moved = pos.x !== 0 || pos.y !== 0;

  /* ── La FICHE ──────────────────────────────────────────────────────────
     Les fenêtres où l'on règle quelque chose s'ouvrent en fiche : une colonne
     grise à gauche qui nomme ce qu'on règle — et le montre, quand la modale
     fournit un `preview` —, les champs à droite, les actions sur toute la
     largeur en bas. Le site avait deux sortes de modales (la fenêtre à
     poignée et la fiche avec aperçu) ; il n'en garde qu'une.

     Restent en fenêtre simple : les décisions (`scrim` — confirmer une
     suppression n'a rien à prévisualiser) et les petites ou très grandes
     fenêtres, où une colonne de plus serait de trop ou à l'étroit. La fiche
     ne se déplace pas : elle a sa place, au centre. */
  const sheet = !scrim && width >= 460 && width <= 900;
  if (sheet) {
    return ReactDOM.createPortal(
      <div
        {...backdropDismiss(requestClose)}
        className={closing ? "anim-backdrop-out" : "anim-backdrop"}
        style={{
          position: "fixed", inset: 0, zIndex: 10000,
          background: "rgba(13, 13, 13, 0.32)",
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: 16, fontFamily: "var(--font-sans)",
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className={`tao-modal-card ${closing ? "anim-modal-out" : "anim-modal"}`}
          style={{
            width: `min(${width + 240}px, 100%)`, maxHeight,
            display: "flex", flexDirection: "column",
            background: T.white, borderRadius: "var(--radius-modal)",
            boxShadow: "var(--elev-overlay)", overflow: "hidden",
          }}
        >
          <div style={{ flex: 1, minHeight: 0, display: "flex", flexWrap: "wrap", overflowY: "auto" }} className="scroll-thin">
            {/* La colonne qui nomme et montre ce qu'on règle. */}
            <aside style={{
              flex: "1 1 200px", minWidth: 0, maxWidth: 320, background: FIELD_BG, padding: "28px 24px",
              display: "flex", flexDirection: "column", gap: 16,
            }}>
              {title && <div style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.2, letterSpacing: "-0.01em", color: T.text }}>{title}</div>}
              {preview}
            </aside>

            {/* Les champs, et les actions d'icône de la fenêtre au-dessus. */}
            <div style={{ flex: "2 1 360px", minWidth: 0, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 2, padding: "12px 12px 0", flexShrink: 0 }}>
                {onDelete && (
                  <IconButton tone="danger" onClick={onDelete} aria-label={deleteLabel} title={deleteLabel}>
                    <TrashGlyph />
                  </IconButton>
                )}
                {onClose && (
                  <IconButton onClick={requestClose} aria-label="Fermer">
                    <X size={16} strokeWidth={1.9} />
                  </IconButton>
                )}
              </div>
              <div style={{ padding: "4px 24px 20px", display: "flex", flexDirection: "column", gap: 14, ...bodyStyle }}>
                {children}
              </div>
            </div>
          </div>

          {footer && (
            <div style={{
              flexShrink: 0, padding: "12px 24px", borderTop: `1px solid ${HAIRLINE}`,
              display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap",
            }}>
              {footer}
            </div>
          )}
        </div>
      </div>,
      document.body,
    );
  }

  return ReactDOM.createPortal(
    <div
      {...backdropDismiss(requestClose)}
      className={closing ? "anim-backdrop-out" : "anim-backdrop"}
      data-scrim={scrim ? "" : undefined}
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        /* Voile transparent : la modale est une fenêtre posée sur le travail en
           cours, pas un écran qui l'efface. L'extérieur reste cliquable pour
           fermer, mais on continue de voir ce qu'on modifie — ce qui est tout
           l'intérêt de pouvoir déplacer la fenêtre pour lire dessous. */
        background: scrim ? "rgba(13, 13, 13, 0.42)" : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16,
        fontFamily: "var(--font-sans)",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        /* Une fois la fenêtre déplacée, plus d'animation : elle vit dans le même
           `transform` que la position, et l'animation l'écraserait — la fenêtre
           sauterait au centre le temps de jouer. */
        className={`tao-modal-card ${moved ? "" : (closing ? "anim-modal-out" : "anim-modal")}`}
        style={{
          width: `min(${width}px, 100%)`,
          maxHeight,
          display: "flex", flexDirection: "column",
          background: T.white,
          border: "none",
          borderRadius: "var(--radius-modal)",
          boxShadow: "var(--elev-overlay)",
          overflow: "hidden",
          transform: moved ? `translate(${pos.x}px, ${pos.y}px)` : undefined,
        }}
      >
        {/* En-tête : une poignée, des actions. Pas de titre. */}
        <div
          onMouseDown={draggable ? onMouseDown : undefined}
          style={{
            position: "relative",
            padding: "8px 12px",
            display: "flex", alignItems: "center", gap: 10,
            cursor: draggable ? "move" : "default",
            userSelect: "none",
            flexShrink: 0,
          }}
        >
          {draggable && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute", left: "50%", top: 7, transform: "translateX(-50%)",
                width: 40, height: 4, borderRadius: 999,
                background: dragging ? T.textSub : T.border,
                transition: "background-color 120ms ease",
              }}
            />
          )}
          {onDelete && (
            <IconButton
              tone="danger"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onDelete}
              aria-label={deleteLabel}
              title={deleteLabel}
              style={{ marginLeft: "auto" }}
            >
              <TrashGlyph />
            </IconButton>
          )}
          {onClose && (
            <IconButton
              onMouseDown={(e) => e.stopPropagation()}
              onClick={requestClose}
              aria-label="Fermer"
              style={{ marginLeft: onDelete ? 0 : "auto" }}
            >
              <X size={16} strokeWidth={1.9} />
            </IconButton>
          )}
        </div>

        {/* Corps. `minHeight: 0` (via ScrollArea) : sans lui, un enfant flex
            refuse de descendre sous sa hauteur de contenu — et c'est la modale
            entière qui déborde au lieu que son corps défile. */}
        <ScrollArea style={{ flex: 1, padding: 18, display: "flex", flexDirection: "column", gap: 14, ...bodyStyle }}>
          {children}
        </ScrollArea>

        {footer && (
          <div style={{
            flexShrink: 0,
            padding: "12px 18px",
            /* Le seul filet de la fenêtre, et il est dilué : le pied porte des
               actions engageantes, il doit se détacher du contenu qu'on vient
               de remplir. Partout ailleurs, l'espace suffit. */
            borderTop: `1px solid ${HAIRLINE}`,
            display: "flex", alignItems: "center", justifyContent: "flex-end",
            gap: 8, flexWrap: "wrap",
          }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ── Aperçu d'une fiche ──────────────────────────────────────────────────── */

/**
 * Une ligne de l'aperçu (colonne gauche d'une fiche) : intitulé en petites
 * capitales grises, valeur dessous. Toutes les fiches du site composent leur
 * aperçu avec elle — l'aperçu d'un compte, d'un objectif, d'un set se lisent
 * ainsi de la même façon.
 */
/** @param {{ label: import("react").ReactNode, children?: import("react").ReactNode }} props */
export function PreviewLine({ label, children = undefined }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 10, fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.04em", color: T.textMut }}>{label}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, fontSize: 13, fontWeight: 500, color: T.text, overflowWrap: "anywhere" }}>
        {children}
      </span>
    </div>
  );
}

/** Le filet qui sépare l'en-tête d'un aperçu de ses lignes. */
export function PreviewRule() {
  return <div aria-hidden="true" style={{ height: 1, background: HAIRLINE, flexShrink: 0 }} />;
}

/* Corbeille dessinée à la main : importer `Trash2` ici obligerait toutes les
   pages qui n'affichent jamais l'action de suppression à embarquer l'icône. */
function TrashGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}
