"use client";

/**
 * Budget — le plan qu'on se donne. Le budget TYPE, et rien d'autre.
 *
 * Plusieurs plans nommés de répartition du revenu mensuel, saisis à la main.
 *
 * La page a un temps porté aussi le mois RÉEL, lu sur les relevés : le flux en
 * diagramme, sa répartition en anneau et les trois chiffres du mois. C'est
 * reparti. Le réalisé se lit sur la page Cashflow, qui le dit mieux parce
 * qu'elle le DÉPLIE (opérations d'un poste, enseignes, relevé) là où ce bloc ne
 * pouvait que le résumer ; le tenir aux deux endroits demandait de garder deux
 * mises en page d'accord sur la même matière.
 *
 * Ce qui reste ici ne dépend donc d'AUCUN compte bancaire : la page s'ouvre et
 * s'utilise sans banque connectée, et rien n'y attend de relevé.
 *
 * La persistance du plan n'a pas bougé (même store, mêmes clés) : un plan saisi
 * du temps où cette page vivait sous la page Cashflow se retrouve tel quel.
 *
 * Pour chaque plan : un revenu mensuel, puis des catégories qui ont chacune
 * l'un de DEUX modes (voir `pctOf` / `amountOf`) :
 *   — part en % du revenu (défaut) : le montant suit le revenu ;
 *   — montant figé : la somme ne bouge plus quand le revenu change, et c'est la
 *     part en % qui se recalcule.
 * Ce choix est MANUEL, ligne par ligne (le cadenas) : c'est l'utilisateur qui
 * sait quelles catégories correspondent à une dépense réelle. La page le dit
 * dans le tableau lui-même — la colonne du cadenas est nommée, chaque cadenas
 * porte son infobulle, et le champ qui ne fait pas foi s'efface (voir
 * `AmountInput`) ; le paragraphe d'aide qui reprenait tout ça sous le tableau a
 * été retiré.
 * Le « Reste » non alloué se calcule tout seul ; au-delà de 100 %, la barre se
 * normalise sur le total pour rester lisible et le dépassement est annoncé.
 *
 * Persistance : `useCloudState` — localStorage immédiat, Supabase debouncé. Le
 * plan actif fait partie du même store : il suit donc l'utilisateur d'un
 * appareil à l'autre, comme le reste de ses préférences dans cette app.
 *
 * Le revenu du plan se SAISIT, alors même que le bloc du dessus connaît les
 * salaires réels du mois. C'est voulu : un plan se fait sur ce qu'on gagne
 * d'habitude, pas sur ce qui vient de tomber — un mois à treizième mois
 * gonflerait tout le plan sans qu'on l'ait demandé. Le chiffre encaissé est
 * juste au-dessus, à recopier si c'est bien celui qu'on veut.
 */

import React from "react";
import { Copy, Lock, Plus, RotateCcw, Trash2, Unlock, X } from "lucide-react";
import { T, HAIRLINE, FIELD_BG, FIELD_BG_SOFT } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { dotRing } from "@/lib/ui/color";
import { HUE, PALETTE, PALETTE_DARK, GREY } from "@/lib/ui/palette";
import { t, useLang } from "@/lib/i18n";
import { AllocationChart, CARD, PeriodPills } from "@/components/ui/da";
import { PillButton } from "@/components/ui/form";
import Popover from "@/components/ui/Popover";
import { fmt } from "@/lib/ui/format";
import { getCurrencySymbol } from "@/lib/userPrefs";
import { useCloudState } from "@/lib/hooks/useCloudState";
import { useFirstLoad } from "@/lib/hooks/useFirstLoad";
import { PageSkeleton } from "@/components/ui/Skeleton";
import {
  BUDGET_CLOUD_KEY, BUDGET_STORAGE_KEY, amountOf, pctOf,
} from "@/lib/budgetPlans";

const DEFAULT_PLAN_ID = "budget-1";
const DEFAULT_INCOME = 2000;

/* Teintes des catégories ─────────────────────────────────────────────────────
   Ce sont des couleurs d'IDENTITÉ, comme les vignettes d'instruments de da.jsx :
   elles ne passent pas par les tokens et ne bougent pas en thème sombre — deux
   catégories voisines doivent rester distinguables, ce qu'une palette recalculée
   par thème ne garantit pas.

   Les dix slots prennent d'abord les HUIT couleurs principales de la planche
   (cf. lib/ui/palette), telles quelles. Les deux derniers, une fois les huit
   épuisées, descendent sur une version sombre et sur le gris.

   Ce que ce choix coûte, sciemment : la palette d'origine tenait sa clarté
   OKLCH dans [0.48, 0.67], l'intersection des bandes admises en clair et en
   sombre, avec un contraste ≥ 3:1 sur les deux surfaces. Les principales
   sortent de cette fenêtre par le haut (le vert, le jaune, l'orange et le rose
   sont sous 2,2:1 sur blanc) : elles portent bien un secteur d'anneau, moins
   bien une pastille de légende.

   Ce qui est conservé : la séparation des voisines par la clarté autant que par
   la teinte — c'est ce qui les tient en vision deutéranope.

   L'ordre compte : il est repris tel quel par `defaultItems`, et une catégorie
   ajoutée prend la suivante.

   « Autres » est à part : c'est le slot fourre-tout, et la convention réserve le
   gris au non-catégorisé. Il ne compte pas dans la palette catégorielle.

   L'orange de l'alimentation et le brun du transport sont les DEUX teintes que la
   colonne des dépenses garde dans la bande chaude, laquelle est par ailleurs
   réservée aux entrées du cashflow (cf. l'en-tête de lib/bank/categories). Elles
   restent ici : un poste doit porter la même couleur sur les deux graphiques, et
   c'est CE tableau qui fait foi — `spendingPalette` en descend les teintes des
   postes de dépense. Les changer pour la pureté de la bande recolorerait la
   moitié de la page Dépenses sans que personne l'ait demandé. */
const CATEGORY_COLORS = [
  PALETTE_DARK.blue,   // logement     — la teinte du poste « logement »
  PALETTE.orange,      // alimentation — idem, et cf. la note sous la liste
  PALETTE.brown,       // transport    — idem
  HUE.whale,           // abonnements  — la teinte du poste, restée sur les bleus
  HUE.macaw,           // loisirs      — idem
  PALETTE.green,       // épargne
  PALETTE.red,         // shopping
  HUE.moonJelly,       // santé
  PALETTE.yellow,      // frais
  GREY.grey700,        // autres       — le slot « non catégorisé »
];

/* Point de départ : la règle 50/30/20 adaptée. L'utilisateur ajuste ensuite —
   ces valeurs ne sont qu'une amorce, pas une recommandation. */
const defaultItems = () => [
  { id: "logement", label: t("budget.cat.housing"), pct: 30, color: CATEGORY_COLORS[0] },
  { id: "alimentation", label: t("budget.cat.food"), pct: 15, color: CATEGORY_COLORS[1] },
  { id: "transport", label: t("budget.cat.transport"), pct: 8, color: CATEGORY_COLORS[2] },
  { id: "abonnements", label: t("budget.cat.subscriptions"), pct: 5, color: CATEGORY_COLORS[3] },
  { id: "loisirs", label: t("budget.cat.leisure"), pct: 10, color: CATEGORY_COLORS[4] },
  { id: "epargne", label: t("budget.cat.savings"), pct: 20, color: CATEGORY_COLORS[5] },
];

/* Identifiant FIXE pour le plan initial : l'état de départ doit être le même
   d'un rendu à l'autre, sinon le premier plan changerait d'id à chaque montage
   et la persistance en créerait un nouveau. */
const defaultStore = () => ({
  plans: [{ id: DEFAULT_PLAN_ID, name: t("budget.defaultName"), income: DEFAULT_INCOME, items: defaultItems() }],
  activeId: DEFAULT_PLAN_ID,
});

/* `pctOf` / `amountOf` viennent de lib/budgetPlans.ts : la synthèse Patrimoine
   lit le même budget et doit le calculer exactement pareil.

   Rappel de leur règle — les deux lectures d'une catégorie, selon son mode.
   `fixed` ⇒ `amount` (en devise) est la source de vérité : la somme est liée à
   une dépense réelle, elle ne doit pas suivre les variations du revenu — c'est
   la part en % qui se recalcule. Sinon `pct` fait foi, comme au départ.
   Le pourcentage dérivé n'est PAS borné à 100 : un montant figé plus grand que
   le revenu doit apparaître comme un dépassement, pas être silencieusement
   ramené à la limite. */

const newId = () =>
  (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : `plan-${Math.random().toString(36).slice(2)}`;

const FIELD = {
  height: 40,
  borderRadius: "var(--radius-field)",
  border: `1px solid ${T.border}`,
  background: T.white,
  color: T.text,
  ...TYPE.callout,
  fontWeight: 400,
  fontFamily: "inherit",
  padding: "0 10px",
  minWidth: 0,
};

/* Largeurs des colonnes chiffrées : les lignes de catégorie, la ligne « Reste »
   et l'en-tête les partagent, sinon les trois se décalent les unes des autres. */
const COL_PCT = 80;     // champ « part » + son signe %
const COL_AMOUNT = 116; // champ « montant » + le symbole de devise
const COL_BTN = 36;     // cadenas, puis suppression
const COL_DOT = 24;     // gommette de couleur — c'est un bouton, il lui faut une cible

/** Bouton d'icône d'une ligne (cadenas, suppression) : la peau vient de l'appelant. */
const ICON_BTN = {
  width: COL_BTN, height: 34, borderRadius: 999, flexShrink: 0, border: "none", cursor: "pointer",
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  transition: "background 120ms ease, color 120ms ease",
};

/** Bordure et fond d'un champ chiffré : effacés quand la valeur est dérivée. */
const fieldSkin = (solid) => ({
  border: "1px solid transparent",
  background: solid ? FIELD_BG_SOFT : "transparent",
});

/* Pas de `setPage` : la page ne renvoie plus nulle part depuis qu'elle ne lit
   plus la banque. Le routeur le passe toujours, et l'ignorer ici est sans
   conséquence — le déclarer pour ne pas s'en servir en aurait une, celle de
   laisser croire qu'il reste un lien à suivre. */
export default function BudgetPage() {
  useLang();
  const [store, setStore, budgetReady] = useCloudState(BUDGET_STORAGE_KEY, BUDGET_CLOUD_KEY, defaultStore());
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  /* Id de l'élément qui vient d'être créé : son champ prend le focus au montage,
     texte sélectionné — on tape directement le nom voulu. */
  const focusItemId = React.useRef(null);
  const focusPlanId = React.useRef(null);

  /* Le store vient de localStorage ou du cloud : il peut être d'une version
     antérieure, ou tronqué. On repart du plan par défaut plutôt que de laisser
     un `undefined` traverser tout le rendu. */
  const plans = Array.isArray(store?.plans) && store.plans.length > 0 ? store.plans : defaultStore().plans;
  const plan = plans.find((p) => p.id === store?.activeId) || plans[0];
  const items = Array.isArray(plan.items) ? plan.items : [];

  const updateActive = (fn) =>
    setStore((s) => ({ ...s, plans: s.plans.map((p) => (p.id === plan.id ? fn(p) : p)) }));

  const selectPlan = (id) => {
    setConfirmDelete(false);
    setStore((s) => ({ ...s, activeId: id }));
  };

  const addPlan = () => {
    const id = newId();
    focusPlanId.current = id;
    setConfirmDelete(false);
    setStore((s) => ({
      plans: [...s.plans, { id, name: t("budget.newPlanName"), income: DEFAULT_INCOME, items: defaultItems() }],
      activeId: id,
    }));
  };

  /* Dupliquer : repartir d'un plan existant plutôt que du 50/30/20, pour
     comparer deux variantes du même budget (avec et sans le crédit, revenu
     actuel contre revenu visé) sans ressaisir dix catégories.

     Les catégories sont recopiées une à une, avec un id NEUF chacune : le
     nouveau plan doit pouvoir être modifié sans toucher l'original, et un `map`
     d'objets partagés laisserait les deux plans sur les mêmes références.
     L'id sert de clé React pour la ligne, et le brouillon de saisie de
     `PctInput` / `AmountInput` vit dans le composant : garder l'id d'origine
     ferait suivre à la copie le champ en cours de frappe de l'original.

     Le nom est tronqué à la même longueur que le champ qui le porte, sinon un
     nom déjà long ressortirait plus long que ce que l'utilisateur peut ressaisir. */
  const duplicatePlan = () => {
    const id = newId();
    focusPlanId.current = id;
    setConfirmDelete(false);
    setStore((s) => {
      const src = s.plans.find((p) => p.id === plan.id) || plan;
      const copy = {
        id,
        name: t("budget.copyName").replace("{name}", src.name || "").slice(0, 30),
        income: src.income,
        items: (Array.isArray(src.items) ? src.items : []).map((it) => ({ ...it, id: newId() })),
      };
      /* Juste APRÈS l'original, pas en fin de liste : les deux variantes se
         lisent alors côte à côte dans le sélecteur. */
      const at = s.plans.findIndex((p) => p.id === plan.id);
      const next = [...s.plans];
      next.splice(at < 0 ? next.length : at + 1, 0, copy);
      return { ...s, plans: next, activeId: id };
    });
  };

  /* Réordonner : on glisse un onglet sur un autre et il prend sa place. Le
     dernier plan créé arrive en fin de liste ; c'est ainsi qu'on le remonte en
     tête — et la tête n'est pas qu'une question de rangement : c'est le plan
     que reprend la synthèse Patrimoine.

     Le plan glissé est retenu dans l'état plutôt que dans le `dataTransfer` :
     ce dernier n'est lisible qu'au `drop`, alors que le survol doit déjà savoir
     si la cible diffère de la source pour marquer l'emplacement. */
  const [dragPlanId, setDragPlanId] = React.useState(null);
  const [dropPlanId, setDropPlanId] = React.useState(null);

  const movePlan = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    setStore((s) => {
      const next = [...s.plans];
      const from = next.findIndex((p) => p.id === fromId);
      const to = next.findIndex((p) => p.id === toId);
      if (from < 0 || to < 0) return s;
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...s, plans: next };
    });
  };

  /** Ce qu'un onglet porte pour être glissé, et pour recevoir un autre onglet. */
  const planDnd = (id) => ({
    draggable: plans.length > 1,
    onDragStart: (e) => {
      setDragPlanId(id);
      try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); } catch { /* jsdom */ }
    },
    onDragOver: (e) => {
      if (!dragPlanId || dragPlanId === id) return;
      e.preventDefault();
      if (dropPlanId !== id) setDropPlanId(id);
    },
    onDragLeave: () => setDropPlanId((cur) => (cur === id ? null : cur)),
    onDrop: (e) => {
      e.preventDefault();
      movePlan(dragPlanId, id);
      setDragPlanId(null);
      setDropPlanId(null);
    },
    onDragEnd: () => { setDragPlanId(null); setDropPlanId(null); },
  });

  /* Repère de dépôt : un trait vertical du côté où l'onglet glissé va
     s'insérer — à gauche de la cible s'il vient de sa droite, et inversement. */
  const dropMark = (id) => {
    if (dropPlanId !== id || !dragPlanId) return null;
    const from = plans.findIndex((p) => p.id === dragPlanId);
    const to = plans.findIndex((p) => p.id === id);
    return from > to ? `inset 2px 0 0 ${T.text}` : `inset -2px 0 0 ${T.text}`;
  };

  const deletePlan = () => {
    setConfirmDelete(false);
    setStore((s) => {
      if (s.plans.length <= 1) return s;
      const next = s.plans.filter((p) => p.id !== plan.id);
      return { plans: next, activeId: next[0].id };
    });
  };

  const updateItem = (id, patch) =>
    updateActive((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));

  /* Les deux champs chiffrés désignent le mode, en plus de la valeur : saisir un
     MONTANT, c'est dire « cette catégorie coûte cette somme » — elle se fige
     donc et ne suivra plus le revenu. Saisir une PART, c'est dire « cette
     catégorie prend cette fraction du revenu » — elle redevient
     proportionnelle. Le cadenas permet de basculer sans retaper la valeur. */
  const setItemAmount = (id, amount) =>
    updateItem(id, { fixed: true, amount: Math.max(0, amount) });

  const setItemPct = (id, pct) =>
    updateItem(id, { fixed: false, amount: null, pct: Math.min(100, Math.max(0, pct)) });

  const toggleFixed = (it) =>
    updateItem(it.id, it.fixed
      ? { fixed: false, amount: null, pct: Math.round(pctOf(it, plan.income) * 10) / 10 }
      : { fixed: true, amount: Math.round(amountOf(it, plan.income)) });

  const removeItem = (id) =>
    updateActive((p) => ({ ...p, items: p.items.filter((it) => it.id !== id) }));

  const addItem = () => {
    const id = newId();
    focusItemId.current = id;
    updateActive((p) => ({
      ...p,
      items: [...p.items, { id, label: t("budget.newCategory"), pct: 5, color: CATEGORY_COLORS[p.items.length % CATEGORY_COLORS.length] }],
    }));
  };

  /* Forme du graphique de répartition — « ring » par défaut. Rangée dans le
     store du budget, à côté du plan actif : c'est une préférence d'affichage de
     CETTE donnée, et la synthèse Patrimoine, qui lit le même store, reprend donc
     la forme choisie ici sans réglage de son côté. */
  const chartKind = store?.chartKind === "bar" ? "bar" : "ring";
  const setChartKind = (kind) => setStore((s) => ({ ...(s || {}), chartKind: kind }));

  /* Le tableau suit le même ordre que la figure : la plus grosse part en
     haut. Mais une ligne ne doit pas changer de place SOUS LES DOIGTS — taper
     « 4 » puis « 40 » ferait sauter la ligne au milieu de la saisie, et le
     focus avec elle. Tant que le tableau a le focus, l'ordre est donc gelé sur
     celui du moment où on y est entré ; il se recalcule à la sortie. Une
     catégorie ajoutée pendant le gel prend la fin de la liste. */
  const [frozenOrder, setFrozenOrder] = React.useState(null);
  const byShare = (list) => [...list].sort((a, b) => pctOf(b, plan.income) - pctOf(a, plan.income));
  const rows = frozenOrder
    ? [...items].sort((a, b) => {
        const ia = frozenOrder.indexOf(a.id), ib = frozenOrder.indexOf(b.id);
        return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
      })
    : byShare(items);

  const totalPct = items.reduce((s, it) => s + pctOf(it, plan.income), 0);
  const rest = plan.income * (1 - totalPct / 100);
  const over = totalPct > 100;
  // Au-delà de 100 %, la barre se normalise sur le total : elle reste pleine et
  // les proportions restent comparables entre elles.
  const barScale = Math.max(totalPct, 100);

  /* Parts du graphique, de la plus grosse à la plus petite : l'anneau se lit
     alors depuis midi par ordre d'importance, ce que l'ordre de saisie de la
     liste ne garantissait pas. Le tableau, lui, garde l'ordre de l'utilisateur
     — c'est là qu'il range. La couleur suit la catégorie, jamais son rang. */
  const chartParts = items.map((it) => ({
    id: it.id,
    label: it.label,
    color: it.color,
    pct: pctOf(it, plan.income),
    amount: amountOf(it, plan.income),
  })).sort((a, b) => b.pct - a.pct);
  const allocated = chartParts.reduce((s, p) => s + p.amount, 0);

  if (useFirstLoad(budgetReady, BUDGET_STORAGE_KEY)) {
    return <PageSkeleton variant="stats" label={t("nav.budget")} stats={3} gap={28} toolbarLeft={[220]} toolbarRight={[96, 112, 96]} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 36, fontFamily: "var(--font-sans)" }} className="anim-1">

      {/* ═══ 1. EN-TÊTE ═══
          Même ligne que la page Comptes : le titre, et à droite ce qu'on y
          fait. « Nouveau » porte l'encre ; dupliquer, réinitialiser et
          supprimer agissent sur le plan affiché et restent en retrait. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ ...TYPE.title2, margin: 0, color: T.text }}>{t("budget.title")}</h1>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <PillButton variant="ghost" onClick={() => updateActive((p) => ({ ...p, income: DEFAULT_INCOME, items: defaultItems() }))}>
              <RotateCcw size={14} strokeWidth={1.75} /> {t("budget.reset")}
            </PillButton>
            <PillButton variant="ghost" onClick={duplicatePlan}>
              <Copy size={14} strokeWidth={1.75} /> {t("budget.duplicate")}
            </PillButton>
            {/* La suppression demande confirmation SUR PLACE : un plan entier
                disparaît, et il n'y a pas d'annulation. Le bouton reprend sa
                forme dès qu'il perd le focus. */}
            {plans.length > 1 && (
              confirmDelete ? (
                <PillButton variant="danger" onClick={deletePlan} onBlur={() => setConfirmDelete(false)} style={{ background: T.redBg }}>
                  <Trash2 size={14} strokeWidth={1.75} /> {t("budget.confirmDelete")}
                </PillButton>
              ) : (
                <PillButton variant="ghost" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} strokeWidth={1.75} /> {t("common.delete")}
                </PillButton>
              )
            )}
            <PillButton variant="primary" onClick={addPlan}>
              <Plus size={14} strokeWidth={2} /> {t("budget.newPlan")}
            </PillButton>
          </div>
        </div>
        <span style={{ ...TYPE.body, color: T.textMut, maxWidth: 620 }}>{t("budget.subtitle")}</span>
      </div>

      {/* ═══ 2. PLANS ═══
          Onglets en texte soulignés, comme les filtres de la page Comptes.
          Le plan actif porte son nom en champ éditable plutôt qu'un bouton
          « renommer » — le nom se corrige là où il se lit. Les onglets se
          glissent pour changer d'ordre (cf. `movePlan`).

          Le PREMIER plan est celui que reprend la synthèse Patrimoine. Rien ne
          le marque ici : la synthèse écrit le nom du plan qu'elle affiche, ce
          qui répond à la question au moment où elle se pose. */}
      <div role="group" aria-label={t("budget.plansAria")} style={{
        display: "flex", alignItems: "stretch", gap: 20, flexWrap: "wrap",
        boxShadow: `inset 0 -1px 0 ${HAIRLINE}`,
      }}>
        {plans.map((p) => {
          const mark = dropMark(p.id);
          const tab = {
            ...TYPE.callout, height: 36, display: "inline-flex", alignItems: "center",
            paddingInline: 4, marginInline: -4, cursor: plans.length > 1 ? "grab" : undefined,
          };
          return p.id === plan.id ? (
            <span key={p.id} {...planDnd(p.id)} style={{ ...tab, boxShadow: [`inset 0 -2px 0 ${T.text}`, mark].filter(Boolean).join(", ") }}>
              <input
                ref={(el) => {
                  if (el && p.id === focusPlanId.current) {
                    focusPlanId.current = null;
                    el.focus();
                    el.select();
                  }
                }}
                value={p.name}
                maxLength={30}
                onChange={(e) => updateActive((pl) => ({ ...pl, name: e.target.value }))}
                aria-label={t("budget.planNameAria")}
                style={{
                  ...TYPE.callout, width: `${Math.max((p.name || "").length, 4) + 1}ch`,
                  border: "none", background: "transparent", padding: 0, outline: "none",
                  color: T.text, fontFamily: "inherit",
                }}
              />
            </span>
          ) : (
            <button
              key={p.id}
              type="button"
              {...planDnd(p.id)}
              onClick={() => selectPlan(p.id)}
              style={{
                ...tab, paddingBlock: 0, border: "none", background: "transparent", color: T.textMut,
                fontFamily: "inherit", whiteSpace: "nowrap", transition: "color 120ms ease",
                cursor: plans.length > 1 ? "grab" : "pointer", boxShadow: mark || "none",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = T.text; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = T.textMut; }}
            >
              {p.name}
            </button>
          );
        })}
      </div>

      {/* ═══ 3. SYNTHÈSE ═══
          La carte de tête de la page Comptes : le chiffre qu'on SAISIT à
          gauche, en grand, et ce qu'il devient à droite, séparé par des filets.
          Le revenu est sans cadre : c'est le chiffre de tête de la page, pas un
          champ de formulaire parmi d'autres. */}
      <section
        aria-label={t("budget.income")}
        style={{ ...CARD, padding: 0, display: "flex", alignItems: "stretch", flexWrap: "wrap", minHeight: 120 }}
      >
        <label style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3, padding: "20px 24px", minWidth: 0 }}>
          <span style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{t("budget.income")}</span>
          <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              value={plan.income === 0 ? "" : plan.income}
              placeholder="2000"
              onChange={(e) => updateActive((p) => ({ ...p, income: Math.max(0, Number(e.target.value) || 0) }))}
              style={{
                ...TYPE.display, ...TABULAR, width: `${Math.max(String(plan.income || "").length, 4) + 1}ch`, maxWidth: "100%",
                padding: 0, border: "none", background: "transparent", outline: "none",
                color: T.text, fontFamily: "inherit",
              }}
            />
            <span style={{ ...TYPE.title3, color: T.textMut }}>{getCurrencySymbol()}</span>
          </span>
        </label>
        <dl style={{
          flex: "2 1 420px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          rowGap: 14, margin: 0, padding: "20px 24px", minWidth: 0,
        }}>
          {[
            { key: "allocated", label: t("budget.allocated"), value: fmt(allocated) },
            { key: "left", label: over ? t("budget.kpiOver") : t("budget.kpiLeft"), value: fmt(Math.abs(rest)) },
            { key: "share", label: t("budget.kpiShare"), value: `${Math.round(totalPct)}%` },
          ].map((k) => (
            <div key={k.key} style={{
              borderLeft: `1px solid ${HAIRLINE}`, paddingLeft: 20,
              display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3, minWidth: 0,
            }}>
              <dt style={{ ...TYPE.caption2, textTransform: "uppercase", color: T.textMut }}>{k.label}</dt>
              <dd style={{ ...TYPE.title2, ...TABULAR, margin: 0, color: over ? T.pnlNeg : T.text, whiteSpace: "nowrap" }}>{k.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ═══ 4. RÉPARTITION ET CATÉGORIES ═══
          Une seule carte, la figure au-dessus du tableau qui la règle : ce
          sont les deux faces de la même donnée, et deux cartes laissaient
          croire à deux sujets. Un filet sépare les deux temps. */}
      <section style={{ ...CARD, padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Le sélecteur règle l'affichage, il ne fait pas partie du
            graphique : il est donc posé sur la ligne du titre. Le choix vit
            dans le store du budget, donc il suit l'utilisateur d'un appareil
            à l'autre et la synthèse Patrimoine affiche la même forme. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 32 }}>
          {/* Le titre couvre la figure ET le tableau qui la règle : « Répartition »
              ne nommait que l'anneau, du temps où il avait sa carte à lui. */}
          <span style={{ ...TYPE.callout, color: T.text }}>{t("budget.distribution")}</span>
          <PeriodPills
            value={chartKind}
            onChange={setChartKind}
            options={[
              { id: "ring", label: t("budget.chartRing") },
              { id: "bar", label: t("budget.chartBar") },
            ]}
            track
          />
        </div>
        <AllocationChart
          kind={chartKind}
          parts={chartParts}
          scale={barScale}
          ariaLabel={t("budget.barAria").replace("{pct}", String(Math.round(totalPct * 10) / 10))}
          centreLabel={t("budget.allocated")}
          centreValue={allocated}
          centreTone={over ? T.pnlNeg : undefined}
          formatValue={(v) => fmt(v)}
        />

        {/* Catégories : couleur, nom, part en %, montant. Les deux champs
            chiffrés sont liés — modifier l'un recalcule l'autre. Celui qui
            fait foi dépend du mode de la ligne, indiqué par le cadenas. */}
        <div
          style={{ display: "flex", flexDirection: "column" }}
          onFocus={() => { if (!frozenOrder) setFrozenOrder(rows.map((it) => it.id)); }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFrozenOrder(null); }}
        >
          {/* En-tête de colonnes, et seul titre du tableau : un « Catégories »
              au-dessus redisait la première colonne. C'est aussi ici que la
              colonne du cadenas prend un nom — seule, l'icône ne dit pas ce
              qu'elle fige. Pas de filet au-dessus : l'écart suffit à séparer le
              tableau de la figure, et un trait en coupait la carte en deux. */}
          <div style={{
            display: "flex", alignItems: "center", gap: 10, paddingTop: 12, paddingBottom: 6,
            ...TYPE.caption2, textTransform: "uppercase", color: T.textMut,
          }}>
            <span aria-hidden="true" style={{ width: COL_DOT, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{t("budget.colCategory")}</span>
            <span style={{ width: COL_PCT, textAlign: "right", flexShrink: 0 }}>{t("budget.colShare")}</span>
            <span style={{ width: COL_AMOUNT, textAlign: "right", flexShrink: 0 }}>{t("budget.colAmount")}</span>
            <span style={{ width: COL_BTN, textAlign: "center", flexShrink: 0 }}>{t("budget.colLock")}</span>
            <span aria-hidden="true" style={{ width: COL_BTN, flexShrink: 0 }} />
          </div>

          {/* Un filet entre deux lignes, comme les règles d'une carte d'offre :
              c'est ce qui tient la colonne des montants alignée à l'œil sur
              toute la hauteur. */}
          {rows.map((it) => (
            <div
              key={it.id}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "4px 0", borderTop: `1px solid ${HAIRLINE}`,
              }}
            >
              <ColorDot
                color={it.color}
                name={it.label}
                onPick={(color) => updateItem(it.id, { color })}
              />
              <input
                ref={(el) => {
                  if (el && it.id === focusItemId.current) {
                    focusItemId.current = null;
                    el.focus();
                    el.select();
                  }
                }}
                value={it.label}
                onChange={(e) => updateItem(it.id, { label: e.target.value })}
                aria-label={t("budget.categoryNameAria")}
                style={{
                  ...FIELD, flex: 1, border: "1px solid transparent", background: "transparent",
                  marginLeft: -10,
                }}
                onFocus={(e) => { e.currentTarget.style.background = FIELD_BG_SOFT; }}
                onBlur={(e) => { e.currentTarget.style.background = "transparent"; }}
              />
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, width: COL_PCT, flexShrink: 0 }}>
                <PctInput
                  value={pctOf(it, plan.income)}
                  derived={it.fixed}
                  onValue={(v) => setItemPct(it.id, v)}
                  ariaLabel={t("budget.sharePctAria").replace("{name}", it.label)}
                />
                <span style={{ ...TYPE.body, color: T.textMut }}>%</span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, width: COL_AMOUNT, flexShrink: 0 }}>
                <AmountInput
                  value={amountOf(it, plan.income)}
                  exact={it.fixed}
                  disabled={!it.fixed && plan.income <= 0}
                  onValue={(v) => setItemAmount(it.id, v)}
                  ariaLabel={t("budget.shareAmountAria").replace("{name}", it.label)}
                />
                <span style={{ ...TYPE.body, color: T.textMut }}>{getCurrencySymbol()}</span>
              </span>
              {/* Cadenas : bascule le mode sans retaper la valeur. Fermé = la
                  somme est figée et ne suivra pas le revenu. */}
              <button
                type="button"
                onClick={() => toggleFixed(it)}
                aria-pressed={!!it.fixed}
                title={t(it.fixed ? "budget.unfixAmount" : "budget.fixAmount").replace("{name}", it.label)}
                aria-label={t(it.fixed ? "budget.unfixAmount" : "budget.fixAmount").replace("{name}", it.label)}
                style={{
                  ...ICON_BTN,
                  background: it.fixed ? FIELD_BG : "transparent",
                  color: it.fixed ? T.text : T.textMut,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = FIELD_BG; e.currentTarget.style.color = T.text; }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = it.fixed ? FIELD_BG : "transparent";
                  e.currentTarget.style.color = it.fixed ? T.text : T.textMut;
                }}
              >
                {it.fixed
                  ? <Lock size={14} strokeWidth={1.75} />
                  : <Unlock size={14} strokeWidth={1.75} />}
              </button>
              <button
                type="button"
                onClick={() => removeItem(it.id)}
                aria-label={t("budget.removeCategory").replace("{name}", it.label)}
                style={{ ...ICON_BTN, background: "transparent", color: T.textMut }}
                onMouseEnter={(e) => { e.currentTarget.style.background = T.redBg; e.currentTarget.style.color = T.red; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMut; }}
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>
          ))}

          {/* Reste non alloué — ou dépassement. La même ligne porte les deux
              cas : c'est le même chiffre, de l'autre côté de zéro. Filet plus
              marqué que ceux des lignes : c'est le trait d'un total. */}
          <div style={{
            display: "flex", alignItems: "center", gap: 10,
            padding: "12px 0 2px", borderTop: `1px solid ${T.border}`,
            color: over ? T.pnlNeg : T.textSub,
          }}>
            <span aria-hidden="true" style={{ width: COL_DOT, display: "inline-flex", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", background: T.border2 }} />
            </span>
            <span style={{ ...TYPE.callout, flex: 1 }}>{over ? t("budget.over") : t("budget.rest")}</span>
            <span style={{ ...TYPE.callout, ...TABULAR, width: COL_PCT, textAlign: "right", flexShrink: 0 }}>
              {Math.round((100 - totalPct) * 10) / 10} %
            </span>
            <span style={{ ...TYPE.callout, ...TABULAR, fontWeight: 600, width: COL_AMOUNT, textAlign: "right", flexShrink: 0 }}>
              {fmt(rest)}
            </span>
            <span style={{ width: COL_BTN, flexShrink: 0 }} aria-hidden="true" />
            <span style={{ width: COL_BTN, flexShrink: 0 }} aria-hidden="true" />
          </div>
        </div>

        {over && (
          <div role="alert" style={{ ...TYPE.body, color: T.pnlNeg }}>
            {t("budget.overHint").replace("{pct}", String(Math.round(totalPct * 10) / 10))}
          </div>
        )}

        <div>
          <PillButton variant="secondary" onClick={addItem} style={{ background: FIELD_BG }}>
            <Plus size={14} strokeWidth={1.75} /> {t("budget.addCategory")}
          </PillButton>
        </div>
      </section>
    </div>
  );
}

/* Teintes proposées au choix d'une couleur : celles du budget d'abord (une
   catégorie ajoutée les prend dans cet ordre), puis le reste des principales
   et de leurs crans sombres. Seize pastilles tiennent sur deux lignes de huit,
   et la planche reste celle de l'app — le champ « personnalisée » est là pour
   le reste. */
const COLOR_CHOICES = [...new Set([
  ...CATEGORY_COLORS,
  ...Object.values(PALETTE),
  ...Object.values(PALETTE_DARK),
])].slice(0, 16);

/**
 * Gommette de couleur d'une catégorie, et le choix de sa teinte.
 *
 * La gommette ELLE-MÊME est le bouton : c'est la couleur qu'on veut changer,
 * on clique dessus. Un réglage à part, dans un menu de ligne, aurait éloigné
 * le geste de ce qu'il modifie.
 *
 * La teinte est rangée sur la catégorie (`it.color`), dans le même store que
 * le plan : la synthèse Patrimoine, qui lit ce store, la reprend sans rien
 * faire de son côté.
 */
function ColorDot({ color, name, onPick }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  const label = t("budget.colorAria").replace("{name}", name);
  return (
    <span ref={ref} style={{ width: COL_DOT, display: "inline-flex", justifyContent: "center", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        title={label}
        style={{
          width: COL_DOT, height: COL_DOT, padding: 0, borderRadius: "50%", border: "none",
          background: "transparent", cursor: "pointer",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          transition: "background 120ms ease",
        }}
        onMouseEnter={(e) => { e.currentTarget.style.background = FIELD_BG; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
      >
        <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", background: color, boxShadow: dotRing(color) }} />
      </button>
      <Popover
        anchorRef={ref}
        open={open}
        onClose={() => setOpen(false)}
        align="start"
        role="dialog"
        className="anim-pop"
        style={{ background: T.white, border: "none", borderRadius: 12, boxShadow: "var(--elev-overlay)", padding: 10 }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 24px)", gap: 6 }}>
            {COLOR_CHOICES.map((c) => {
              const active = String(color || "").toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={active}
                  onClick={() => { onPick(c); setOpen(false); }}
                  style={{
                    width: 24, height: 24, padding: 0, borderRadius: "50%", cursor: "pointer",
                    border: "none", background: c,
                    boxShadow: active ? `0 0 0 2px ${T.white}, 0 0 0 4px ${T.text}` : dotRing(c),
                  }}
                />
              );
            })}
          </div>
          {/* Hors de la planche : le sélecteur natif. Il change la couleur en
              direct, sans fermer — on règle en voyant l'anneau suivre. */}
          <label style={{
            display: "flex", alignItems: "center", gap: 8, paddingTop: 10,
            borderTop: `1px solid ${HAIRLINE}`, ...TYPE.label, color: T.textSub, cursor: "pointer",
          }}>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(color || "") ? color : "#777777"}
              onChange={(e) => onPick(e.target.value)}
              style={{ width: 24, height: 24, padding: 0, border: "none", borderRadius: 6, background: "transparent", cursor: "pointer" }}
            />
            {t("budget.colorCustom")}
          </label>
        </div>
      </Popover>
    </span>
  );
}

/**
 * Champ « montant » d'une catégorie.
 *
 * Pendant la frappe on affiche TEL QUEL ce qui est tapé (brouillon local) : la
 * valeur affichée passe par un arrondi, et sans ce brouillon le champ sauterait
 * sous les doigts (« 12. » redeviendrait « 12 »). Au blur, il se recale sur la
 * valeur calculée. `exact` = cette catégorie est figée, le montant est donc la
 * source de vérité — l'autre champ, lui, est une lecture.
 *
 * Une valeur dérivée perd sa bordure et son fond : sur une ligne figée, seul le
 * montant a l'air d'un champ, et l'état du cadenas se lit sans regarder l'icône.
 * Le cadre revient au survol et au focus — la valeur reste modifiable, la saisir
 * étant justement la façon de faire basculer la ligne dans l'autre mode.
 */
function AmountInput({ value, exact, disabled, onValue, ariaLabel }) {
  const [draft, setDraft] = React.useState(null);
  const [hover, setHover] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const rounded = Math.round(value);
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      value={draft ?? (rounded === 0 ? "" : rounded)}
      placeholder="0"
      disabled={disabled}
      onFocus={(e) => { setFocused(true); setDraft(e.target.value); }}
      onChange={(e) => {
        setDraft(e.target.value);
        onValue(Math.max(0, Number(e.target.value) || 0));
      }}
      onBlur={() => { setFocused(false); setDraft(null); }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-label={ariaLabel}
      style={{
        ...FIELD, flex: 1, textAlign: "right", fontWeight: 500,
        ...fieldSkin(exact || hover || focused),
        color: exact ? T.text : T.textSub,
        opacity: disabled ? 0.5 : 1,
      }}
    />
  );
}

/**
 * Champ « part en % » d'une catégorie. Même brouillon que le montant : sur une
 * catégorie figée, la part affichée est dérivée puis arrondie au dixième.
 * Y saisir une valeur rend la catégorie proportionnelle au revenu — c'est
 * l'action inverse du cadenas, exprimée par le champ qu'on choisit de remplir.
 */
function PctInput({ value, derived, onValue, ariaLabel }) {
  const [draft, setDraft] = React.useState(null);
  const [hover, setHover] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const rounded = Math.round(value * 10) / 10;
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      max={100}
      value={draft ?? (rounded === 0 ? "" : rounded)}
      placeholder="0"
      onFocus={(e) => { setFocused(true); setDraft(e.target.value); }}
      onChange={(e) => {
        setDraft(e.target.value);
        onValue(Number(e.target.value) || 0);
      }}
      onBlur={() => { setFocused(false); setDraft(null); }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-label={ariaLabel}
      style={{
        ...FIELD, flex: 1, textAlign: "right",
        ...fieldSkin(!derived || hover || focused),
        color: derived ? T.textSub : T.text,
      }}
    />
  );
}

