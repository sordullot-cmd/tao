/**
 * Conversion des PRIX du catalogue des prop firms (en dollars) vers l'euro.
 *
 * ── Pourquoi seulement les prix ──────────────────────────────────────────
 * Les firmes facturent en dollars ; l'utilisateur qui a choisi l'euro comme
 * devise veut savoir ce que l'achat lui coûtera, pas lire « $64.50 » à côté
 * d'un tableau de bord en euros. Les montants des RÈGLES (objectif,
 * drawdown) ne se convertissent pas : ce sont des seuils du compte, tenu en
 * dollars, et les convertir ferait croire à un seuil qui bouge avec le change.
 *
 * ── D'où vient le taux ───────────────────────────────────────────────────
 * Le taux de référence de la BCE (Frankfurter, sans clé), relu au plus une
 * fois par jour et gardé en localStorage : hors ligne, on garde le dernier
 * connu. Avant le premier appel réussi, un taux fixe d'ordre de grandeur —
 * un prix converti approximatif vaut mieux qu'un prix absent.
 */

import React from "react";
import { getUserCurrency } from "@/lib/userPrefs";

/** Euros pour un dollar, faute de mieux. */
export const USD_EUR_FALLBACK = 0.86;

const CACHE_KEY = "tao_fx_usd_eur";
const DAY_MS = 24 * 60 * 60 * 1000;
const SOURCE = "https://api.frankfurter.app/latest?from=USD&to=EUR";

interface Cached { rate: number; at: number }

function readCached(): Cached | null {
  if (typeof window === "undefined") return null;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return c && Number.isFinite(c.rate) && c.rate > 0 ? c : null;
  } catch {
    return null;
  }
}

/* Une seule requête par chargement de page, même si dix cartes la demandent. */
let inflight: Promise<number | null> | null = null;

function fetchRate(): Promise<number | null> {
  if (!inflight) {
    inflight = fetch(SOURCE)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const rate = Number(j?.rates?.EUR);
        if (!Number.isFinite(rate) || rate <= 0) return null;
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ rate, at: Date.now() })); } catch { /* stockage plein ou refusé */ }
        return rate;
      })
      .catch(() => null);
  }
  return inflight;
}

/**
 * Le taux dollar → euro, et si l'utilisateur affiche en euros. Le taux sert
 * aussi à qui affiche en dollars : les produits FTMO CFD sont facturés en
 * euros, et se lisent alors convertis en dollars.
 */
export function useUsdEurRate(eurPriced = false): { rate: number; eur: boolean } {
  const eur = getUserCurrency() === "EUR";
  /* Pas de requête quand la devise affichée est celle du prix. */
  const needed = eur !== eurPriced;
  const [rate, setRate] = React.useState<number>(() => readCached()?.rate ?? USD_EUR_FALLBACK);
  React.useEffect(() => {
    if (!needed) return;
    const cached = readCached();
    if (cached && Date.now() - cached.at < DAY_MS) return;
    let alive = true;
    fetchRate().then((r) => { if (alive && r) setRate(r); });
    return () => { alive = false; };
  }, [needed]);
  return { rate, eur };
}

export type PriceCurrency = "USD" | "EUR";

function fmt(v: number, currency: PriceCurrency): string {
  const r = Math.round(v * 100) / 100;
  const body = Number.isInteger(r) ? String(r) : r.toFixed(2);
  /* Le symbole devant, comme partout ailleurs dans l'app (getCurrencySymbol). */
  return `${currency === "EUR" ? "€" : "$"}${body}`;
}

/**
 * Un prix catalogue dans la devise d'affichage de l'utilisateur. `billed`
 * est le prix tel que la firme le facture, à mettre en infobulle quand il a
 * fallu convertir — c'est lui qui fait foi au moment de payer.
 */
export function formatCatalogPrice(
  amount: number,
  from: PriceCurrency,
  fx: { rate: number; eur: boolean },
): { text: string; billed?: string } {
  const to: PriceCurrency = fx.eur ? "EUR" : "USD";
  if (from === to) return { text: fmt(amount, to) };
  const converted = from === "USD" ? amount * fx.rate : amount / fx.rate;
  return { text: fmt(converted, to), billed: fmt(amount, from) };
}
