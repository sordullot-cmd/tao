/**
 * Section Finance du compte démo : patrimoine, budget, et la banque fictive que
 * les hooks bancaires servent à la place d'Enable Banking (cf. `isDemoMode()`
 * en tête de `lib/bank/useBankAccounts`, `useBankTransactions`,
 * `useBankInstitutions`).
 *
 * Un seul ménage, cohérent d'une page à l'autre : un cadre parisien,
 * propriétaire de sa résidence principale à crédit, avec une voiture à crédit
 * elle aussi. Les prélèvements du compte courant SONT les échéances des deux
 * crédits saisis au patrimoine, les virements vers le livret A arrivent bien
 * sur le livret, et le plan de budget est taillé sur ces mêmes montants : une
 * page qui contredirait sa voisine ferait chercher un bug qui n'existe pas.
 *
 * ⚠️ Aucun import de valeur depuis `lib/patrimoine` ni `lib/loans` : ce fichier
 * est chargé par `lib/devDemo`, lui-même chargé par `useCloudState`, que
 * `lib/patrimoine` importe. Le cycle laisserait `PATRIMOINE_LOCAL_KEY` en zone
 * morte temporelle selon le module par lequel le bundle entre. D'où les clés
 * écrites en clair (elles sont vérifiées contre leur constante à la main, un
 * renommage se verrait tout de suite en démo) et l'échéancier recopié plus bas.
 */

import type { Asset, HistoryPoint, LoanTerms, PatrimoineStore } from "@/lib/patrimoine";
import type { BankTransaction, TransactionKind } from "@/lib/bank/transactions";
import type { BankAccountDTO, BankConnectionDTO } from "@/lib/bank/useBankAccounts";
import type { InstitutionDTO } from "@/lib/bank/useBankInstitutions";
import { BUDGET_STORAGE_KEY, type BudgetStore } from "@/lib/budgetPlans";
import { GREY, HUE, PALETTE, PALETTE_DARK } from "@/lib/ui/palette";

/* ── Dates (fuseau local, comme le reste de la section) ───────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function today0(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

const daysAgo = (n: number): Date => {
  const d = today0();
  d.setDate(d.getDate() - n);
  return d;
};

/** Le jour `day` du mois décalé de `monthsBack`, ramené au dernier jour si besoin. */
function dayOfMonth(monthsBack: number, day: number): Date {
  const t = today0();
  const last = new Date(t.getFullYear(), t.getMonth() - monthsBack + 1, 0).getDate();
  return new Date(t.getFullYear(), t.getMonth() - monthsBack, Math.min(day, last));
}

/** Générateur déterministe — même principe que `demoTrades` : le même jour donne
 *  le même relevé, et une page rechargée ne voit pas ses montants bouger. */
function rng(seedN: number) {
  let x = seedN >>> 0 || 1;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/* ── Crédits ─────────────────────────────────────────────────────────────────
   Recopie de `schedule` / `annuity` de lib/loans (cf. l'en-tête pour le cycle) :
   mêmes arrondis au centime, sinon le restant dû saisi s'écarterait de
   quelques euros du théorique, et la page Crédits proposerait une « mise à
   jour » dès l'ouverture de la démo.
   ------------------------------------------------------------------------ */

function annuity(principal: number, ratePct: number, months: number): number {
  const i = ratePct / 100 / 12;
  return round2((principal * i) / (1 - Math.pow(1 + i, -months)));
}

/** Échéances tombées à `at`, la première incluse — `installmentsElapsed`. */
function elapsed(startIso: string, at: Date): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  let n = (at.getFullYear() - sy) * 12 + (at.getMonth() + 1 - sm);
  if (at.getDate() < sd) n -= 1;
  return Math.max(0, n + 1);
}

function outstandingAt(terms: LoanTerms, at: Date): number {
  const i = (terms.rate as number) / 100 / 12;
  const payment = terms.payment as number;
  let balance = terms.principal as number;
  const n = elapsed(terms.startDate as string, at);
  for (let k = 0; k < n && balance > 0.005; k++) {
    const interest = round2(balance * i);
    balance = round2(balance - round2(payment - interest));
  }
  return Math.max(0, balance);
}

const MORTGAGE_START = keyOf(dayOfMonth(44, 5));
const CAR_START = keyOf(dayOfMonth(15, 10));

const MORTGAGE: LoanTerms = {
  principal: 220000, rate: 3.45, payment: annuity(220000, 3.45, 300),
  insurance: 38.5, startDate: MORTGAGE_START, months: 300,
};
const CAR_LOAN: LoanTerms = {
  principal: 16000, rate: 4.9, payment: annuity(16000, 4.9, 48),
  insurance: 9.2, startDate: CAR_START, months: 48,
};

/* ── Banque agrégée fictive ───────────────────────────────────────────────── */

const BOURSO = "BoursoBank";
const REVOLUT = "Revolut";

const UID_CHECKING = "demo-bourso-courant";
const UID_LIVRET = "demo-bourso-livret-a";
const UID_REVOLUT = "demo-revolut";

/** Soldes du jour. Le passé se reconstruit en défaisant les mouvements (cf.
 *  `reconstructHistory`) : ce sont eux qui donnent la courbe, pas un historique
 *  inventé à part. */
const BANK_ACCOUNTS: BankAccountDTO[] = [
  {
    id: `enablebanking-${UID_CHECKING}`, uid: UID_CHECKING, name: "Compte courant",
    type: "checking", balance: 5851.36, currency: "EUR", institution: BOURSO, logo: "/banque/boursorama.jpg",
  },
  {
    id: `enablebanking-${UID_LIVRET}`, uid: UID_LIVRET, name: "Livret A",
    type: "savings", balance: 14820.0, currency: "EUR", institution: BOURSO, logo: "/banque/boursorama.jpg",
  },
  {
    id: `enablebanking-${UID_REVOLUT}`, uid: UID_REVOLUT, name: "Revolut Standard",
    type: "checking", balance: 412.57, currency: "EUR", institution: REVOLUT, logo: "/banque/revolut.webp",
  },
];

export function demoBankState() {
  const created = daysAgo(190).toISOString();
  const validUntil = new Date(today0().getTime() + 120 * 86400000).toISOString();
  const connections: BankConnectionDTO[] = [
    {
      id: "demo-conn-bourso", session_id: "demo-session-bourso", aspsp_name: BOURSO, aspsp_country: "FR",
      account_uids: [UID_CHECKING, UID_LIVRET], valid_until: validUntil, created_at: created,
    },
    {
      id: "demo-conn-revolut", session_id: "demo-session-revolut", aspsp_name: REVOLUT, aspsp_country: "FR",
      account_uids: [UID_REVOLUT], valid_until: validUntil, created_at: created,
    },
  ];
  return {
    configured: true,
    connections,
    accounts: BANK_ACCOUNTS,
    loading: false,
    revalidating: false,
    error: null as string | null,
    warning: null as string | null,
    updatedAt: new Date().toISOString(),
  };
}

/** Catalogue réduit pour les sélecteurs d'établissement (connexion, saisie d'actif). */
export const DEMO_INSTITUTIONS: InstitutionDTO[] = [
  "BoursoBank", "BNP Paribas", "Crédit Agricole Île-de-France", "Société Générale", "LCL",
  "Caisse d'Epargne Ile-de-France", "Banque Populaire Rives de Paris", "La Banque Postale",
  "Crédit Mutuel", "Fortuneo", "Hello bank!", "Revolut", "N26", "Qonto",
].map((name) => ({ id: name, name, logo: null }));

/* ── Relevés ─────────────────────────────────────────────────────────────────
   Treize mois de mouvements : de quoi remplir la fenêtre « 1 an » du cashflow
   et de la courbe du patrimoine. Les libellés imitent ceux des banques
   françaises (« PRLV SEPA … », « CARTE … ») parce que le classement en postes
   et la reconnaissance des enseignes les lisent : un libellé trop propre
   tomberait dans « Autres ».
   ------------------------------------------------------------------------ */

const HISTORY_DAYS = 395;

interface Op { date: Date; label: string; amount: number; kind: TransactionKind; pending?: boolean }

/** Prélèvements et virements qui reviennent chaque mois, au même jour. */
function monthly(): Record<string, Op[]> {
  const out: Record<string, Op[]> = { [UID_CHECKING]: [], [UID_LIVRET]: [], [UID_REVOLUT]: [] };
  const from = daysAgo(HISTORY_DAYS).getTime();
  const now = today0().getTime();
  const mortgage = -round2((MORTGAGE.payment as number) + (MORTGAGE.insurance as number));
  const car = -round2((CAR_LOAN.payment as number) + (CAR_LOAN.insurance as number));

  for (let back = 13; back >= 0; back--) {
    const push = (uid: string, day: number, label: string, amount: number, kind: TransactionKind) => {
      const date = dayOfMonth(back, day);
      if (date.getTime() < from || date.getTime() > now) return;
      out[uid].push({ date, label, amount, kind });
    };
    const month = dayOfMonth(back, 1).getMonth();

    push(UID_CHECKING, 27, "VIR SEPA SALAIRE NOVALYS SAS", 3850.42, "transfer");
    push(UID_CHECKING, 1, "VIR PERMANENT VERS LIVRET A", -300, "transfer");
    push(UID_LIVRET, 1, "VERSEMENT DEPUIS COMPTE COURANT", 300, "transfer");
    push(UID_CHECKING, 1, "VIR VERS PEA BOURSOBANK", -200, "transfer");
    push(UID_CHECKING, 3, "PRLV SEPA FONCIA CHARGES COPROPRIETE", -145, "direct_debit");
    push(UID_CHECKING, 4, "PRLV SEPA NAVIGO ANNUEL IMAGINE R", -86.4, "direct_debit");
    push(UID_CHECKING, 5, "PRLV SEPA CREDIT AGRICOLE ECHEANCE PRET IMMOBILIER", mortgage, "direct_debit");
    push(UID_CHECKING, 6, "PRLV SEPA EDF CLIENTS PARTICULIERS", month >= 10 || month <= 2 ? -112.3 : -74.8, "direct_debit");
    push(UID_CHECKING, 8, "PRLV SEPA FREE TELECOM FREEBOX", -29.99, "direct_debit");
    push(UID_CHECKING, 8, "PRLV SEPA BOUYGUES TELECOM", -15.99, "direct_debit");
    if (elapsed(CAR_START, dayOfMonth(back, 28)) > 0) {
      push(UID_CHECKING, 10, "PRLV SEPA CA CONSUMER FINANCE ECHEANCE PRET AUTO", car, "direct_debit");
    }
    push(UID_CHECKING, 12, "PRLV SEPA MAIF ASSURANCE HABITATION AUTO", -68.4, "direct_debit");
    /* La recharge Revolut : un crédit de son propre compte se lit comme un revenu
       dans le cashflow (aucune règle ne reconnaît un virement interne entrant).
       C'est le comportement réel de l'app, montré tel quel plutôt que maquillé. */
    push(UID_CHECKING, 14, "VIR SEPA REVOLUT", -150, "transfer");
    push(UID_REVOLUT, 14, "VIREMENT DEPUIS BOURSORAMA", 150, "transfer");
    push(UID_CHECKING, 15, "PRLV NETFLIX.COM", -13.49, "direct_debit");
    push(UID_CHECKING, 17, "PRLV SPOTIFY AB", -11.12, "direct_debit");
    push(UID_CHECKING, 20, "CARTE KRAKEN.COM", -100, "card");
    push(UID_CHECKING, 25, "PRLV SEPA BASIC FIT", -34.99, "direct_debit");
    // Taxe foncière : une fois l'an, mi-octobre — le mois qui pique, et qui se voit.
    if (month === 9) push(UID_CHECKING, 15, "PRLV SEPA DGFIP TAXE FONCIERE", -1184, "direct_debit");
    // Intérêts du livret, versés début janvier.
    if (month === 0) push(UID_LIVRET, 1, "INTERETS ANNUELS LIVRET A", 392.18, "interest");
  }
  return out;
}

/** Dépenses du quotidien, à la carte, réparties au hasard (déterministe). */
function everyday(rand: () => number): Record<string, Op[]> {
  const out: Record<string, Op[]> = { [UID_CHECKING]: [], [UID_REVOLUT]: [] };
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const amt = (lo: number, hi: number) => -round2(lo + rand() * (hi - lo));
  const card = (uid: string, date: Date, label: string, amount: number, pending = false) =>
    out[uid].push({ date, label, amount, kind: "card", pending });

  const groceries = ["CARREFOUR CITY PARIS 11", "MONOPRIX PARIS OBERKAMPF", "FRANPRIX 5124", "PICARD SURGELES", "BIOCOOP VOLTAIRE", "LIDL PARIS"];
  const restos = ["RESTAURANT LE PETIT CLER", "SUSHI SHOP", "PIZZERIA DA GINO", "BRASSERIE LIPP", "CREPERIE BRETONNE", "BURGER KING"];
  const bakery = ["BOULANGERIE PAUL", "BOULANGERIE DU MARCHE", "MAISON LANDEMAINE BOULANGERIE"];

  for (let back = HISTORY_DAYS; back >= 1; back--) {
    const date = daysAgo(back);
    const dow = date.getDay();
    if (rand() < 0.3) card(UID_CHECKING, date, pick(bakery), amt(2.4, 8.5));
    if (rand() < (dow === 6 ? 0.75 : 0.16)) card(UID_CHECKING, date, pick(groceries), amt(12, dow === 6 ? 96 : 38));
    if (rand() < (dow === 5 || dow === 6 ? 0.32 : 0.05)) card(rand() < 0.35 ? UID_REVOLUT : UID_CHECKING, date, pick(restos), amt(16, 64));
    if (rand() < 0.05) card(UID_CHECKING, date, "UBER EATS", amt(18, 36));
    if (rand() < 0.08) card(UID_REVOLUT, date, pick(["STARBUCKS COFFEE", "COLUMBUS CAFE", "CAFE DES ARTS"]), amt(3.2, 8.9));
    if (rand() < 0.06) card(UID_REVOLUT, date, "UBER TRIP", amt(9, 27));
    if (rand() < 0.05) card(UID_CHECKING, date, "AMAZON PAYMENTS EUROPE", amt(12, 89));
    if (rand() < 0.045) card(UID_CHECKING, date, "ESSO STATION SERVICE", amt(52, 74));
    if (rand() < 0.03) card(UID_CHECKING, date, "SNCF CONNECT", amt(39, 128));
    if (rand() < 0.03) card(UID_CHECKING, date, "PHARMACIE DE LA REPUBLIQUE", amt(6.5, 34));
    if (rand() < 0.05) card(UID_CHECKING, date, "CINEMA UGC CINE CITE", amt(11.9, 25.8));
    if (rand() < 0.015) card(UID_CHECKING, date, pick(["FNAC PARIS", "DECATHLON", "ZARA", "IKEA PARIS"]), amt(25, 160));
    if (rand() < 0.01) card(UID_CHECKING, date, "PARKING INDIGO", amt(6, 22));
    if (date.getDate() === 9) card(UID_CHECKING, date, "COIFFEUR L ATELIER", -28);
    if (date.getDate() === 22) {
      out[UID_CHECKING].push({ date, label: "RETRAIT DAB BOURSOBANK", amount: rand() < 0.5 ? -40 : -60, kind: "withdrawal" });
    }
  }

  // Un week-end à Lisbonne il y a sept semaines : le poste voyage n'est pas vide.
  const trip = daysAgo(50);
  card(UID_REVOLUT, daysAgo(80), "EASYJET", -186.4);
  card(UID_REVOLUT, daysAgo(78), "AIRBNB", -412.0);
  card(UID_REVOLUT, trip, "RESTAURANT TIME OUT MARKET LISBOA", -54.3);
  card(UID_REVOLUT, daysAgo(49), "UBER TRIP LISBOA", -17.6);
  // Une consultation et son remboursement : un crédit qui vient en déduction.
  card(UID_CHECKING, daysAgo(33), "DR MARTIN MEDECIN GENERALISTE", -30);
  out[UID_CHECKING].push({ date: daysAgo(29), label: "VIR CPAM DE PARIS REMBOURSEMENT", amount: 21, kind: "transfer" });

  // Aujourd'hui : quelques opérations fraîches, dont une encore en attente.
  const t = today0();
  card(UID_CHECKING, t, "BOULANGERIE PAUL", -4.6);
  card(UID_REVOLUT, t, "STARBUCKS COFFEE", -5.4);
  card(UID_CHECKING, t, "MONOPRIX PARIS OBERKAMPF", -23.85, true);
  return out;
}

/** Relevé complet par compte, du plus récent au plus ancien. Calculé une fois
 *  par jour : les pages le relisent à chaque changement de fenêtre. */
let memo: { day: string; byUid: Record<string, BankTransaction[]> } | null = null;

function allTransactions(): Record<string, BankTransaction[]> {
  const day = keyOf(today0());
  if (memo?.day === day) return memo.byUid;
  const rand = rng(Number(day.replace(/-/g, "")) ^ 0x5eed);
  const fixed = monthly();
  const daily = everyday(rand);
  const byUid: Record<string, BankTransaction[]> = {};
  for (const uid of [UID_CHECKING, UID_LIVRET, UID_REVOLUT]) {
    const ops = [...(fixed[uid] || []), ...(daily[uid] || [])]
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    byUid[uid] = ops.map((op, i) => ({
      id: `${uid}-${i}`,
      date: keyOf(op.date),
      label: op.label,
      detail: null,
      amount: op.amount,
      currency: "EUR",
      kind: op.kind,
      pending: Boolean(op.pending),
    }));
  }
  memo = { day, byUid };
  return byUid;
}

/** Ce que `/api/bank/transactions` rendrait pour ce compte et cette profondeur
 *  (`0` = tout, comme `ALL_DAYS`). */
export function demoBankTransactions(uid: string, days: number): BankTransaction[] {
  const list = allTransactions()[uid] || [];
  if (!days) return list;
  const from = keyOf(daysAgo(days - 1));
  return list.filter((tx) => tx.date >= from);
}

/* ── Patrimoine saisi à la main ──────────────────────────────────────────── */

const updated = (n: number) => daysAgo(n).toISOString();

const ASSETS: Asset[] = [
  {
    id: "demo-pea", name: "PEA", type: "pea", balance: 0, institution: BOURSO,
    updatedAt: updated(2), logo: "/banque/boursorama.jpg",
    holdings: [
      { id: "demo-h-cw8", name: "Amundi MSCI World UCITS ETF", isin: "LU1681043599", quantity: 52, avgPrice: 421.3, price: 548.9 },
      { id: "demo-h-ese", name: "BNP Paribas Easy S&P 500", isin: "FR0011550185", quantity: 900, avgPrice: 21.42, price: 28.87 },
      { id: "demo-h-ai", name: "Air Liquide", isin: "FR0000120073", quantity: 25, avgPrice: 151.2, price: 172.4 },
      { id: "demo-h-tte", name: "TotalEnergies", isin: "FR0000120271", quantity: 60, avgPrice: 56.1, price: 58.92 },
      // Une ligne en moins-value : sans elle, la colonne ne montrerait que du vert.
      { id: "demo-h-mc", name: "LVMH", isin: "FR0000121014", quantity: 6, avgPrice: 694.0, price: 611.5 },
    ],
  },
  {
    id: "demo-av", name: "Assurance-vie Linxea Spirit 2", type: "life_insurance", balance: 23640.55,
    institution: "Spirica", updatedAt: updated(9),
  },
  {
    id: "demo-crypto", name: "Kraken", type: "crypto", balance: 0, institution: "Kraken",
    updatedAt: updated(1),
    holdings: [
      { id: "demo-h-btc", name: "Bitcoin", isin: null, quantity: 0.0852, avgPrice: 38450, price: 81240 },
      { id: "demo-h-eth", name: "Ethereum", isin: null, quantity: 1.42, avgPrice: 2105, price: 2948 },
      { id: "demo-h-sol", name: "Solana", isin: null, quantity: 12, avgPrice: 96.4, price: 167.8 },
    ],
  },
  {
    id: "demo-rp", name: "Résidence principale — Paris 11e", type: "real_estate", balance: 268000,
    institution: null, updatedAt: updated(60),
  },
  {
    id: "demo-pee", name: "PEE Amundi", type: "other", balance: 4380.2,
    institution: "Amundi Épargne Salariale", updatedAt: updated(30),
  },
  {
    id: "demo-loan-immo", name: "Crédit immobilier", type: "loan",
    balance: -outstandingAt(MORTGAGE, today0()), institution: "Crédit Agricole",
    updatedAt: updated(3), loan: MORTGAGE, logo: "/banque/credit-agricole.jpg",
  },
  {
    id: "demo-loan-auto", name: "Prêt auto — Peugeot 208", type: "loan",
    balance: -outstandingAt(CAR_LOAN, today0()), institution: "CA Consumer Finance",
    updatedAt: updated(3), loan: CAR_LOAN,
  },
];

const valueOf = (a: Asset) =>
  a.holdings?.length ? a.holdings.reduce((s, h) => s + h.quantity * (h.price ?? h.avgPrice ?? 0), 0) : a.balance;

/**
 * Relevés hebdomadaires de la deuxième année passée, net ET brut.
 *
 * La courbe nette se reconstruit surtout depuis l'échéancier des crédits ; la
 * brute, elle, écarte les crédits et ne remonte que jusqu'au plus ancien
 * mouvement bancaire — au-delà, ce sont ces points qui la portent. D'où leur
 * `gross`, sans lequel ils seraient ignorés en vue brute (cf. `HistoryPoint`).
 *
 * Les points sont ANCRÉS sur la valeur que la reconstruction trouve à son
 * premier jour (soldes d'ouverture des comptes + actifs saisis, reportés à
 * plat) : sans quoi la courbe brute ferait une marche de plusieurs milliers
 * d'euros à la jointure entre relevés mesurés et passé reconstruit.
 */
function history(): HistoryPoint[] {
  const manualGross = ASSETS.filter((a) => a.type !== "loan").reduce((s, a) => s + valueOf(a), 0);
  const opening = BANK_ACCOUNTS.reduce((s, a) => {
    const moves = demoBankTransactions(a.uid, 0).filter((tx) => !tx.pending);
    return s + a.balance - moves.reduce((m, tx) => m + tx.amount, 0);
  }, 0);
  const anchor = manualGross + opening;
  const seamWeeks = Math.ceil((HISTORY_DAYS + 1) / 7);
  const points: HistoryPoint[] = [];
  // Rien après la jointure : la reconstruction couvre ce passé-là, et des points
  // mesurés n'y serviraient à rien (cf. `reconstructHistory`).
  for (let w = 104; w >= seamWeeks; w--) {
    const at = daysAgo(w * 7);
    // Épargne régulière (~250 €/semaine) et marchés qui ondulent par-dessus,
    // à zéro sur la jointure.
    const k = w - seamWeeks;
    const market = 2600 * Math.sin(k / 6.5) + 1100 * Math.sin(k / 2.1);
    const gross = round2(anchor - k * 255 + market);
    // Le prêt auto n'existait pas encore avant sa première échéance.
    const debt = outstandingAt(MORTGAGE, at) + (elapsed(CAR_START, at) > 0 ? outstandingAt(CAR_LOAN, at) : 0);
    points.push({ date: keyOf(at), total: round2(gross - debt), gross });
  }
  return points;
}

/* ── Budget ──────────────────────────────────────────────────────────────────
   Mêmes ids que `defaultItems()` de la page Budget : c'est par eux que la
   synthèse Patrimoine accorde les teintes de ses postes (`BUDGET_FAMILY`), et
   mêmes couleurs, dans le même ordre. Les montants figés sont ceux des
   prélèvements du relevé ci-dessus.
   ------------------------------------------------------------------------ */

const BUDGET: BudgetStore = {
  activeId: "demo-budget-main",
  plans: [
    {
      id: "demo-budget-main", name: "Budget du mois", income: 3850,
      items: [
        { id: "logement", label: "Logement & factures", amount: 1450, fixed: true, color: PALETTE_DARK.blue },
        { id: "alimentation", label: "Alimentation", pct: 15, color: PALETTE.orange },
        { id: "transport", label: "Transport", amount: 600, fixed: true, color: PALETTE.brown },
        { id: "abonnements", label: "Abonnements", amount: 95, fixed: true, color: HUE.whale },
        { id: "loisirs", label: "Loisirs & sorties", pct: 10, color: HUE.macaw },
        { id: "epargne", label: "Épargne & investissement", amount: 600, fixed: true, color: PALETTE.green },
        { id: "sante", label: "Santé", pct: 2, color: HUE.moonJelly },
      ],
    },
    {
      id: "demo-budget-japon", name: "Objectif Japon 2027", income: 3850,
      items: [
        { id: "logement", label: "Logement & factures", amount: 1450, fixed: true, color: PALETTE_DARK.blue },
        { id: "alimentation", label: "Alimentation", pct: 12, color: PALETTE.orange },
        { id: "transport", label: "Transport", amount: 600, fixed: true, color: PALETTE.brown },
        { id: "abonnements", label: "Abonnements", amount: 60, fixed: true, color: HUE.whale },
        { id: "loisirs", label: "Loisirs & sorties", pct: 5, color: HUE.macaw },
        { id: "epargne", label: "Épargne & investissement", amount: 1000, fixed: true, color: PALETTE.green },
        { id: "autres", label: "Autres", pct: 2, color: GREY.grey700 },
      ],
    },
  ],
};

/* ── Jeu de départ ─────────────────────────────────────────────────────────── */

const PATRIMOINE: PatrimoineStore = { assets: ASSETS, history: history() };

export const financeSeeds: Record<string, unknown> = {
  tao_patrimoine: PATRIMOINE, // PATRIMOINE_LOCAL_KEY
  [BUDGET_STORAGE_KEY]: BUDGET,
  /* Cashflow sur trois mois plutôt que le mois calendaire par défaut : en début
     de mois, « 1 mois » ne couvre que quelques jours, et la démo ouvrirait sur
     un diagramme presque vide. */
  tao_spending_period: "3M",
};
