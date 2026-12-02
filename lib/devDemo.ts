/**
 * Compte démo local : un faux utilisateur et des données inventées dans toutes
 * les sections (agenda Google, trades, habitudes, patrimoine…).
 *
 * En local, ni la connexion Supabase ni l'OAuth Google n'aboutissent (les URL
 * de retour enregistrées sont celles du déploiement) : sans ce compte, on ne
 * voit que des écrans vides, et on ne retouche pas un visuel qu'on ne voit pas.
 *
 * On y entre depuis /login avec `DEMO_CREDENTIALS`, on en sort par le bouton
 * « Revenir à mon compte » de la coquille. Trois verrous :
 *  - un build de développement — en production, `NODE_ENV` est remplacé à la
 *    compilation et tout le code démo devient du code mort ;
 *  - `NEXT_PUBLIC_DEMO=1` dans `.env.local` ;
 *  - le drapeau `tao_demo_mode` posé par la connexion démo.
 *
 * Les données démo ne se mêlent jamais aux vraies : `useCloudState` préfixe
 * ses clés par `demo:` (cf. `demoKey`), et rien ne part vers Supabase. Le jeu
 * de départ vient de `lib/demo/seeds` ; pour le régénérer, se déconnecter de
 * la démo — la sortie efface tout ce qui porte le préfixe.
 */

import type { User } from "@supabase/supabase-js";

const MODE_KEY = "tao_demo_mode";
const DEMO_PREFIX = "demo:";
const STORE_KEY = "tao_demo_gcal";

export const DEMO_CREDENTIALS = { email: "demo@tao.local", password: "demo1234" };

/** Le compte démo existe-t-il dans ce build ? (pas : est-on dedans) */
export function demoAllowed(): boolean {
  return process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_DEMO === "1";
}

export function isDemoMode(): boolean {
  if (!demoAllowed() || typeof window === "undefined") return false;
  try { return localStorage.getItem(MODE_KEY) === "1"; } catch { return false; }
}

export function isDemoCredentials(email: string, password: string): boolean {
  return demoAllowed()
    && email.trim().toLowerCase() === DEMO_CREDENTIALS.email
    && password === DEMO_CREDENTIALS.password;
}

/** Clé localStorage d'une donnée de `useCloudState`, selon le compte. */
export function demoKey(storageKey: string): string {
  return isDemoMode() ? DEMO_PREFIX + storageKey : storageKey;
}

/* Cloison du localStorage. Plusieurs pages lisent et écrivent leurs clés
   `tao_*` directement, sans passer par `useCloudState` : en démo, elles
   afficheraient les vraies données du navigateur — ou pire, y écriraient des
   stratégies et des notes inventées. Plutôt que de corriger chaque page, on
   redirige à la source toute clé de l'app vers son double `demo:`.
   Restent hors cloison : les clés déjà préfixées, celles du mode démo
   lui-même, et tout ce qui n'est pas à l'app (session Supabase, thème…).
   `key()`/`length` ne sont pas réécrits : une page qui BALAIE les clés voit les
   vraies noms, et ne trouve donc rien — un vide plutôt qu'une fuite. */
const APP_KEY = /^(tao[_-]|apex_|tr4de)/;
const OUTSIDE = new Set([MODE_KEY, "tao_demo_gcal"]);

function partition() {
  const proto = Storage.prototype as Storage & { __taoDemo?: boolean };
  if (proto.__taoDemo) return;
  proto.__taoDemo = true;
  const wrap = (k: string) => (APP_KEY.test(k) && !OUTSIDE.has(k) ? DEMO_PREFIX + k : k);
  const { getItem, setItem, removeItem } = proto;
  proto.getItem = function (k: string) { return getItem.call(this, wrap(String(k))); };
  proto.setItem = function (k: string, v: string) { return setItem.call(this, wrap(String(k)), v); };
  proto.removeItem = function (k: string) { return removeItem.call(this, wrap(String(k))); };
}

// Posée dès le chargement du module — devDemo est importé par useCloudState
// et le fournisseur d'auth, donc avant toute page.
if (isDemoMode()) partition();
/* Hors démo, on balaie les restes : quelques écritures différées (synchro
   débouncée, sauvegarde à la fermeture) partent encore APRÈS la sortie, et
   rouvriraient la démo suivante sur un état à moitié modifié. */
else if (demoAllowed() && typeof window !== "undefined") purgeDemoKeys();

/** Pose le jeu de départ sans écraser ce qui a déjà été modifié en démo.
 *  Import dynamique : le jeu (des centaines d'opérations bancaires générées)
 *  n'a rien à faire dans le bundle principal, et hors démo on ne le charge
 *  jamais. Il casse aussi les boucles d'import seeds → lib → useCloudState. */
export async function seedDemoStores() {
  if (!isDemoMode()) return;
  const { DEMO_SEEDS } = await import("@/lib/demo/seeds");
  for (const [key, value] of Object.entries(DEMO_SEEDS)) {
    try {
      if (localStorage.getItem(DEMO_PREFIX + key) == null) {
        localStorage.setItem(DEMO_PREFIX + key, JSON.stringify(value));
      }
    } catch {}
  }
}

export async function enterDemo() {
  if (!demoAllowed()) return;
  try { localStorage.setItem(MODE_KEY, "1"); } catch {}
  partition();
  await seedDemoStores();
}

function purgeDemoKeys() {
  try {
    localStorage.removeItem(STORE_KEY);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DEMO_PREFIX)) localStorage.removeItem(k);
    }
  } catch {}
}

/** Sortie : on efface la démo entière, pour repartir propre la prochaine fois. */
export function exitDemo() {
  try { localStorage.removeItem(MODE_KEY); } catch {}
  purgeDemoKeys();
}

export const DEMO_USER = {
  id: "00000000-0000-4000-8000-000000000000",
  aud: "authenticated",
  role: "authenticated",
  email: "demo@tao.local",
  app_metadata: {},
  user_metadata: { full_name: "Démo" },
  created_at: new Date(0).toISOString(),
} as unknown as User;


export const DEMO_CALENDARS = [
  { id: "primary", title: "Perso", description: "", color: null, primary: true, readOnly: false, timeZone: null },
  { id: "demo-travail", title: "Travail", description: "", color: null, primary: false, readOnly: false, timeZone: null },
  { id: "demo-feries", title: "Jours fériés", description: "", color: null, primary: false, readOnly: true, timeZone: null },
];

interface DemoEvent {
  id: string;
  calendarId: string;
  summary: string;
  description: string;
  location: string;
  colorId: string | null;
  allDay: boolean;
  start: string;
  end: string;
  isTask: boolean;
  done: boolean;
  [k: string]: unknown;
}

interface DemoTask {
  id: string;
  title: string;
  notes: string;
  due: string | null;
  completed: boolean;
}

interface DemoStore {
  week: string;
  events: DemoEvent[];
  tasks: DemoTask[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

let seq = 0;
const newId = (p: string) => `demo-${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/* Jeu de départ pensé pour éprouver la mise en page, pas pour faire joli :
   des blocs de 15 min et de 4 h, des chevauchements à deux et à trois, des
   titres trop longs, des journées entières, des tâches cochées ou non, et
   des évènements dans le passé comme dans le futur de la semaine. */
function seed(): DemoStore {
  const mon = mondayOf(new Date());
  const at = (day: number, h: number, m = 0) => {
    const d = new Date(mon);
    d.setDate(d.getDate() + day);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const date = (day: number) => {
    const d = new Date(mon);
    d.setDate(d.getDate() + day);
    return dayStr(d);
  };
  const ev = (
    day: number, sh: number, sm: number, eh: number, em: number,
    summary: string, colorId: string | null, extra: Partial<DemoEvent> = {},
  ): DemoEvent => ({
    id: newId("ev"), calendarId: "primary", summary, description: "", location: "",
    colorId, allDay: false, start: at(day, sh, sm), end: at(day, eh, em),
    isTask: false, done: false, ...extra,
  });
  const allDay = (from: number, to: number, summary: string, colorId: string | null, calendarId = "primary"): DemoEvent => ({
    id: newId("ad"), calendarId, summary, description: "", location: "", colorId,
    allDay: true, start: date(from), end: date(to + 1), isTask: false, done: false,
  });

  const events: DemoEvent[] = [];
  // Routine de chaque jour ouvré : de quoi remplir les matinées et les soirées.
  for (let d = 0; d < 5; d++) {
    events.push(ev(d, 7, 30, 8, 0, "Réveil + sport", "2"));
    events.push(ev(d, 9, 0, 9, 15, "Point marché", "9"));
    events.push(ev(d, 15, 30, 17, 30, "Session trading NY", "11", { calendarId: "demo-travail" }));
  }
  events.push(
    ev(0, 10, 0, 12, 0, "Revue hebdomadaire des trades et du journal", "7", { calendarId: "demo-travail", location: "Bureau" }),
    ev(0, 12, 30, 13, 30, "Déjeuner", "5"),
    ev(1, 10, 0, 11, 0, "Appel prop firm", "3", { calendarId: "demo-travail" }),
    ev(1, 10, 30, 11, 30, "Chevauchement A", "4"),
    ev(1, 10, 45, 12, 0, "Chevauchement B — titre volontairement très long pour tester la troncature", "6"),
    ev(2, 13, 0, 17, 0, "Bloc de travail profond", "1", { calendarId: "demo-travail" }),
    ev(2, 18, 0, 18, 15, "Appel rapide", "8"),
    ev(3, 11, 0, 12, 0, "Préparer le backtest", null, { isTask: true }),
    ev(3, 12, 0, 12, 30, "Envoyer le récap", null, { isTask: true, done: true }),
    ev(3, 19, 0, 21, 30, "Dîner chez Paul", "4", { location: "Paris 11e" }),
    ev(4, 10, 0, 10, 30, "Dentiste", "10"),
    ev(4, 20, 0, 23, 30, "Cinéma", "6"),
    ev(5, 10, 0, 12, 0, "Course longue", "2"),
    ev(5, 14, 0, 18, 0, "Marché + courses", "5"),
    ev(6, 11, 0, 13, 0, "Brunch", "4"),
    ev(6, 17, 0, 18, 0, "Préparer la semaine", "9", { isTask: true }),
  );
  events.push(
    allDay(2, 2, "Anniversaire de Léa", "4"),
    allDay(3, 5, "Conférence Fintech", "7", "demo-travail"),
    allDay(4, 4, "Jour férié (fictif)", "8", "demo-feries"),
  );
  // La semaine suivante et la précédente, plus légères : la vue mois n'est pas vide.
  for (const w of [-7, 7, 14]) {
    events.push(
      ev(w + 1, 9, 0, 10, 0, "Réunion d'équipe", "7", { calendarId: "demo-travail" }),
      ev(w + 3, 15, 30, 17, 30, "Session trading NY", "11", { calendarId: "demo-travail" }),
      ev(w + 5, 10, 0, 12, 0, "Course longue", "2"),
    );
  }

  const tasks: DemoTask[] = [
    { id: newId("t"), title: "Relire le plan de trading", notes: "", due: `${date(0)}T00:00:00.000Z`, completed: false },
    { id: newId("t"), title: "Payer la facture internet", notes: "", due: `${date(-2)}T00:00:00.000Z`, completed: false },
    { id: newId("t"), title: "Réserver le restaurant", notes: "", due: `${date(2)}T00:00:00.000Z`, completed: false },
    { id: newId("t"), title: "Ranger le bureau", notes: "", due: `${date(1)}T00:00:00.000Z`, completed: true },
  ];

  return { week: dayStr(mon), events, tasks };
}

function load(): DemoStore {
  const week = dayStr(mondayOf(new Date()));
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoStore;
      if (s?.week === week && Array.isArray(s.events) && Array.isArray(s.tasks)) return s;
    }
  } catch {}
  const s = seed();
  save(s);
  return s;
}

function save(s: DemoStore) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch {}
}

/** Même forme que ce que rend `/api/google-calendar/events` (cf. flattenEvent). */
function flat(e: DemoEvent) {
  return {
    htmlLink: "", status: "confirmed", recurringEventId: null, guests: [],
    transparency: "opaque", visibility: "default", reminders: null, hangoutLink: null,
    ...e,
  };
}

export const demoCalendar = {
  async fetchEvents(timeMin: string, timeMax: string, calendarIds: string[]) {
    const lo = new Date(timeMin).getTime();
    const hi = new Date(timeMax).getTime();
    const ids = new Set(calendarIds);
    return load().events
      .filter((e) => ids.has(e.calendarId))
      .filter((e) => new Date(e.end).getTime() > lo && new Date(e.start).getTime() < hi)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(flat);
  },

  async mutateEvent(action: string, payload: { eventId?: string; event?: any; calendarId?: string }) {
    const s = load();
    const { eventId, event } = payload;
    const idx = eventId ? s.events.findIndex((e) => e.id === eventId) : -1;
    if (action === "delete") {
      if (idx >= 0) s.events.splice(idx, 1);
      save(s);
      return { ok: true };
    }
    if (action === "get") {
      const e = s.events[idx];
      return { ok: true, event: e ? { id: e.id, recurrence: null, start: { dateTime: e.start }, end: { dateTime: e.end } } : null };
    }
    if (action === "setDone") {
      if (idx >= 0) s.events[idx].done = !!event?.done;
      save(s);
      return { ok: true };
    }
    // create / update — les champs que la route Google retient, rien de plus.
    const fields = {
      summary: event?.summary || "(Sans titre)",
      description: event?.description || "",
      location: event?.location || "",
      colorId: event?.colorId || null,
      allDay: !!event?.allDay,
      start: event?.start,
      end: event?.end,
      isTask: !!event?.isTask,
      done: !!event?.done,
    };
    let saved: DemoEvent;
    if (action === "update" && idx >= 0) {
      saved = { ...s.events[idx], ...fields };
      s.events[idx] = saved;
    } else {
      saved = { id: newId("ev"), calendarId: payload.calendarId || "primary", ...fields };
      s.events.push(saved);
    }
    save(s);
    return { ok: true, event: { id: saved.id } };
  },

  async callTasks(action: string, payload: { task?: any; taskId?: string } = {}) {
    const s = load();
    const { task, taskId } = payload;
    const idx = taskId ? s.tasks.findIndex((t) => t.id === taskId) : -1;
    if (action === "list") return { tasks: s.tasks };
    if (action === "create") {
      const t: DemoTask = { id: newId("t"), title: task?.title || "(Sans titre)", notes: task?.notes || "", due: task?.due || null, completed: false };
      s.tasks.push(t);
      save(s);
      return { ok: true, task: t };
    }
    if (idx < 0) return { ok: true };
    if (action === "update") s.tasks[idx] = { ...s.tasks[idx], title: task?.title, notes: task?.notes || "", due: task?.due || null };
    else if (action === "toggle") s.tasks[idx].completed = !!task?.completed;
    else if (action === "delete") s.tasks.splice(idx, 1);
    save(s);
    return { ok: true, task: s.tasks[idx] };
  },
};

/* ─────────────── Comptes et trades fictifs ───────────────
   Même forme que les lignes de `trading_accounts` et `apex_trades` : les
   hooks les traitent comme s'ils sortaient de Supabase (frais, P&L net…).
   Recalculés à chaque chargement autour de la date du jour — rien n'est
   écrit dans `tao_trades`, qui reste le cache des vrais trades. */

export const DEMO_ACCOUNTS = [
  {
    id: "00000000-0000-4000-8000-0000000000a1", user_id: DEMO_USER.id,
    name: "Apex 50K", broker: "Tradovate", account_type: "eval", eval_account_size: 50000,
    created_at: new Date(Date.now() - 60 * 86400000).toISOString(),
  },
  {
    id: "00000000-0000-4000-8000-0000000000a2", user_id: DEMO_USER.id,
    name: "Topstep 100K", broker: "Tradovate", account_type: "funded", eval_account_size: 100000,
    created_at: new Date(Date.now() - 90 * 86400000).toISOString(),
  },
];

const SYMBOLS = [
  { symbol: "MNQ", pv: 2, price: 21500, tick: 0.25 },
  { symbol: "NQ", pv: 20, price: 21500, tick: 0.25 },
  { symbol: "MES", pv: 5, price: 6050, tick: 0.25 },
  { symbol: "ES", pv: 50, price: 6050, tick: 0.25 },
];

/** Générateur déterministe : le même jour donne les mêmes trades, d'un rechargement à l'autre. */
function rng(seedN: number) {
  let x = seedN >>> 0 || 1;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}

export function demoTrades() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rand = rng(Number(dayStr(today).replace(/-/g, "")));
  const trades: Record<string, unknown>[] = [];
  let n = 0;

  const make = (day: Date, h: number, m: number) => {
    const s = SYMBOLS[Math.floor(rand() * SYMBOLS.length)];
    const acc = DEMO_ACCOUNTS[rand() < 0.6 ? 0 : 1];
    const long = rand() < 0.55;
    const qty = s.pv >= 20 ? 1 : 1 + Math.floor(rand() * 4);
    // Un peu plus de gagnants que de perdants, des gains plus petits que les pertes max.
    const win = rand() < 0.58;
    const pts = (win ? 4 + rand() * 30 : -(3 + rand() * 25));
    const move = Math.round(pts / s.tick) * s.tick;
    const entry = Math.round((s.price + (rand() - 0.5) * 300) / s.tick) * s.tick;
    const exit = long ? entry + move : entry - move;
    const dur = 2 + Math.floor(rand() * 40);
    const exitMin = h * 60 + m + dur;
    const ds = dayStr(day);
    trades.push({
      id: `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`,
      user_id: DEMO_USER.id,
      account_id: acc.id,
      date: ds,
      symbol: s.symbol,
      direction: long ? "Long" : "Short",
      entry, exit,
      pnl: Math.round(move * s.pv * qty * 100) / 100,
      quantity: qty,
      volume: qty * 2,
      fees: null,
      entry_time: `${pad(h)}:${pad(m)}`,
      exit_time: `${pad(Math.floor(exitMin / 60) % 24)}:${pad(exitMin % 60)}`,
      created_at: new Date(day.getTime() + exitMin * 60000).toISOString(),
    });
  };

  // Aujourd'hui : une séance complète, quel que soit le jour de la semaine.
  const todaySlots: [number, number][] = [[15, 32], [15, 47], [16, 5], [16, 38], [17, 12], [20, 4]];
  for (const [h, m] of todaySlots) make(today, h, m);

  // Les neuf dernières semaines : de quoi remplir le calendrier et les courbes.
  for (let back = 1; back <= 65; back++) {
    const d = new Date(today);
    d.setDate(d.getDate() - back);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    if (rand() < 0.15) continue; // quelques jours sans trader
    const count = 1 + Math.floor(rand() * 5);
    for (let i = 0; i < count; i++) make(d, 15 + Math.floor(rand() * 3), Math.floor(rand() * 60));
  }

  return trades.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
