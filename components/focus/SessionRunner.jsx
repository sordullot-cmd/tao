"use client";

/**
 * Session en cours — l'écran qui remplace tout le reste tant qu'elle tourne.
 *
 * Un seul chiffre y est gros : le temps qui reste. Tout le reste (listes
 * actives, écarts, pauses) est du contexte, et doit se lire sans jamais entrer
 * en concurrence avec lui. La sortie, elle, est volontairement l'élément le
 * moins accueillant de l'écran : c'est la seule décision qu'on ne veut pas
 * rendre facile.
 */

import React, { useState } from "react";
import { Play, Lock, Plus, Coffee } from "lucide-react";
import { T, FIELD_BG, HAIRLINE } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { PALETTE } from "@/lib/ui/palette";
import { CARD, CELL_TITLE, Input, PillButton, SPLIT, SPLIT_CELL } from "@/components/ui/da";
import { StateBadge } from "@/components/focus/focusUi";
import {
  EXIT_PHRASE, LOCKED_EXIT_PHRASE, MODES, canPause, focusedMs, isDone, listSize,
  lockedExitWaitMs, progress, remainingMs,
} from "@/lib/focus/model";
import { fmtClock, fmtDur } from "@/lib/focus/stats";

const RING = 132;
const STROKE = 9;

/** Anneau de progression. Le trait part en haut et tourne dans le sens horaire :
 *  c'est le sens d'un cadran, et l'anneau doit se lire comme une horloge. */
function Ring({ ratio, color, children }) {
  const r = (RING - STROKE) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: RING, height: RING, flexShrink: 0 }}>
      <svg width={RING} height={RING} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={RING / 2} cy={RING / 2} r={r} fill="none" stroke={HAIRLINE} strokeWidth={STROKE} />
        <circle
          cx={RING / 2} cy={RING / 2} r={r} fill="none" stroke={color} strokeWidth={STROKE}
          strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, ratio)))}
          style={{ transition: "stroke-dashoffset 900ms linear" }}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>
        {children}
      </div>
    </div>
  );
}

/** Le mode de la session : un état, donc un point à sa couleur et son nom en
 *  gris. L'anneau porte déjà cette couleur en grand ; une pastille teintée à
 *  côté du titre la répétait en plus criard. */
function ModeBadge({ mode }) {
  const m = MODES[mode];
  return <StateBadge color={PALETTE[m.color] || T.textSub}>{m.label}</StateBadge>;
}

export default function SessionRunner({
  session, store, now, onPause, onResume, onEnd, onExtend, onRequestExit, onCancelExit,
}) {
  const [exiting, setExiting] = useState(false);
  const [typed, setTyped] = useState("");

  const mode = MODES[session.mode];
  const color = PALETTE[mode.color] || T.text;
  const left = remainingMs(session, now);
  const done = isDone(session, now);
  const paused = Boolean(session.pausedAt);
  const lists = store.blocklists.filter(b => session.blocklistIds.includes(b.id));
  const targets = lists.reduce((s, b) => s + listSize(b), 0);

  const attempts = session.attempts.filter(a => a.target !== "away");
  const aways = session.attempts.filter(a => a.target === "away");
  const awayMs = aways.reduce((s, a) => s + (a.awayMs || 0), 0);

  /* Ce qu'il faut pour sortir avant la fin, par cran de fermeté. La session
     terminée se ferme toujours d'un clic : la friction protège la session, pas
     l'écran de fin. En verrouillé, la demande est gardée dans la session : le
     panneau se rouvre de lui-même tant qu'elle court. */
  const sealed = mode.exit === "delayed" && !done;
  const wait = sealed ? lockedExitWaitMs(session, now) : null;
  const phrase = sealed ? LOCKED_EXIT_PHRASE : EXIT_PHRASE;
  const canExitNow = done
    || mode.exit === "free"
    || (mode.exit === "typed" && typed.trim().toLowerCase() === EXIT_PHRASE)
    || (sealed && wait === 0 && typed.trim().toLowerCase() === LOCKED_EXIT_PHRASE);
  const showExit = !done && (sealed ? wait !== null : exiting);
  const closeExit = () => {
    setExiting(false);
    setTyped("");
    if (sealed) onCancelExit?.();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ ...CARD, padding: 28, display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <span style={{ ...TYPE.headline, fontWeight: 600, color: T.text }}>{session.name}</span>
          <ModeBadge mode={session.mode} />
        </div>

        <Ring ratio={session.plannedMs ? progress(session, now) : 0} color={paused ? T.textMut : color}>
          <div>
            <div style={{ ...TYPE.title1, ...TABULAR, fontWeight: 600, color: T.text }}>
              {left === null ? fmtClock(focusedMs(session, now)) : fmtClock(left)}
            </div>
            <div style={{ ...TYPE.caption, color: T.textSub, marginTop: 3 }}>
              {paused ? "en pause" : left === null ? "écoulé" : done ? "terminé" : "restant"}
            </div>
          </div>
        </Ring>

        {/* Ce que la session coupe, en une ligne : sans ça, l'écran ne dit plus
            de quoi on s'est protégé une fois lancé. */}
        <div style={{ display: "flex", gap: "4px 16px", flexWrap: "wrap", justifyContent: "center" }}>
          {lists.length === 0 && (
            <span style={{ ...TYPE.label, color: T.textMut }}>Aucune liste : minuteur seul.</span>
          )}
          {lists.map(b => (
            <StateBadge key={b.id} color={PALETTE[b.color] || T.textSub}>
              {b.name}
              {b.mode === "allow" && <span style={{ ...TYPE.caption2, color: PALETTE.orange }}>seule autorisée</span>}
            </StateBadge>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          {done ? (
            <PillButton variant="primary" onClick={() => onEnd("completed")}>
              Terminer et enregistrer
            </PillButton>
          ) : (
            <>
              {paused ? (
                <PillButton variant="primary" onClick={onResume}><Play size={14} /> Reprendre</PillButton>
              ) : (
                <PillButton
                  disabled={!canPause(session)}
                  onClick={onPause}
                  title={canPause(session) ? undefined : `Aucune pause en mode ${mode.label.toLowerCase()}`}
                >
                  <Coffee size={14} /> Pause {mode.breaks ? `(${mode.breaks - session.breaks} restante${mode.breaks - session.breaks > 1 ? "s" : ""})` : ""}
                </PillButton>
              )}
              {Boolean(session.plannedMs) && (
                <PillButton onClick={() => onExtend(15)}><Plus size={14} /> 15 min</PillButton>
              )}
              {sealed ? (
                wait === null && (
                  <PillButton variant="ghost" onClick={onRequestExit}>Annuler le verrou</PillButton>
                )
              ) : (
                <PillButton variant="ghost" onClick={() => setExiting(v => !v)}>Arrêter</PillButton>
              )}
            </>
          )}
        </div>

        {sealed && wait === null && (
          <div style={{
            display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 999,
            background: FIELD_BG, ...TYPE.label, color: T.textSub,
          }}>
            <Lock size={13} style={{ flexShrink: 0 }} />
            {left === null
              ? "Verrouillée — chronomètre libre, sans pause."
              : `Verrouillée jusqu’au bout — il reste ${fmtDur(left)}. Aucune pause.`}
          </div>
        )}

        {/* La sortie ne s'ouvre qu'à la demande, et elle porte son prix. */}
        {showExit && (
          /* Séparée du minuteur par un filet, plus par un encart gris dans la
             carte : une carte dans la carte, c'était un deuxième objet à lire
             là où il n'y a qu'une décision à prendre. */
          <div style={{
            width: "100%", maxWidth: 460, paddingTop: 16, borderTop: `1px solid ${HAIRLINE}`,
            display: "flex", flexDirection: "column", gap: 10,
          }}>
            {mode.exit === "free" && (
              <div style={{ ...TYPE.body, color: T.textSub, lineHeight: 1.6 }}>
                Il reste {fmtDur(left || 0)}. La session sera enregistrée comme interrompue.
              </div>
            )}
            {/* L'attente d'abord, la phrase ensuite : le champ n'apparaît pas
                tant qu'il reste du temps, sinon on le remplit pendant l'attente
                et elle ne sert plus à rien. */}
            {sealed && wait > 0 && (
              <div style={{ ...TYPE.body, color: T.textSub, lineHeight: 1.6 }}>
                Annulation demandée. Le blocage tient encore{" "}
                <strong style={{ color: T.text, fontVariantNumeric: "tabular-nums" }}>{fmtClock(wait)}</strong>
                {" "}— si l’envie passe d’ici là, continuez la session.
              </div>
            )}
            {(mode.exit === "typed" || (sealed && wait === 0)) && (
              <>
                <div style={{ ...TYPE.body, color: T.textSub, lineHeight: 1.6 }}>
                  Recopiez <strong style={{ color: T.text }}>« {phrase} »</strong> pour arrêter maintenant.
                </div>
                <Input value={typed} onChange={e => setTyped(e.target.value)} placeholder={phrase} autoFocus />
              </>
            )}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <PillButton variant="ghost" compact onClick={closeExit}>
                Continuer la session
              </PillButton>
              <PillButton
                variant="danger" compact disabled={!canExitNow}
                onClick={() => onEnd(sealed ? "emergency" : "abandoned")}
              >
                Arrêter maintenant
              </PillButton>
            </div>
          </div>
        )}
      </div>

      {/* Trois mesures de la session, et rien de plus : ce qui est arrivé
          pendant qu'elle tournait. En bandeau, comme le haut d'une fiche de
          compte — une carte coupée de filets plutôt que trois cartes. */}
      <div style={SPLIT}>
        {[
          { label: "Concentré", value: fmtDur(focusedMs(session, now)), hint: session.plannedMs ? `objectif ${fmtDur(session.plannedMs)}` : "chronomètre libre" },
          { label: "Blocages", value: attempts.length, hint: `${targets} cible${targets > 1 ? "s" : ""} coupée${targets > 1 ? "s" : ""}` },
          { label: "Écarts", value: aways.length, hint: awayMs ? `${fmtDur(awayMs)} hors de l'app` : "attention tenue" },
        ].map(item => (
          <div key={item.label} style={{ ...SPLIT_CELL, flex: "1 1 170px", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ ...CELL_TITLE, paddingBottom: 10 }}>{item.label}</span>
            <span style={{ ...TYPE.title2, ...TABULAR, color: T.text, whiteSpace: "nowrap" }}>
              {item.value}
            </span>
            <span style={{ ...TYPE.caption, color: T.textSub }}>{item.hint}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
