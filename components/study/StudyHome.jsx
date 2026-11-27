"use client";

import React, { useState } from "react";
import { Link2, SquarePlay, LineChart, ChevronRight } from "lucide-react";
import { T, FIELD_BG } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { PillButton } from "@/components/ui/form";
import { CELL_TITLE, SPLIT, SPLIT_CELL } from "@/components/ui/da";
import { parseYouTube, studyWeek, fmtMinutes } from "@/lib/study/model";
import NoteRows from "@/components/study/NoteRows";
import TradePicker from "@/components/study/TradePicker";
import { SourceTab } from "@/components/study/StudyNoteView";

/* Objectif hebdomadaire de l'anneau. Fixe pour l'instant : dix heures, deux par
   jour de marché — l'anneau bouge dès la première séance sans se remplir dès
   le mardi. */
const WEEK_GOAL_MIN = 600;
const RECENT = 8;

/**
 * Accueil de la page Étude : d'où part-on (une vidéo, un trade), où en est-on
 * cette semaine, et ce qu'on a touché récemment.
 *
 * Partir d'une SOURCE plutôt que d'une page blanche : on étudie presque
 * toujours quelque chose — un cours YouTube, un trade qu'on veut comprendre.
 * Coller le lien crée la note avec la vidéo déjà dedans.
 */
export default function StudyHome({ store, now, trades, folderOf, onOpen, onFromVideo, onFromTrades }) {
  const [source, setSource] = useState("video");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [insights, setInsights] = useState(false);
  const week = studyWeek(store, now);
  const recent = [...store.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, RECENT);

  const submit = () => {
    const yt = parseYouTube(draft);
    if (!yt) { setError("Ce n'est pas un lien YouTube."); return; }
    onFromVideo(yt);
    setDraft(""); setError("");
  };

  const ratio = Math.max(0, Math.min(1, week.week / WEEK_GOAL_MIN));
  const cell = (flex) => ({ ...SPLIT_CELL, flex, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 3 });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* ─── Bandeau de la semaine ───
          La grammaire de la fiche d'un compte et du Daily flow : chaque
          mesure dans sa cellule, titrée en petites capitales grises, son
          chiffre en grand. L'aplat gris qui les portait avant en faisait un
          encart à part ; ici elles se lisent comme le haut des autres pages.
          Le détail jour par jour se déplie en bande pleine largeur dessous. */}
      <section aria-label="Cette semaine" style={{ ...SPLIT, borderRadius: 10 }}>
        <div style={cell("2 1 240px")}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "auto", paddingBottom: 10 }}>
            <span style={{ ...CELL_TITLE, flex: 1 }}>Cette semaine</span>
            <button type="button" onClick={() => setInsights(v => !v)} aria-expanded={insights}
                    style={{ all: "unset", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 2, ...TYPE.caption, color: T.textSub }}>
              Détail <ChevronRight size={13} strokeWidth={1.75} style={{ transform: insights ? "rotate(90deg)" : "none", transition: "transform 140ms var(--ease-out, ease)" }} />
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
            <span style={{ ...TYPE.title2, ...TABULAR, color: T.text, whiteSpace: "nowrap" }}>{fmtMinutes(week.week)}</span>
            <span style={{ ...TYPE.caption, color: T.textSub, whiteSpace: "nowrap" }}>/ {fmtMinutes(WEEK_GOAL_MIN)}</span>
          </div>
          {/* La jauge de l'objectif : la barre des étapes du Daily flow plutôt
              qu'un anneau, qui faisait un deuxième dessin pour la même mesure. */}
          <div role="img" aria-label={`${Math.round(ratio * 100)} % de l'objectif hebdomadaire`}
               style={{ height: 4, marginTop: 8, borderRadius: 999, background: FIELD_BG, overflow: "hidden" }}>
            <div style={{ width: `${Math.round(ratio * 100)}%`, height: "100%", borderRadius: 999, background: T.brand, transition: "width var(--dur-base) var(--ease-out)" }} />
          </div>
        </div>
        <div style={cell("1 1 140px")}>
          <span style={{ ...CELL_TITLE, marginBottom: "auto", paddingBottom: 10 }}>Aujourd&apos;hui</span>
          <span style={{ ...TYPE.title2, ...TABULAR, color: T.text, whiteSpace: "nowrap" }}>{fmtMinutes(week.today)}</span>
        </div>
        <div style={cell("1 1 140px")}>
          <span style={{ ...CELL_TITLE, marginBottom: "auto", paddingBottom: 10 }}>Série</span>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{week.streak}</span>
            <span style={{ ...TYPE.caption, color: T.textSub }}>jour{week.streak > 1 ? "s" : ""}</span>
          </div>
        </div>
        <div style={cell("1 1 140px")}>
          <span style={{ ...CELL_TITLE, marginBottom: "auto", paddingBottom: 10 }}>Notes</span>
          <span style={{ ...TYPE.title2, ...TABULAR, color: T.text }}>{store.notes.length}</span>
        </div>
        {insights && (
          <div style={{ ...SPLIT_CELL, flex: "1 1 100%" }}>
            <WeekBars days={week.days} />
          </div>
        )}
      </section>

      {/* ─── Commencer, puis les récents ───
          Une carte coupée d'un filet, en bandes empilées comme la page
          d'import : d'où part-on, puis ce qu'on a touché récemment. */}
      <div style={SPLIT}>
        <section style={{ ...SPLIT_CELL, flex: "1 1 100%", display: "flex", flexDirection: "column", gap: 12 }}>
          <span style={CELL_TITLE}>Nouvelle étude</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <SourceTab active={source === "video"} onClick={() => setSource("video")}>
              <SquarePlay size={14} strokeWidth={1.75} /> Vidéo YouTube
            </SourceTab>
            <SourceTab active={source === "trade"} onClick={() => setSource("trade")}>
              <LineChart size={14} strokeWidth={1.75} /> Mon trade
            </SourceTab>
            <span style={{ ...TYPE.label, color: T.textMut, marginLeft: 6 }}>
              Étudie à partir d&apos;une vidéo, de ton propre trade, ou des deux.
            </span>
          </div>
          {source === "video" ? (
            <form onSubmit={(e) => { e.preventDefault(); submit(); }}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 14px", minHeight: 44, borderRadius: 12, background: FIELD_BG }}>
              <Link2 size={15} strokeWidth={1.75} color={T.textMut} style={{ flexShrink: 0 }} />
              <input
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setError(""); }}
                placeholder="De quelle vidéo viennent ces notes ? Colle un lien YouTube"
                aria-label="Lien de la vidéo YouTube"
                style={{ ...TYPE.callout, fontWeight: 400, flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", color: T.text, fontFamily: "inherit" }}
              />
              {draft.trim() && <PillButton compact variant="primary" type="submit">Commencer</PillButton>}
            </form>
          ) : (
            <button type="button" onClick={() => setPicking(true)}
                    style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "0 14px", minHeight: 44, borderRadius: 12, background: FIELD_BG, ...TYPE.callout, fontWeight: 400, color: T.textMut }}>
              <LineChart size={15} strokeWidth={1.75} style={{ flexShrink: 0 }} />
              Quel trade veux-tu comprendre ? Choisis-le dans ton journal
            </button>
          )}
          {error && <div role="alert" style={{ ...TYPE.label, color: T.red }}>{error}</div>}
        </section>

        <section style={{ ...SPLIT_CELL, flex: "1 1 100%", display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={CELL_TITLE}>Récents</span>
            <span style={{ ...TYPE.caption, ...TABULAR, color: T.textMut }}>{store.notes.length} note{store.notes.length > 1 ? "s" : ""}</span>
          </div>
          {recent.length === 0 ? (
            <div style={{ ...TYPE.body, color: T.textMut, padding: "8px 0" }}>
              Aucune note pour l&apos;instant. Colle une vidéo ci-dessus, ou crée un dossier dans les onglets.
            </div>
          ) : (
            /* Les lignes ont leur propre retrait de 8 px : la marge négative
               les rend à l'alignement des titres de la carte. */
            <div style={{ margin: "0 -8px" }}>
              <NoteRows notes={recent} folderOf={folderOf} onOpen={onOpen} />
            </div>
          )}
        </section>
      </div>

      {picking && (
        <TradePicker
          trades={trades}
          taken={new Set()}
          onClose={() => setPicking(false)}
          onAdd={(ids) => { setPicking(false); onFromTrades(ids); }}
        />
      )}
    </div>
  );
}



function WeekBars({ days }) {
  const max = Math.max(30, ...days.map(d => d.minutes));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 8, alignItems: "end" }}>
      {days.map((d, i) => {
        const label = new Date(`${d.day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" });
        return (
          <div key={d.day} title={`${label} : ${fmtMinutes(d.minutes)}`}
               style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <div style={{ height: 64, width: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
              <div style={{ width: "60%", maxWidth: 24, minHeight: 2, height: `${(d.minutes / max) * 100}%`, borderRadius: 4,
                            background: i === days.length - 1 ? T.green : T.textMut, opacity: d.minutes > 0 ? 1 : 0.25 }} />
            </div>
            <span style={{ ...TYPE.caption2, color: T.textMut }}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
