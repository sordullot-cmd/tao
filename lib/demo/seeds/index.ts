/**
 * Jeu de départ du compte démo (cf. lib/devDemo.ts) : clé localStorage d'un
 * `useCloudState` → valeur. Une section = un fichier, pour que chacune reste
 * lisible et qu'on en retouche une sans relire les autres.
 */

import { personalSeeds } from "./personal";
import { lifeSeeds } from "./life";
import { financeSeeds } from "./finance";
import { tradingSeeds } from "./trading";

export const DEMO_SEEDS: Record<string, unknown> = {
  ...personalSeeds,
  ...lifeSeeds,
  ...financeSeeds,
  ...tradingSeeds,
};
