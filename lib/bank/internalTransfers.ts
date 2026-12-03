/**
 * Virements internes — l'argent qui passe d'un de ses comptes à un autre.
 *
 * Un virement de BoursoBank vers Revolut n'est pas une dépense : le patrimoine
 * n'a pas bougé d'un euro. Le compter gonflait le poste « virements » du mois —
 * et, quand les deux comptes sont agrégés, le comptait même deux fois : en
 * dépense sur l'un, en entrée sur l'autre.
 *
 * Deux façons de le reconnaître, parce qu'aucune ne suffit seule :
 *
 *   1. le libellé nomme une banque où l'utilisateur détient un actif
 *      (agrégé OU saisi à la main dans Patrimoine). C'est la seule voie quand le
 *      compte d'en face n'est pas agrégé — un Revolut saisi à la main n'a pas de
 *      relevé où chercher la contrepartie ;
 *
 *   2. un débit sur un compte agrégé et un crédit du MÊME montant sur un AUTRE
 *      compte agrégé, à quelques jours d'écart. Ça couvre les libellés muets
 *      (« VIR SEPA 8821 ») que la première règle ne peut pas lire.
 *
 * Les crédits immobiliers ne comptent pas comme « actif » pour la règle 1 : une
 * mensualité versée à sa banque prêteuse est une vraie sortie d'argent, et la
 * banque d'un prêt est souvent aussi celle du compte courant.
 *
 * Module PUR : les pages lui passent les relevés et la liste des établissements.
 */

import { findBankByName, findTransferBank } from "@/lib/bank/merchants";
import type { BankTransaction } from "@/lib/bank/transactions";

/** Écart maximal entre les deux jambes d'un virement : un SEPA classique met un
 *  à deux jours ouvrés, un week-end en ajoute deux. */
const PAIR_WINDOW_DAYS = 4;

/** Natures qui peuvent porter un virement. `other` parce que beaucoup de banques
 *  ne codent rien — cf. `peutPorterUneBanque`. */
const TRANSFER_KINDS = new Set(["transfer", "other"]);

interface OwnedAsset {
  name?: string | null;
  institution?: string | null;
  type?: string | null;
}

/** Slugs des banques où l'utilisateur détient au moins un actif (hors prêt). */
export function ownedBankSlugs(assets: OwnedAsset[]): Set<string> {
  const slugs = new Set<string>();
  for (const a of assets) {
    if (a.type === "loan") continue;
    /* L'établissement d'abord ; le nom en repli, parce qu'un actif saisi à la
       main s'appelle souvent « Revolut » sans établissement renseigné. */
    const bank = findBankByName(a.institution) ?? findBankByName(a.name);
    if (bank) slugs.add(bank.slug);
  }
  return slugs;
}

const dayNumber = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/**
 * Identifiants des opérations qui forment une paire débit/crédit entre deux
 * comptes DIFFÉRENTS. Chaque opération ne sert qu'à une paire : deux virements
 * de 100 € le même jour doivent trouver deux crédits, pas un seul partagé.
 */
function pairedIds(byUid: Record<string, BankTransaction[] | undefined>, uids: string[]): Set<string> {
  const credits: { uid: string; tx: BankTransaction; day: number }[] = [];
  const debits: { uid: string; tx: BankTransaction; day: number }[] = [];
  for (const uid of uids) {
    for (const tx of byUid[uid] ?? []) {
      if (!TRANSFER_KINDS.has(tx.kind) || tx.amount === 0) continue;
      (tx.amount > 0 ? credits : debits).push({ uid, tx, day: dayNumber(tx.date) });
    }
  }

  const used = new Set<BankTransaction>();
  const ids = new Set<string>();
  for (const d of debits) {
    /* Le crédit le plus proche dans le temps : sur un compte actif, deux
       montants ronds identiques ne sont pas rares, et le plus proche est le
       plus probablement la contrepartie. */
    let best: (typeof credits)[number] | null = null;
    for (const c of credits) {
      if (c.uid === d.uid || used.has(c.tx)) continue;
      if (Math.abs(c.tx.amount + d.tx.amount) > 0.005) continue;
      const gap = c.day - d.day;
      if (gap < -1 || gap > PAIR_WINDOW_DAYS) continue;
      if (!best || Math.abs(gap) < Math.abs(best.day - d.day)) best = c;
    }
    if (best) {
      used.add(best.tx);
      ids.add(`${d.uid}:${d.tx.id}`);
      ids.add(`${best.uid}:${best.tx.id}`);
    }
  }
  return ids;
}

/**
 * Les relevés de tous les comptes mis bout à bout, virements internes retirés.
 *
 * Remplace la simple concaténation des pages : c'est le seul endroit où l'on
 * sait encore de quel compte vient chaque ligne, ce dont la règle des paires a
 * besoin. Une fois les relevés fondus, cette information est perdue.
 */
export function mergeWithoutInternalTransfers(
  byUid: Record<string, BankTransaction[] | undefined>,
  uids: string[],
  owned: Set<string>,
): BankTransaction[] {
  const paired = pairedIds(byUid, uids);
  const out: BankTransaction[] = [];
  for (const uid of uids) {
    for (const tx of byUid[uid] ?? []) {
      if (paired.has(`${uid}:${tx.id}`)) continue;
      const bank = owned.size > 0 ? findTransferBank(tx) : null;
      if (bank && owned.has(bank.slug)) continue;
      out.push(tx);
    }
  }
  return out;
}
