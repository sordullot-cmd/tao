/**
 * Jeu de départ « Vie perso » du compte démo : sport, notes, éloquence (et sa
 * pratique « Conversation »), étude, révisions, lecture.
 *
 * Chaque valeur a la forme EXACTE que la page relit après normalisation — pas
 * une approximation que `normalizeStore` rattraperait : un champ mal nommé ne
 * casse rien, il disparaît en silence, et la démo montre un écran plus pauvre
 * qu'on ne le croit.
 *
 * Tout est daté par rapport à aujourd'hui, au moment où le module est chargé.
 * Le jeu n'est posé qu'une fois par entrée en démo (cf. `seedDemoStores`) :
 * une démo laissée ouverte plusieurs jours voit donc son « aujourd'hui »
 * glisser dans l'historique, comme chez un vrai utilisateur qui s'arrête.
 */

import { ELOQ_STORAGE_KEY } from "@/lib/eloquenceData";
import { COMM_KEY, lundiDe } from "@/lib/communication";
import { createNote, emptyStore as emptySrsStore, type SrsStore } from "@/lib/srs/model";
import { answerCard } from "@/lib/srs/queue";
import type { Rating } from "@/lib/srs/fsrs";

/* ─── Dates ────────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Le jour `offset` (0 = aujourd'hui, -1 = hier), à minuit LOCAL. */
function dayAt(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}
const day = (offset: number) => ymd(dayAt(offset));
/** Un instant du jour `offset`, à l'heure locale — c'est elle que les pages
 *  ramènent à une date, pas l'heure UTC. */
function at(offset: number, h: number, m = 0): string {
  const d = dayAt(offset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}
/** Lundi = 0, comme le plan de la semaine du sport. */
const weekdayOf = (offset: number) => (dayAt(offset).getDay() + 6) % 7;

/** Générateur déterministe : le jeu ne change pas d'un rechargement à l'autre
 *  le même jour, ce qui évite de croire à un bug d'affichage quand on compare. */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}

/* Les trades démo d'aujourd'hui sont numérotés en premier (cf. `demoTrades`),
   donc ces identifiants existent quel que soit le jour : une note d'étude
   peut s'y relier sans pointer dans le vide. */
const demoTradeId = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;

/* ═══ SPORT ═══════════════════════════════════════════════════════════════ */

type Cat = "push" | "pull" | "legs" | "core" | "full_body" | "cardio";
interface Lift { name: string; category: Cat; reps: number[]; w0?: number; inc?: number; }
interface Run { name: string; category: "cardio"; km: number; min: number; }
interface Program {
  id: string; name: string; discipline: "musculation" | "calisthenics" | "cardio";
  minutes: number; moves: Array<Lift | Run>;
}

/* Les charges de départ et leur progression hebdomadaire : c'est ce qui donne
   une courbe montante au graphique de progression plutôt qu'un plateau. */
const PROGRAMS: Program[] = [
  {
    id: "demo-push", name: "Push — pecs, épaules", discipline: "musculation", minutes: 70,
    moves: [
      { name: "Développé couché", category: "push", reps: [8, 8, 7, 6], w0: 72.5, inc: 2.5 },
      { name: "Développé militaire", category: "push", reps: [8, 8, 7], w0: 42.5, inc: 1.25 },
      { name: "Dips", category: "push", reps: [12, 10, 9], w0: 0, inc: 0 },
      { name: "Élévations latérales", category: "push", reps: [15, 12, 12], w0: 10, inc: 0.5 },
      { name: "Extensions triceps poulie", category: "push", reps: [12, 12, 10], w0: 25, inc: 1.25 },
    ],
  },
  {
    id: "demo-pull", name: "Pull — dos, biceps", discipline: "musculation", minutes: 65,
    moves: [
      { name: "Tractions", category: "pull", reps: [8, 7, 6, 6], w0: 0, inc: 0 },
      { name: "Rowing barre", category: "pull", reps: [10, 8, 8], w0: 60, inc: 2.5 },
      { name: "Tirage horizontal poulie", category: "pull", reps: [12, 10, 10], w0: 55, inc: 2.5 },
      { name: "Face pull", category: "pull", reps: [15, 15, 12], w0: 20, inc: 1.25 },
      { name: "Curl marteau", category: "pull", reps: [10, 10, 8], w0: 14, inc: 0.5 },
    ],
  },
  {
    id: "demo-legs", name: "Jambes", discipline: "musculation", minutes: 75,
    moves: [
      { name: "Squat", category: "legs", reps: [6, 6, 5, 5], w0: 95, inc: 2.5 },
      { name: "Soulevé de terre roumain", category: "legs", reps: [10, 8, 8], w0: 80, inc: 2.5 },
      { name: "Presse à cuisses", category: "legs", reps: [12, 10, 10], w0: 160, inc: 5 },
      { name: "Leg curl", category: "legs", reps: [12, 12, 10], w0: 40, inc: 1.25 },
      { name: "Mollets debout", category: "legs", reps: [15, 15, 12], w0: 60, inc: 2.5 },
    ],
  },
  {
    id: "demo-run", name: "Footing 8 km", discipline: "cardio", minutes: 45,
    moves: [{ name: "Course à pied", category: "cardio", km: 8, min: 44 }],
  },
  {
    id: "demo-long", name: "Sortie longue", discipline: "cardio", minutes: 75,
    moves: [{ name: "Course à pied", category: "cardio", km: 13, min: 74 }],
  },
  {
    id: "demo-cali", name: "Street workout", discipline: "calisthenics", minutes: 50,
    moves: [
      { name: "Tractions pronation", category: "pull", reps: [10, 9, 8, 7] },
      { name: "Dips", category: "push", reps: [15, 13, 12] },
      { name: "Pompes diamant", category: "push", reps: [20, 16, 14] },
      { name: "L-sit", category: "core", reps: [15, 12, 10] },
    ],
  },
];
const programById = (id: string) => PROGRAMS.find(p => p.id === id)!;

const presetOf = (p: Program) => ({
  id: p.id, name: p.name, discipline: p.discipline,
  exercises: p.moves.map(m => ({ name: m.name, category: m.category })),
});

/* Le plan récurrent (0 = lundi). Le jeudi reste vide : un « Repos » visible
   dans la semaine est plus crédible qu'un programme sans pause. */
const WEEK: Record<string, string[]> = {
  "0": ["demo-push"], "1": ["demo-run"], "2": ["demo-pull"], "3": [],
  "4": ["demo-legs"], "5": ["demo-long"], "6": ["demo-cali"],
};

const isRun = (m: Lift | Run): m is Run => "km" in m;
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

function sportSeeds() {
  const rand = rng(Number(day(0).replace(/-/g, "")) + 11);
  let seq = 0;
  const id = () => 1_700_000_000_000 + ++seq;
  const SPAN = 42; // six semaines d'historique
  const SESSION_NOTES = [
    "", "", "", "Bonne séance, propre du début à la fin.", "Sommeil court, charges tenues quand même.",
    "Salle bondée, j'ai inversé l'ordre de deux exos.", "", "Senti les épaules sur la fin, à surveiller.",
  ];

  const build = (offset: number, p: Program) => {
    const week = Math.floor((SPAN + offset) / 7);
    const exercises = p.moves.map(m => {
      if (isRun(m)) {
        // Un peu plus vite de semaine en semaine, avec le bruit d'une vraie sortie.
        const time = Math.round(m.min - week * 0.6 + (rand() - 0.5) * 2);
        return {
          id: id(), name: m.name, category: m.category,
          sets: [{ id: id(), reps: null, weight: null, distance: m.km, time, speed: Math.round((m.km / (time / 60)) * 10) / 10 }],
        };
      }
      // Au poids du corps (pas de charge), la progression passe par les répétitions.
      const bodyweight = !m.w0;
      const weight = bodyweight ? null : roundTo((m.w0 ?? 0) + (m.inc ?? 0) * week, 0.25);
      return {
        id: id(), name: m.name, category: m.category,
        sets: m.reps.map(r => ({
          id: id(),
          reps: bodyweight ? r + Math.floor(week / 2) : r,
          weight, distance: null, time: null, speed: null,
        })),
      };
    });
    return {
      id: id(),
      createdAt: at(offset, offset === 0 ? 7 : 19, 30),
      date: day(offset),
      discipline: p.discipline,
      duration: p.minutes + Math.round((rand() - 0.5) * 10),
      notes: SESSION_NOTES[Math.floor(rand() * SESSION_NOTES.length)],
      exercises,
    };
  };

  const sessions: ReturnType<typeof build>[] = [];
  for (let offset = -SPAN; offset <= 0; offset++) {
    const planned = WEEK[String(weekdayOf(offset))];
    // Quelques séances sautées : un historique sans trou ne ressemble à personne.
    if (offset < 0 && (rand() < 0.12)) continue;
    if (planned.length) {
      for (const pid of planned) sessions.push(build(offset, programById(pid)));
    } else if (offset === 0) {
      // Aujourd'hui tombe un jour de repos : une sortie vélo, pour que le jour ne soit pas vide.
      sessions.push(build(0, {
        id: "demo-bike", name: "Vélo", discipline: "cardio", minutes: 40,
        moves: [{ name: "Vélo", category: "cardio", km: 18, min: 40 }],
      }));
    }
  }

  /* Une ligne de plan garde sa copie du modèle (repli si on le supprime) et
     son propre identifiant — `presetOf` apporte celui du modèle, d'où l'ordre. */
  const weekPlan = Object.fromEntries(Object.entries(WEEK).map(([k, ids]) => [
    k,
    ids.map((pid, i) => ({ ...presetOf(programById(pid)), id: `demo-wp-${k}-${i}`, presetId: pid })),
  ]));

  return {
    tao_sport_sessions: sessions,
    tao_sport_custom_presets: PROGRAMS.map(presetOf),
    tao_sport_week_plan: weekPlan,
    tao_sport_favorite_exercises: ["Développé couché", "Squat", "Tractions"],
    tao_sport_chart_exercise: "Développé couché",
  };
}

/* ═══ NOTES ═══════════════════════════════════════════════════════════════ */

function notesSeed() {
  const note = (n: number, created: number, updated: number, content: string, extra: Record<string, unknown> = {}) => ({
    id: 1_700_000_100_000 + n,
    content,
    createdAt: at(created, 9, 12),
    updatedAt: at(updated, 21, 40),
    ...extra,
  });
  return [
    note(1, -40, -2, `# Objectifs 2027

- [x] Passer le funded Topstep
- [ ] Courir un semi sous 1 h 45
- [ ] Lire 20 livres (12 pour l'instant)
- [ ] Partir 10 jours au Japon
- [ ] Mettre 20 % de côté chaque mois

> [!tip] Un objectif par trimestre, pas cinq en même temps.

#objectifs #perso`, { pinned: true }),

    note(2, -3, 0, `# Idées cadeaux Noël

- Maman : le coffret de thés de la rue des Martyrs
- Papa : [[Lecture — Atomic Habits]] ? Non, plutôt le livre sur la Normandie
- Léa : cours de céramique (bon cadeau)
- Paul : une bonne bouteille, budget 40 €
- [ ] Commander avant le 15 décembre

#cadeaux #famille`),

    note(3, -6, -1, `# Courses & repas de la semaine

| Jour | Midi | Soir |
| --- | --- | --- |
| Lundi | Bowl poulet riz | Soupe + omelette |
| Mardi | Restes | Saumon, patates douces |
| Mercredi | Salade lentilles | Pâtes pesto |
| Jeudi | Wrap dinde | Dîner chez Paul |

- [x] Œufs, poulet, saumon
- [x] Riz, lentilles, patates douces
- [ ] Fromage blanc, bananes
- [ ] Café en grains

#cuisine`),

    note(4, -12, -12, `# Lecture — Atomic Habits

Les habitudes sont les intérêts composés de l'amélioration personnelle.

## Ce que je retiens
1. Viser un système, pas un objectif.
2. Rendre l'habitude évidente, attrayante, facile, satisfaisante.
3. Changer d'identité : « je suis quelqu'un qui s'entraîne », pas « je veux m'entraîner ».

> Chaque action est un vote pour la personne que tu veux devenir.

À appliquer : préparer le sac de sport la veille, routine de trading avant 15 h 30.

#lecture #habitudes`),

    note(5, -9, -4, `# Week-end à Lisbonne

- Vols : départ vendredi 7 h 10, retour dimanche 21 h
- Logement : Alfama, près du Miradouro de Santa Luzia
- [ ] Réserver le restaurant à Bairro Alto
- [ ] Pastéis de Belém tôt le matin (avant la queue)
- [x] Prévenir Léa pour les clés

Budget estimé : ~450 € tout compris.

#voyage`),

    note(6, -20, -15, `# Journal du dimanche

Semaine correcte. Trois séances de sport sur quatre, aucune règle de trading
cassée — la première fois depuis un mois.

Ce qui a coincé : trop de téléphone le soir, couché après minuit deux fois.
Pour la semaine prochaine : écran coupé à 23 h, lecture à la place.

#journal #bilan`),

    note(7, -25, -25, `# Taille de position

Risque par trade fixé à 0,5 % du compte.

$$
\\text{contrats} = \\frac{\\text{capital} \\times 0{,}005}{\\text{stop (points)} \\times \\text{valeur du point}}
$$

Exemple : 50 000 $, stop de 20 points sur MNQ (2 $/pt) → $\\frac{250}{40} \\approx 6$ contrats.

#trading #risque`),
  ];
}

/* ═══ ÉLOQUENCE ═══════════════════════════════════════════════════════════ */

type EloqMode = "articulation" | "reading" | "speaking";

function eloquenceSeed() {
  const rand = rng(Number(day(0).replace(/-/g, "")) + 23);
  const SUMMARIES: Record<EloqMode, string[]> = {
    articulation: [
      "Consonnes nettes au début, les fins de mots s'effacent quand tu accélères.",
      "Bonne attaque des « T » et des « D », le rythme reste un peu haché.",
      "Articulation propre, même à vitesse haute : la série d'accélération paie.",
    ],
    reading: [
      "Lecture fluide, mais les pauses aux virgules sont trop courtes.",
      "Le texte est respecté, l'intonation reste plate sur les phrases longues.",
      "Belle lecture posée : les respirations tombent aux bons endroits.",
    ],
    speaking: [
      "Idée claire mais conclusion absente : tu t'arrêtes au lieu de finir.",
      "Structure en trois temps bien tenue, quelques « du coup » au milieu.",
      "Propos convaincant, exemple concret bien placé, débit maîtrisé.",
    ],
  };
  const STRENGTHS = ["Voix posée dès la première phrase", "Exemple concret bien choisi", "Bonne projection", "Plan annoncé et tenu"];
  const IMPROVEMENTS = ["Marquer une vraie pause avant la conclusion", "Moins de « du coup » en transition", "Finir les phrases sur une voix descendante"];
  const TIPS = ["Respire avant chaque idée nouvelle", "Compte deux temps de silence après une question", "Enregistre la même prise demain et compare"];

  // Du plus ancien au plus récent ; les scores montent doucement avec le temps.
  const plan: Array<[number, number, EloqMode]> = [
    [-20, 8, "articulation"], [-19, 8, "reading"], [-17, 19, "speaking"], [-15, 8, "articulation"],
    [-14, 9, "reading"], [-12, 19, "speaking"], [-10, 8, "articulation"], [-8, 20, "speaking"],
    [-7, 8, "reading"], [-5, 8, "articulation"], [-4, 19, "speaking"], [-3, 8, "reading"],
    [-2, 8, "articulation"], [-1, 20, "speaking"], [0, 7, "articulation"], [0, 7, "speaking"],
  ];
  const sessions = plan.map(([offset, hour, mode], i) => {
    const progress = i / (plan.length - 1);
    const s = (base: number) => Math.max(30, Math.min(95, Math.round(base + progress * 18 + (rand() - 0.5) * 10)));
    const scores: Record<string, number> = {
      structure: s(mode === "speaking" ? 58 : 64), vocabulary: s(62), clarity: s(60),
      confidence: s(55), diction: s(mode === "articulation" ? 63 : 60), rhythm: s(56),
    };
    if (mode === "reading") scores.fidelity = s(78);
    const vals = Object.values(scores);
    const overall = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    const fillerCount = Math.max(0, Math.round(7 - progress * 5 + (rand() - 0.5) * 3));
    const status = (good: number) => (rand() < good ? "ok" : rand() < 0.6 ? "warn" : "bad");
    const pick = <T,>(list: T[], n: number) => list.slice().sort(() => rand() - 0.5).slice(0, n);
    return {
      id: `demo-eloq-${i}`,
      date: at(offset, hour, 15 + i),
      mode,
      overall,
      scores,
      wpm: Math.round(185 - progress * 35 + (rand() - 0.5) * 12),
      fillerCount,
      checkStatus: {
        pace: status(0.35 + progress * 0.5), silences: status(0.3 + progress * 0.5),
        noise: status(0.4 + progress * 0.4), endings: status(0.4 + progress * 0.45),
      },
      summary: SUMMARIES[mode][Math.min(2, Math.floor(progress * 3))],
      strengths: pick(STRENGTHS, 2),
      improvements: pick(IMPROVEMENTS, 2),
      tips: pick(TIPS, 1),
      vocabSuggestions: mode === "speaking"
        ? [{ original: "c'est un truc important", better: "c'est un enjeu décisif" }, { original: "faire un choix", better: "trancher" }]
        : [],
      // Aucun enregistrement réel : `audioPath` nul masque le lecteur, qui irait
      // chercher le fichier dans Supabase Storage.
      audioPath: null, audioMetrics: null, audioScores: null, voiceAnalysis: null,
    };
  });
  const todayCount = plan.filter(([offset]) => offset === 0).length;

  return {
    sessions: sessions.reverse(), // la page range du plus récent au plus ancien
    reps: {
      [day(0)]: { "cons-t": 20, "cons-d": 20, "cons-b": 12, "tw-tt-chasseurs-accelerate": 10 },
      [day(-1)]: { "cons-t": 20, "cons-d": 20, "cons-b": 20, "cons-p": 20, "tw-tt-dindon-accelerate": 10 },
      [day(-2)]: { "cons-t": 20, "cons-p": 8 },
    },
    /* Le bilan du jour est fourni d'avance, avec le bon nombre de prises : sans
       lui, le coach le génère tout seul au montage — un appel à l'IA. */
    dailyReviews: {
      [day(0)]: {
        generatedAt: at(0, 7, 50),
        sessionCount: todayCount,
        summary: "Deux prises ce matin, régulières. Le débit se pose enfin, les fins de phrases tiennent mieux qu'il y a deux semaines.",
        priority: "Marquer une pause franche avant chaque conclusion.",
        dayPlan: [
          "Une lecture à voix haute à 70 % de ton débit naturel",
          "Trois prises de 60 secondes sur un sujet tiré au sort",
          "Réécouter la dernière prise et compter les « du coup »",
        ],
        weekPlan: [
          "Articulation chaque matin, cinq minutes",
          "Deux prises « Parole » par jour, structure en trois temps",
          "Vendredi : une prise de trois minutes, à comparer avec celle de lundi",
        ],
        axisReview: {
          structure: "Plan annoncé, mais la conclusion arrive sans prévenir.",
          rhythm: "Plus de variations qu'avant ; les silences restent courts.",
          confidence: "Moins d'hésitations en début de phrase.",
        },
      },
    },
  };
}

/* ═══ CONVERSATION (magasin `communication`) ══════════════════════════════ */

function communicationSeed() {
  const faits: Array<{ id: string; date: string; drillId: string }> = [];
  const fait = (offset: number, drillId: string) =>
    faits.push({ id: `demo-f${offset}-${drillId}`, date: day(offset), drillId });
  // Cinq semaines de parcours : les deux premières en phase 1, la suite en phase 2.
  for (let offset = -34; offset <= 0; offset++) {
    // Deux trous anciens ; les neuf derniers jours sont continus (série visible).
    if (offset === -27 || offset === -18 || offset === -12) continue;
    fait(offset, "lecture");
    fait(offset, "virelangues");
    if (offset === 0) continue; // la séance du jour est entamée, pas finie
    fait(offset, offset < -20 ? "cinq-reponses" : offset % 2 ? "trente-secondes" : "groupes-de-mots");
    if (offset % 3 === 0) fait(offset, "debrief");
    if (offset % 4 === 0) fait(offset, "journal");
  }

  const evaluations = [-28, -21, -14, -7].map((offset, i) => ({
    semaine: lundiDe(day(offset)),
    scores: {
      clarte: 3 + i, debit: 2 + i, formulation: 4 + Math.ceil(i / 2), conversation: 5,
      storytelling: 3 + Math.floor(i / 2), groupes: 2 + Math.floor(i / 2), humour: 5, confiance: 4 + Math.floor(i / 2),
    },
  }));

  return {
    phase: 2,
    debut: day(-34),
    faits,
    preuves: [
      { id: "demo-p1", date: day(-1), texte: "Réunion d'équipe : j'ai posé ma question sans m'excuser d'abord.", skill: "confiance" },
      { id: "demo-p2", date: day(-3), texte: "Tenu un silence de trois secondes avant de répondre au client, il a précisé de lui-même.", skill: "debit" },
      { id: "demo-p3", date: day(-6), texte: "Au dîner, raconté l'histoire du vol annulé en moins d'une minute — tout le monde a ri.", skill: "storytelling" },
      { id: "demo-p4", date: day(-10), texte: "Relancé Paul sur son nouveau boulot au lieu de parler du mien.", skill: "conversation" },
      { id: "demo-p5", date: day(-15), texte: "Une seule idée par phrase pendant tout l'appel avec la banque.", skill: "clarte" },
    ],
    mots: [
      { id: "demo-m1", date: day(-4), mot: "Trancher", definition: "Décider nettement entre deux options.", synonymes: "décider, arbitrer", contraire: "tergiverser", phrase: "Il faut trancher avant vendredi.", replique: "On tranche maintenant ou on en reparle lundi ?", utiliseLe: day(-2) },
      { id: "demo-m2", date: day(-11), mot: "Ténu", definition: "Très mince, à peine perceptible.", synonymes: "fin, léger", contraire: "épais, flagrant", phrase: "L'écart est ténu, mais il existe.", replique: "", utiliseLe: null },
      { id: "demo-m3", date: day(-18), mot: "Pérenne", definition: "Qui dure longtemps.", synonymes: "durable, stable", contraire: "éphémère", phrase: "Une habitude pérenne vaut mieux qu'un effort héroïque.", replique: "", utiliseLe: day(-16) },
    ],
    histoires: [
      {
        id: "demo-h1", date: day(-8), titre: "Le vol annulé à Porto",
        contexte: "Retour de week-end, aéroport de Porto, 22 h.", objectif: "Rentrer pour une réunion à 9 h.",
        probleme: "Vol annulé, plus aucun hôtel libre.", escalade: "Le seul bus de nuit part dans dix minutes, à l'autre bout du terminal.",
        resultat: "Arrivé à 8 h 40, en costume froissé — réunion tenue.", racontee: 3,
      },
      {
        id: "demo-h2", date: day(-20), titre: "Mon premier compte financé",
        contexte: "Six mois d'évaluations ratées.", objectif: "Passer enfin une évaluation.",
        probleme: "À deux jours de la fin, je suis à 200 $ de la règle de drawdown.", escalade: "Le marché ouvre sur un gap énorme.",
        resultat: "Je ne trade pas de la journée. Évaluation passée le lendemain.", racontee: 1,
      },
    ],
    travaux: [
      {
        id: "demo-t1", date: day(-4), drillId: "journal", matiere: "",
        reponses: [
          "Léa, au téléphone, de son déménagement.", "Quand elle a parlé de son nouveau quartier.",
          "« Qu'est-ce qui t'a fait choisir celui-là ? »", "Que j'ai hésité à déménager l'an dernier.",
          "Un peu vite au début.", "Non.", "Poser une question ouverte de plus.",
        ],
      },
      {
        id: "demo-t2", date: day(-8), drillId: "journal", matiere: "",
        reponses: [
          "Collègues, à la pause, du match d'hier.", "Quand la discussion est passée au foot anglais.",
          "« Tu le suis depuis longtemps ? »", "", "Phrases trop longues sur la fin.", "Un peu, au début.", "Entrer plus tôt dans la discussion.",
        ],
      },
    ],
    debriefs: [-1, -3, -6, -9, -12, -15].map((offset, i) => ({
      id: `demo-d${i}`,
      date: day(offset),
      fautes: i < 2 ? ["accelere"] : i < 4 ? ["accelere", "recommence"] : ["accelere", "comble", "recommence"],
      mesures: {
        debit: Math.max(2, 7 - i), clarte: Math.max(3, 7 - Math.floor(i / 2)), mots: 6,
        abandons: 1 + i, repetitions: 2 + Math.floor(i / 2), bequilles: 2 + i * 2,
      },
      note: i === 0 ? "Bien mieux quand je pense à la pause avant de répondre." : "",
      simulationId: null,
    })),
    missions: [
      { id: "demo-mi1", date: day(-1), texte: "Poser une question ouverte à un inconnu (caissier, voisin…).", phase: 2, statut: "en cours", regleLe: null },
      { id: "demo-mi2", date: day(-4), texte: "Prendre la parole en premier à la réunion d'équipe.", phase: 2, statut: "faite", regleLe: day(-3) },
      { id: "demo-mi3", date: day(-9), texte: "Raconter une histoire de moins d'une minute au dîner.", phase: 2, statut: "faite", regleLe: day(-8) },
      { id: "demo-mi4", date: day(-16), texte: "Tenir trois secondes de silence avant de répondre.", phase: 1, statut: "ratee", regleLe: day(-15) },
    ],
    evaluations,
  };
}

/* ═══ ÉTUDE ═══════════════════════════════════════════════════════════════ */

function studySeed() {
  const folders = [
    { id: "demo-sf-pa", name: "Price action", parentId: null, createdAt: at(-40, 10) },
    { id: "demo-sf-liq", name: "Liquidité", parentId: "demo-sf-pa", createdAt: at(-38, 10) },
    { id: "demo-sf-fvg", name: "Fair Value Gaps", parentId: "demo-sf-pa", createdAt: at(-30, 10) },
    { id: "demo-sf-risk", name: "Gestion du risque", parentId: null, createdAt: at(-35, 10) },
    { id: "demo-sf-psy", name: "Psychologie", parentId: null, createdAt: at(-33, 10) },
  ];
  const note = (
    id: string, folderId: string | null, title: string, status: "todo" | "learning" | "mastered",
    created: number, updated: number, content: string, extra: Record<string, unknown> = {},
  ) => ({
    id, folderId, title, content, status, videos: [], links: [], images: [], tradeIds: [],
    createdAt: at(created, 11), updatedAt: at(updated, 18, 20), ...extra,
  });
  const notes = [
    note("demo-sn-1", "demo-sf-liq", "Prise de liquidité avant l'ouverture NY", "learning", -20, -1,
      `## Idée
Les plus hauts / plus bas de la session de Londres servent d'aimant avant 15 h 30.

## Ce que je cherche
- Un balayage net du niveau, mèche longue
- Un retour rapide sous / au-dessus du niveau
- Une entrée sur le premier retracement

## À vérifier
Sur 20 cas du journal, combien ont donné au moins 2R ?`,
      { tradeIds: [demoTradeId(1), demoTradeId(2)], links: [{ id: "demo-sl-1", label: "Calendrier économique", url: "https://www.forexfactory.com/calendar" }] }),
    note("demo-sn-2", "demo-sf-fvg", "FVG : quand il tient, quand il casse", "learning", -18, -3,
      `Un FVG dans le sens de la tendance de fond tient bien plus souvent.

1. Tendance H1 haussière → je n'achète que les FVG haussiers.
2. FVG comblé à plus de 50 % → l'idée est invalidée.
3. Pas d'entrée dans les 10 minutes qui suivent une annonce.`),
    note("demo-sn-3", "demo-sf-fvg", "Inverse FVG — définition", "mastered", -26, -12,
      `Un FVG traversé franchement change de rôle : l'ancien support devient résistance.
Le signal ne vaut que si la clôture se fait au-delà, pas une simple mèche.`),
    note("demo-sn-4", "demo-sf-risk", "Règles de taille de position", "mastered", -34, -9,
      `- 0,5 % du compte par trade, jamais plus de 1,5 % par jour
- Après deux pertes d'affilée : stop pour la journée
- Pas d'ajout à une position perdante`),
    note("demo-sn-5", "demo-sf-risk", "Drawdown des prop firms", "learning", -14, -6,
      `Le drawdown suiveur se calcule sur le plus haut du compte **en intraday** chez certaines firmes.
Conséquence : un gain latent non pris réduit la marge du lendemain.`,
      { links: [{ id: "demo-sl-2", label: "Règles Apex", url: "https://apextraderfunding.com" }] }),
    note("demo-sn-6", "demo-sf-psy", "Revenge trading : mes déclencheurs", "learning", -10, -2,
      `- Perte sur le premier trade de la session
- Trade raté par hésitation, puis le prix part sans moi
- Fatigue (moins de 6 h de sommeil)

Parade : se lever, marcher 5 minutes, relire le plan.`),
    note("demo-sn-7", "demo-sf-psy", "Livre — Trading in the Zone", "todo", -5, -5,
      `Notes à prendre chapitre par chapitre. Commencer par le chapitre 7 (les cinq vérités).`),
    note("demo-sn-8", null, "Questions pour le prochain coaching", "todo", -2, 0,
      `- Comment noter les setups que je ne prends pas ?
- Journal vocal ou écrit ?`),
  ];

  // Temps d'étude sur deux semaines, dont un peu aujourd'hui : l'accueil affiche « cette semaine ».
  const sessions: Array<{ id: string; start: string; end: string }> = [];
  const spans: Array<[number, number, number, number]> = [
    [-13, 9, 0, 45], [-12, 20, 30, 35], [-10, 9, 15, 60], [-9, 21, 0, 25], [-7, 9, 0, 50],
    [-6, 20, 45, 40], [-5, 9, 30, 30], [-3, 9, 0, 55], [-2, 21, 0, 35], [-1, 9, 10, 40], [0, 8, 30, 25],
  ];
  spans.forEach(([offset, h, m, min], i) => {
    const start = new Date(at(offset, h, m));
    sessions.push({ id: `demo-ss-${i}`, start: start.toISOString(), end: new Date(start.getTime() + min * 60000).toISOString() });
  });

  return { version: 1, folders, notes, sessions, running: null };
}

/* ═══ RÉVISIONS (FSRS) ════════════════════════════════════════════════════ */

/* L'historique n'est pas écrit à la main : on rejoue de vraies réponses jour
   par jour avec le moteur lui-même (`answerCard`). Des états FSRS inventés
   seraient incohérents entre stabilité, échéance et journal — et la page les
   recalcule tous. */
function srsSeed(): SrsStore {
  const rand = rng(Number(day(0).replace(/-/g, "")) + 37);
  let store = emptySrsStore();
  store.decks = [
    { id: "demo-deck-en", name: "Anglais — vocabulaire", color: "blue", createdAt: at(-24, 10) },
    { id: "demo-deck-tr", name: "Trading — concepts", color: "green", createdAt: at(-24, 10) },
    { id: "demo-deck-cg", name: "Culture générale", color: "orange", createdAt: at(-20, 10) },
  ];
  type Spec = { deckId: string; kind: "basic" | "reversed" | "cloze"; front: string; back?: string; tags?: string[] };
  const specs: Spec[] = [
    { deckId: "demo-deck-en", kind: "reversed", front: "to hedge", back: "se couvrir (contre un risque)" },
    { deckId: "demo-deck-en", kind: "reversed", front: "a shortfall", back: "un manque, un déficit" },
    { deckId: "demo-deck-en", kind: "reversed", front: "to fade (a move)", back: "jouer contre un mouvement" },
    { deckId: "demo-deck-en", kind: "reversed", front: "thorough", back: "minutieux, approfondi" },
    { deckId: "demo-deck-en", kind: "reversed", front: "to tread carefully", back: "avancer prudemment" },
    { deckId: "demo-deck-en", kind: "reversed", front: "a windfall", back: "une aubaine, un gain inattendu" },
    { deckId: "demo-deck-tr", kind: "basic", front: "Qu'est-ce qu'un Fair Value Gap ?", back: "Un déséquilibre de trois bougies : la mèche de la 1re et celle de la 3e ne se recouvrent pas.", tags: ["ict"] },
    { deckId: "demo-deck-tr", kind: "cloze", front: "Valeur du point : {{c1::2 $}} sur MNQ, {{c2::20 $}} sur NQ.", tags: ["futures"] },
    { deckId: "demo-deck-tr", kind: "basic", front: "Que mesure le ratio R ?", back: "Le gain (ou la perte) rapporté au risque initial du trade." },
    { deckId: "demo-deck-tr", kind: "cloze", front: "La session de New York ouvre à {{c1::15 h 30}} heure de Paris.", tags: ["sessions"] },
    { deckId: "demo-deck-tr", kind: "basic", front: "Drawdown suiveur (trailing) : sur quoi se cale-t-il ?", back: "Sur le plus haut atteint par le compte, souvent en intraday." },
    { deckId: "demo-deck-cg", kind: "basic", front: "Capitale de l'Australie ?", back: "Canberra" },
    { deckId: "demo-deck-cg", kind: "cloze", front: "La bataille de {{c1::Marignan}} a eu lieu en {{c2::1515}}." },
    { deckId: "demo-deck-cg", kind: "basic", front: "Auteur de « L'Étranger » ?", back: "Albert Camus (1942)" },
    { deckId: "demo-deck-cg", kind: "basic", front: "Vitesse de la lumière dans le vide ?", back: "≈ 300 000 km/s" },
    { deckId: "demo-deck-cg", kind: "cloze", front: "Le plus long fleuve de France est {{c1::la Loire}}." },
    // Les dernières n'arrivent qu'aujourd'hui : elles forment les « nouvelles » de la file du jour.
    { deckId: "demo-deck-en", kind: "reversed", front: "leverage", back: "effet de levier" },
    { deckId: "demo-deck-tr", kind: "basic", front: "Qu'est-ce qu'un order block ?", back: "La dernière bougie opposée avant un déplacement impulsif." },
    { deckId: "demo-deck-cg", kind: "basic", front: "Plus haut sommet d'Europe occidentale ?", back: "Le mont Blanc (4 806 m)" },
  ];
  const START = -21;
  const LATE = specs.length - 3;
  const introDay = (i: number) => (i >= LATE ? 0 : START + Math.floor(i / 2) * 2);

  const answer = (when: Date) => {
    for (const card of store.cards) {
      if (card.suspended || new Date(card.due) > when) continue;
      if (card.buriedUntil && new Date(card.buriedUntil) > when) continue;
      const r = rand();
      const rating: Rating = r < 0.1 ? 1 : r < 0.22 ? 2 : r > 0.9 ? 4 : 3;
      const res = answerCard(store, card.id, rating, when, 4000 + Math.round(rand() * 9000));
      if (res) store = { ...store, cards: res.cards, log: res.log };
    }
  };

  for (let offset = START; offset <= 0; offset++) {
    const base = new Date(at(offset, 19, 0));
    specs.forEach((spec, i) => {
      if (introDay(i) !== offset) return;
      const { note, cards } = createNote(spec, base);
      store = { ...store, notes: [...store.notes, note], cards: [...store.cards, ...cards] };
    });
    if (offset === 0) break; // aujourd'hui : rien de révisé, la file attend
    // Quatre passages espacés d'un quart d'heure : de quoi franchir les paliers
    // d'apprentissage (en minutes) le jour même, comme une vraie séance.
    for (let pass = 0; pass < 4; pass++) answer(new Date(base.getTime() + pass * 15 * 60000));
  }
  return store;
}

/* ═══ LECTURE ═════════════════════════════════════════════════════════════ */

function booksSeed() {
  const book = (
    n: number, title: string, author: string, category: string, status: string, priority: string,
    totalPages: number, currentPage: number, notes = "", created = -60,
  ) => ({ id: 1_700_000_200_000 + n, title, author, category, status, priority, totalPages, currentPage, notes, createdAt: at(created, 12) });
  return [
    book(1, "Trading in the Zone", "Mark Douglas", "trading", "reading", "must_read", 240, 132,
      "Les cinq vérités fondamentales, chapitre 7. Relire avant chaque mois de trading.", -20),
    book(2, "Le Mythe de Sisyphe", "Albert Camus", "philosophy", "reading", "normal", 190, 64, "", -12),
    book(3, "Atomic Habits", "James Clear", "personal_dev", "done", "important", 320, 320,
      "Système > objectifs. Préparer l'environnement plutôt que compter sur la volonté.", -90),
    book(4, "Thinking, Fast and Slow", "Daniel Kahneman", "psychology", "done", "important", 500, 500,
      "Biais d'ancrage et aversion à la perte : directement applicables au trading.", -150),
    book(5, "Market Wizards", "Jack D. Schwager", "trading", "done", "normal", 460, 460, "", -200),
    book(6, "Zero to One", "Peter Thiel", "business", "toRead", "normal", 210, 0, "", -8),
    book(7, "Les Quatre Accords toltèques", "Don Miguel Ruiz", "personal_dev", "toRead", "can_wait", 130, 0, "", -30),
    book(8, "Reminiscences of a Stock Operator", "Edwin Lefèvre", "trading", "toRead", "must_read", 300, 0, "", -4),
  ];
}

/* ═══ Export ══════════════════════════════════════════════════════════════ */

export const personalSeeds: Record<string, unknown> = {
  ...sportSeeds(),
  tao_notes: notesSeed(),
  [ELOQ_STORAGE_KEY]: eloquenceSeed(),
  [COMM_KEY]: communicationSeed(),
  tao_study: studySeed(),
  tao_srs: srsSeed(),
  tao_books: booksSeed(),
  // L'encart d'introduction est replié : la démo montre la liste, pas le mode d'emploi.
  tao_reading_show_intro: false,
};
