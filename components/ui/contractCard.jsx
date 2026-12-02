"use client";

/* ============================================================================
   Carte « contrat » d'un compte de prop firm — à DEUX VISAGES.

   Un même emplacement, sous la courbe de la page d'un compte, qui répond à la
   question du moment :

     • compte d'évaluation → ce qu'il reste à faire pour le passer financé,
       objectif par objectif ;
     • compte financé      → ce qu'on en a déjà retiré, ce qu'on peut retirer
       maintenant, et ce qui bloque quand rien n'est retirable.

   Pourquoi une carte et pas deux : un compte n'est jamais dans les deux états
   à la fois. Deux blocs auraient laissé un vide permanent sous chaque compte,
   et un vide sur une page se lit comme une donnée manquante.

   Les chiffres viennent tous des trades déjà enregistrés (lib/accountContracts)
   sauf deux, que rien ne peut deviner : le barème exact du compte et les
   retraits reçus. Les premiers ont un défaut par firme (lib/propFirmRules),
   les seconds se saisissent ici.
   ========================================================================== */

import React from "react";
import { ArrowDownToLine, Settings2 } from "lucide-react";
import { T, HAIRLINE, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { fmt, fmtDay } from "@/lib/ui/format";
import { CARD } from "@/components/ui/da";
import { accountAxis } from "@/lib/accountContracts";
import { PillButton, IconButton, Modal, Field, Input, CheckChip } from "@/components/ui/form";
import { getLocalDateString } from "@/lib/dateUtils";

/* ─── Le squelette commun aux deux visages ────────────────────────────────

   Calqué sur le panneau « objectifs » des tableaux de bord de prop firms, que
   l'utilisateur a déjà sous les yeux ailleurs : la cible en tête, puis
   une SECTION par règle — son nom et son statut à gauche, ce qu'il en reste à
   droite, la barre, puis deux ou trois lignes de détail. Retrouver la même
   grammaire que chez la firme évite d'avoir à traduire d'un écran à l'autre.

   La carte vit à droite de la courbe, dans une colonne étroite : les sections
   s'empilent au lieu de s'aligner en trois colonnes comme chez la firme.

   Un drawdown et une perte maximale ne s'atteignent pas, ils se CONSOMMENT :
   leur barre montre ce qui est mangé, et sa couleur monte avec le danger. Une
   case vide en face d'un budget se lirait comme un retard, alors qu'elle dit
   exactement l'inverse.
   ------------------------------------------------------------------------ */

/** Couleur d'une barre de consommation : neutre, puis alerte, puis franchie. */
/* Neutre tant que la limite tient : la carte ne se colore qu'au rouge d'une
   limite touchée — le reste en couleurs chargeait la page sans rien dire de
   plus que les chiffres. */
const spentColor = (pct) => (pct >= 1 ? T.red : T.textSub);

/**
 * Barre horizontale, remplie DEPUIS LE BORD GAUCHE. Elle est partie un temps
 * de la valeur de départ, au milieu de la piste : le début restait gris et ça
 * se lisait comme un affichage cassé plutôt que comme une échelle.
 */
function Bar({ ratio, color }) {
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0));
  return (
    <div style={{ height: 5, borderRadius: 999, background: FIELD_BG, overflow: "hidden" }}>
      {/* Largeur minimale dès qu'il y a quelque chose : à 0,4 %, un filet d'un
          demi-pixel ne se voit pas et la barre se lit comme « rien fait ». */}
      <div style={{
        width: pct > 0 ? `max(3px, ${pct * 100}%)` : 0,
        height: "100%", borderRadius: 999, background: color,
        transition: "width .35s ease",
      }} />
    </div>
  );
}

/** Ligne de détail sous une barre : libellé atténué, valeur à droite. */
function Detail({ label, value }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, minWidth: 0 }}>
      <span style={{ ...TYPE.label, color: T.textMut, whiteSpace: "nowrap" }}>{label}</span>
      <span style={{ ...TYPE.label, ...TABULAR, color: T.text, textAlign: "right" }}>{value}</span>
    </div>
  );
}

/**
 * Une règle : en-tête (nom, statut, ce qui reste), barre, détails.
 *
 * Les détails vont par deux quand la place le permet (`auto-fit`) et
 * s'empilent sinon — la carte change de largeur avec la fenêtre, et une grille
 * figée à deux colonnes coupait les montants à droite.
 */
function Section({ label, badge, value, valueTone, ratio, barColor, details = [], note }) {
  const shown = details.filter(Boolean);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minHeight: 24 }}>
        <span style={{ ...TYPE.body, color: T.textSub }}>{label}</span>
        {badge}
        <span style={{ flex: 1 }} />
        {value != null && (
          <span style={{ ...TYPE.callout, ...TABULAR, color: valueTone || T.text, textAlign: "right", whiteSpace: "nowrap" }}>
            {value}
          </span>
        )}
      </div>
      {ratio != null && <Bar ratio={ratio} color={barColor || T.textSub} />}
      {shown.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "6px 24px", marginTop: 2 }}>
          {shown.map(d => <Detail key={d.label} label={d.label} value={d.value} />)}
        </div>
      )}
      {note && <span style={{ ...TYPE.label, color: T.textMut }}>{note}</span>}
    </div>
  );
}

/**
 * L'anneau de LA course du compte — la cible en évaluation, le prochain
 * retrait en financé. Un anneau plutôt qu'une barre de plus : elle doit se
 * distinguer d'un coup d'œil des budgets qu'on consomme à côté.
 */
function Ring({ ratio, size = 88, stroke = 6, caption = null }) {
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={FIELD_BG} strokeWidth={stroke} />
        {pct > 0 && (
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" stroke={T.text} strokeWidth={stroke}
            strokeLinecap="round" strokeDasharray={`${Math.max(c * pct, 2)} ${c}`}
            style={{ transition: "stroke-dasharray .35s ease" }}
          />
        )}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ ...TYPE.callout, ...TABULAR, color: T.text }}>{Math.round(pct * 100)}%</span>
        {caption && <span style={{ ...TYPE.caption2, color: T.textMut, paddingTop: 3 }}>{caption}</span>}
      </div>
    </div>
  );
}

/* ─── Réglage des objectifs ───────────────────────────────────────────────── */

/** Champ de montant : vide = « suivre le barème de la firme ». */
function RuleField({ label, hint, value, fallback, onChange }) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        inputMode="decimal"
        value={value == null ? "" : String(value)}
        placeholder={String(Math.round(fallback || 0))}
        onChange={(e) => {
          const raw = e.target.value.trim();
          onChange(raw === "" ? null : Number(raw));
        }}
      />
    </Field>
  );
}

function RulesModal({ open, onClose, funded, contract, objectives, rules, firmName, onPatch, progress }) {
  if (!open) return null;
  /* Champ vide : la cible proposée est celle que le suivi applique — la
     firme, relevée au profit qui rend la consistency tenable. */
  const targetHint = objectives.targetFollowsConsistency
    ? `Vide : ${fmt(rules.target || 0)}, ou plus si ta consistency l'exige.`
    : undefined;
  const origin = objectives.source === "firm"
    ? `Barème ${firmName || "de la firme"} — modifiable ici, compte par compte.`
    : objectives.source === "custom"
      ? "Valeurs saisies pour ce compte. Vider un champ le rend au barème."
      : "Aucun barème connu pour cette firme : ces valeurs sont un défaut (6 % de cible, 2 000 de drawdown EOD, 2 jours minimum). Corrige-les.";

  return (
    <Modal open onClose={onClose} title="Objectifs du compte" width={520} scrim>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ ...TYPE.body, color: T.textSub, margin: 0 }}>{origin}</p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <RuleField
            label="Cible de profit"
            hint={targetHint}
            value={contract.target}
            fallback={progress?.target ?? objectives.target}
            onChange={(v) => onPatch({ target: v })}
          />
          <RuleField
            label={!objectives.trailing ? "Drawdown maximal" : objectives.intraday ? "Drawdown intraday (suit le plus haut en séance)" : "Drawdown EOD (suit la clôture)"}
            value={contract.maxDD} fallback={rules.maxDD}
            onChange={(v) => onPatch({ maxDD: v })}
          />
          {/* Le minimum de jours ne borne que l'évaluation : sur un financé, il
              n'y a plus de passage à valider. */}
          {!funded && (
            <RuleField
              label="Jours de trading minimum" value={contract.minDays} fallback={rules.minDays}
              onChange={(v) => onPatch({ minDays: v })}
            />
          )}
          <RuleField
            label="Perte maximale par jour" hint="0 = pas de limite"
            value={contract.dailyLoss} fallback={rules.dailyLoss}
            onChange={(v) => onPatch({ dailyLoss: v })}
          />
          <RuleField
            label="Limite de consistency (%)" hint="Meilleur jour / profit total · 0 = désactivée"
            value={contract.consistencyPct} fallback={objectives.consistencyPct}
            onChange={(v) => onPatch({ consistencyPct: v })}
          />
        </div>

        {/* Revenir au barème de la firme = repasser à `null`, pas figer sa
            valeur du moment : une grille corrigée plus tard doit s'appliquer. */}
        <CheckChip
          label={rules.intraday
            ? "Drawdown intraday trailing — le plancher monte avec chaque plus haut"
            : "Drawdown EOD trailing — le plancher monte avec chaque clôture"}
          checked={objectives.trailing}
          onClick={() => {
            const next = !objectives.trailing;
            onPatch({ trailing: next === rules.trailing ? null : next });
          }}
        />

        {/* Les retraits n'existent qu'en financé : les proposer en éval laisse
            croire qu'ils comptent déjà. */}
        {funded && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <RuleField
              label="Minimum de retrait" value={contract.payoutMin} fallback={rules.payoutMin}
              onChange={(v) => onPatch({ payoutMin: v })}
            />
            <RuleField
              label="Buffer à conserver" hint="Reste sur le compte après le retrait"
              value={contract.payoutBuffer} fallback={rules.payoutBuffer}
              onChange={(v) => onPatch({ payoutBuffer: v })}
            />
            <Field label="Passage en financé" hint="Le compte financé repart de cette date">
              <Input
                type="date"
                value={contract.fundedAt || ""}
                onChange={(e) => onPatch({ fundedAt: e.target.value || null })}
              />
            </Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ─── Saisie d'un retrait ─────────────────────────────────────────────────── */

function PayoutModal({ open, onClose, suggested, onSubmit }) {
  const [date, setDate] = React.useState(() => getLocalDateString(new Date()));
  const [amount, setAmount] = React.useState(() => (suggested > 0 ? String(Math.round(suggested)) : ""));
  const [pending, setPending] = React.useState(false);
  const [note, setNote] = React.useState("");
  if (!open) return null;

  const value = Number(amount);
  const valid = date && Number.isFinite(value) && value > 0;

  return (
    <Modal
      open onClose={onClose} title="Enregistrer un retrait" width={440} scrim
      footer={
        <>
          <PillButton onClick={onClose}>Annuler</PillButton>
          <PillButton
            variant="primary" disabled={!valid}
            onClick={() => { onSubmit({ date, amount: value, pending, note: note.trim() || undefined }); onClose(); }}
          >
            Enregistrer
          </PillButton>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Montant">
            <Input
              type="number" inputMode="decimal" autoFocus
              value={amount} onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
        </div>
        {/* « En attente » compte quand même dans le retiré : la somme a quitté le
            compte au moment de la demande, pas au moment du virement. */}
        <CheckChip label="Versement en attente" checked={pending} onClick={() => setPending(v => !v)} />
        <Field label="Note" hint="Facultatif">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Split 90/10, frais…" />
        </Field>
      </div>
    </Modal>
  );
}

/* ─── Les règles, section par section ─────────────────────────────────────── */

/** Ce qui a fait tomber le compte, et quand — la phrase sous « en échec ». */
function failureLine(progress) {
  const what = progress.failReason === "daily" ? "Perte maximale du jour atteinte" : "Plancher du drawdown touché";
  const when = progress.failedAt ? ` le ${fmtDay(progress.failedAt)}` : "";
  return `${what}${when} · ${fmt(progress.pnl, true)}`;
}


const ddRatio = (progress) => (progress.maxDD > 0 ? progress.ddUsed / progress.maxDD : 0);

/** La perte maximale, commune aux deux visages : on la surveille avant comme après le passage. */
function DrawdownSection({ progress }) {
  const ratio = ddRatio(progress);
  const hit = progress.breached && progress.failReason !== "daily";
  return (
    <Section
      label="Perte max. globale"
      value={hit ? "Limite atteinte" : `${fmt(progress.ddLeft)} restants`}
      valueTone={hit ? T.red : T.text}
      ratio={ratio}
      barColor={spentColor(ratio)}
      details={[
        { label: "Utilisé", value: `${fmt(progress.ddUsed)} sur ${fmt(progress.maxDD)}` },
        /* Ni « Plancher » ni « Depuis » : la courbe trace déjà le plancher
           (MLL), et la date de départ du compte — premier trade ou passage
           financé — ne dit rien de ce qu'il reste à perdre. */
      ]}
    />
  );
}

function ConsistencySection({ progress }) {
  if (!(progress.consistencyLimit > 0)) return null;
  const ratio = progress.bestDayPct / progress.consistencyLimit;
  const waiting = progress.tradingPnl <= 0;
  return (
    <Section
      label="Consistency"
      value={`${Math.round(progress.bestDayPct)}% sur ${progress.consistencyLimit}% max`}
      valueTone={waiting ? T.textSub : T.text}
      ratio={ratio}
      barColor={spentColor(ratio)}
      /* Ce qu'il faut faire pour rentrer dans la règle, et non le seul constat
         du dépassement : c'est la phrase sur laquelle on agit. Le meilleur
         jour, lui, se lit déjà dans le pourcentage au-dessus. */
      details={[{
        label: `Reste pour ${progress.consistencyLimit}%`,
        value: waiting ? "—" : progress.consistencyMet ? "Respectée" : fmt(progress.consistencyRemaining),
      }]}
    />
  );
}

/**
 * Aligne les sections EN COLONNES sur une ligne, un filet vertical entre
 * chacune — la carte court sur toute la largeur sous la courbe, et l'œil la
 * balaie de gauche à droite comme le panneau de la firme. Les absentes ne
 * laissent pas de filet. Quand la largeur manque, `flex-wrap` passe les
 * colonnes à la ligne plutôt que de les écraser.
 */
function Stack({ children }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "20px 32px", padding: "6px 0" }}>
      {items.map((child, i) => (
        <div key={i} style={{
          /* Les règles s'alignent par le HAUT : centrées, une section sans
             ligne de détail descendait d'une demi-ligne, et sa barre ne
             tombait plus en face des autres. Seule la cible, à part derrière
             son filet, reste centrée sur la hauteur de la rangée. */
          minWidth: 0, display: "flex", alignItems: i === 0 && items.length > 1 ? "center" : "flex-start",
          /* Seule la cible porte un filet à sa droite : elle se lit à part,
             les règles qui suivent forment un bloc. */
          ...(i === 0 && items.length > 1 ? { borderRight: `1px solid ${HAIRLINE}`, paddingRight: 32 } : null),
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>{child}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * La cible, à côté de l'anneau.
 *
 * Taille du compte connue : le chiffre héros est le SOLDE à atteindre — celui
 * que la plateforme affiche et qu'on guette en séance — calculé sur la cible
 * EFFECTIVE (relevée par la consistance quand elle l'exige). Ce qui reste à
 * faire passe dessous. Sans taille, pas de solde à donner : le reste à faire
 * garde la place.
 */
function TargetHead({ reste, target, capital }) {
  const hasCapital = Number(capital) > 0;
  const label = hasCapital ? "Solde à atteindre" : "Cible de profit";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
      <span style={{ ...TYPE.label, color: T.textSub }}>{label}</span>
      {reste <= 0 ? (
        <span style={{ ...TYPE.title3, color: T.text }}>Cible atteinte</span>
      ) : hasCapital ? (
        <>
          <span style={{ ...TYPE.title3, ...TABULAR, color: T.text }}>{fmt(capital + target)}</span>
          <span style={{ ...TYPE.body, ...TABULAR, color: T.textMut }}>encore {fmt(reste)} pour valider</span>
        </>
      ) : (
        <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
          <span style={{ ...TYPE.title3, ...TABULAR, color: T.text }}>{fmt(reste)}</span>
          <span style={{ ...TYPE.body, color: T.textMut }}>restants pour valider</span>
        </span>
      )}
    </div>
  );
}

/* ─── Les deux visages ────────────────────────────────────────────────────── */

function EvalFace({ progress, axis, hasCapital }) {
  const { pnl, target, pct, daysTraded, minDays } = progress;
  const reste = Math.max(0, target - pnl);

  /* Ce qui manque encore quand la cible est atteinte — sans cette phrase, une
     cible atteinte à côté d'un bouton grisé se lit comme une panne. */
  const blockers = !progress.breached && reste <= 0 && !progress.passed
    ? [
        daysTraded < minDays ? "Il reste les jours de trading à faire" : null,
        !progress.consistencyMet ? "Limite de consistency dépassée" : null,
      ].filter(Boolean).join(" · ")
    : "";

  return (
    <Stack>
      {progress.breached ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ ...TYPE.title2, color: T.red }}>Compte en échec</span>
          <span style={{ ...TYPE.body, color: T.textSub }}>{failureLine(progress)}</span>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <Ring ratio={pct} caption="atteint" />
            <TargetHead reste={reste} target={progress.target} capital={axis.start} />
          </div>
          {blockers && <span style={{ ...TYPE.label, color: T.textSub }}>{blockers}</span>}
          {progress.passed && <span style={{ ...TYPE.label, color: T.text }}>Le compte peut passer financé</span>}
        </div>
      )}
      {progress.maxDD > 0 && <DrawdownSection progress={progress} axis={axis} hasCapital={hasCapital} />}
      <ConsistencySection progress={progress} />
    </Stack>
  );
}

function FundedFace({ state, progress, axis, hasCapital }) {
  const failed = progress.breached;
  const reste = Math.max(0, progress.target - progress.pnl);

  const counter = (key, label, done, required) => (
    <Section
      key={key}
      label={label}
      value={`${done} / ${required}`}
      ratio={done / required}
    />
  );

  return (
    <Stack>
      {failed ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ ...TYPE.title2, color: T.red }}>Compte en échec</span>
          <span style={{ ...TYPE.body, color: T.textSub }}>{failureLine(progress)}</span>
        </div>
      ) : !(progress.target > 0) ? (
        /* Pas de cible (financé de programme, consistance sans trade encore) :
           on le dit, plutôt qu'un anneau à 0 % et une « cible atteinte » à 0. */
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ ...TYPE.label, color: T.textSub }}>Cible de profit</span>
          <span style={{ ...TYPE.title3, color: T.textMut }}>{"Aucune pour l'instant"}</span>
          {progress.consistencyLimit > 0 && (
            <span style={{ ...TYPE.label, color: T.textMut }}>Elle suivra ta consistency dès ton premier jour en profit.</span>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <Ring ratio={progress.pct} caption="atteint" />
            <TargetHead reste={reste} target={progress.target} capital={axis.start} />
          </div>
        </div>
      )}

      {progress.maxDD > 0 && <DrawdownSection progress={progress} axis={axis} hasCapital={hasCapital} />}
      {state.buffer > 0 && (
        <Section
          label="Buffer à conserver"
          value={`${fmt(state.balance)} / ${fmt(state.buffer)}`}
          ratio={state.balance / state.buffer}
        />
      )}
      <ConsistencySection progress={progress} />
      {state.daysRequired > 0 && counter("days", "Jours tradés", state.daysTraded, state.daysRequired)}
      {state.winDaysRequired > 0 && counter("wins", "Jours gagnants", state.winDays, state.winDaysRequired)}
      {state.min > 0 && (
        /* Le minimum se compare à ce qui DÉPASSE le buffer, pas au solde :
           sinon la barre s'annonce pleine alors que la firme refuserait la
           demande — c'est exactement le cas qu'elle doit signaler. */
        <Section
          label="Minimum de retrait"
          value={`${fmt(state.withdrawable)} / ${fmt(state.min)}`}
          ratio={state.withdrawable / state.min}
        />
      )}

    </Stack>
  );
}

/* ─── La carte ────────────────────────────────────────────────────────────── */

/**
 * @param {{
 *   funded: boolean,
 *   firmName?: string,
 *   contract: import("@/lib/accountContracts").AccountContract,
 *   objectives: import("@/lib/accountContracts").Objectives,
 *   rules: import("@/lib/propFirmRules").AccountRules,
 *   progress: import("@/lib/accountContracts").EvalProgress,
 *   capital: number | null,
 *   payout: import("@/lib/accountContracts").PayoutState,
 *   onPatch: (patch: object) => void,
 *   onAddPayout: (payout: object) => void,
 *   style?: React.CSSProperties,
 * }} props
 */
export default function ContractCard({
  funded,
  firmName,
  capital,
  contract,
  objectives,
  rules,
  progress,
  payout,
  onPatch,
  onAddPayout,
  style,
}) {
  const [rulesOpen, setRulesOpen] = React.useState(false);
  const [payoutOpen, setPayoutOpen] = React.useState(false);
  const axis = accountAxis(capital, progress, objectives);
  const hasCapital = Number(capital) > 0;

  return (
    <div style={{ ...CARD, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 14, ...style }}>
      {/* En-tête : le titre et les actions. Le nom du compte n'y est pas répété
          — la page le porte déjà juste au-dessus. */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minHeight: 32 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.callout, color: T.text, flex: 1, minWidth: 0 }}>
          Objectifs de trading
        </span>
        {/* Pas de pastille de statut : la couleur des montants et des barres
            le dit déjà, la répéter en rectangles chargeait l'en-tête. */}
        {!funded && !progress.breached && progress.target - progress.pnl > 0 && (
          <span style={{ ...TYPE.label, ...TABULAR, color: T.textMut, whiteSpace: "nowrap" }}>
            {fmt(progress.target - progress.pnl)} avant la cible
          </span>
        )}
        {funded && !progress.breached && (
          <IconButton
            onClick={() => setPayoutOpen(true)}
            aria-label="Enregistrer un retrait"
            title="Enregistrer un retrait"
          >
            <ArrowDownToLine size={15} strokeWidth={1.75} />
          </IconButton>
        )}
        <IconButton onClick={() => setRulesOpen(true)} aria-label="Régler les objectifs">
          <Settings2 size={15} strokeWidth={1.75} />
        </IconButton>
      </div>

      {funded
        ? (
          <FundedFace
            state={payout}
            progress={progress}
            axis={axis}
            hasCapital={hasCapital}
           
          />
        )
        : (
          <EvalFace
            progress={progress}
            axis={axis}
            hasCapital={hasCapital}
           
          />
        )}

      <RulesModal
        open={rulesOpen} onClose={() => setRulesOpen(false)}
        funded={funded} contract={contract} objectives={objectives} rules={rules}
        firmName={firmName} onPatch={onPatch} progress={progress}
      />
      <PayoutModal
        open={payoutOpen} onClose={() => setPayoutOpen(false)}
        suggested={payout.available}
        onSubmit={onAddPayout}
      />
    </div>
  );
}
