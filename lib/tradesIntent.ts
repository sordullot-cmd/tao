/* ---------------------------------------------------------------------------
   Ouvrir la page Trades sur un compte — et, au besoin, sur un trade.

   La coquille est une SPA (cf. CLAUDE.md) : `setPage("trades")` ne porte
   aucun paramètre, et la page Trades ne sait pas d'où l'on vient. Plutôt que
   de faire transiter un filtre par l'état de la coquille — et de le voir
   survivre aux navigations suivantes —, l'appelant dépose une intention ici,
   et la page Trades la consomme une seule fois au montage.

   Une variable de module et non le sessionStorage : une intention ne doit
   pas survivre à un rechargement, qui ramène de toute façon ailleurs.
   ------------------------------------------------------------------------- */

export interface TradesIntent {
  account?: string | null;
  tradeId?: string | null;
}

let pending: TradesIntent | null = null;

export function openTrades(setPage: ((page: string) => void) | undefined, intent: TradesIntent): void {
  pending = intent;
  setPage?.("trades");
}

/* Lecture sans effacement : un initialiseur de `useState` est rejoué deux
   fois en mode strict, et le second appel trouverait l'intention déjà
   consommée. L'effacement vient après, dans un effet (`clearTradesIntent`). */
export function peekTradesIntent(): TradesIntent | null {
  return pending;
}

export function clearTradesIntent(): void {
  pending = null;
}
