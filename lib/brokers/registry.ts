import type { BrokerAdapter, BrokerId } from "@/lib/brokers/types";
import { tradovate } from "@/lib/brokers/tradovate";
import { parseCSV, parseMT5CSV, parseMT5HTML, parseWealthChartsCSV, parseNinjaTraderCSV } from "@/lib/csvParsers";

/**
 * Registry des brokers supportés. Pour ajouter un broker :
 *   1) implémenter `BrokerAdapter` dans lib/brokers/<id>.ts
 *   2) l'ajouter ici
 */

/**
 * Fabrique un adapter "prop firm" : import fichier uniquement, parsing
 * auto-détecté (`parseCSV` reconnaît le format Tradovate/Rithmic/CSV générique
 * exporté par la plupart des prop firms). `hint` oriente le fallback de parsing.
 */
function propFirm(
  id: BrokerId,
  name: string,
  description: string,
  color: string,
  initial: string,
  logoPath?: string,
  hint: "tradovate" | "generic" = "tradovate",
): BrokerAdapter {
  return {
    meta: {
      id,
      name,
      description,
      features: { fileImport: true, apiSync: false },
      color,
      initial,
      logoPath,
    },
    parseFile(content: string) {
      return parseCSV(content, hint);
    },
  };
}

export const BROKERS: Record<BrokerId, BrokerAdapter> = {
  tradovate,
  rithmic: {
    meta: {
      id: "rithmic",
      name: "Rithmic",
      description: "Futures broker. Format compatible Tradovate (mêmes colonnes Orders).",
      features: { fileImport: true, apiSync: false },
      color: "#7C3AED",
      initial: "R",
      logoPath: "/brokers/rithmic.png",
    },
    parseFile: tradovate.parseFile,
  },
  mt5: {
    meta: {
      id: "mt5",
      name: "MetaTrader 5",
      description: "Forex / CFD. Export CSV ou rapport HTML depuis Historique > Détaillé.",
      features: { fileImport: true, apiSync: false },
      color: "#0891B2",
      initial: "M",
      logoPath: "/MetaTrader_5.png",
    },
    parseFile(content: string) {
      // Détecte HTML vs CSV selon le contenu
      if (/<html/i.test(content) || /<table/i.test(content)) {
        return parseMT5HTML(content);
      }
      return parseMT5CSV(content);
    },
  },
  ninjatrader: {
    meta: {
      id: "ninjatrader",
      name: "NinjaTrader",
      description: "Futures (live & sim/démo). Export depuis Control Center → Trade Performance → Right-click → Export.",
      features: { fileImport: true, apiSync: false },
      color: "#F97316",
      initial: "N",
      logoPath: "/brokers/ninja%20trader.png",
    },
    parseFile(content: string) {
      return parseNinjaTraderCSV(content);
    },
  },
  wealthcharts: {
    meta: {
      id: "wealthcharts",
      name: "WealthCharts",
      description: "Plateforme de trading. Export trades → CSV.",
      features: { fileImport: true, apiSync: false },
      color: "#059669",
      initial: "W",
      logoPath: "/weal.webp",
    },
    parseFile(content: string) {
      return parseWealthChartsCSV(content);
    },
  },

  // ── Prop firms futures (exécution via Tradovate / Rithmic / NinjaTrader / ProjectX) ──
  topstep: propFirm("topstep", "Topstep", "Prop firm futures. Export CSV depuis TopstepX (Performance → Trades).", "#16A34A", "T", "/brokers/Topstep_Logo.jpg"),
  apex: propFirm("apex", "Apex Trader Funding", "Prop firm futures. Export CSV depuis la plateforme (Tradovate / Rithmic).", "#8B5CF6", "A", "/brokers/apex.avif"),
  alphafutures: propFirm("alphafutures", "Alpha Futures", "Prop firm futures. Export CSV depuis le dashboard (plateforme ProjectX).", "#10B981", "A", "/brokers/alpha%20future.png"),
  tradeify: propFirm("tradeify", "Tradeify", "Prop firm futures. Export CSV depuis le dashboard (plateforme ProjectX).", "#F43F5E", "T", "/brokers/Tradeify.png"),
  lucid: propFirm("lucid", "Lucid Trading", "Prop firm futures. Export CSV depuis le dashboard (plateforme ProjectX).", "#6366F1", "L", "/brokers/lucid.png"),
  tradeday: propFirm("tradeday", "TradeDay", "Prop firm futures. Export CSV depuis le dashboard (plateforme ProjectX).", "#48C3C8", "TD", "/brokers/tradeday_logo.jpeg"),
  myfundedfutures: propFirm("myfundedfutures", "MyFundedFutures", "Prop firm futures. Export CSV depuis la plateforme (Tradovate / Rithmic / ProjectX).", "#D8AE5E", "MF", "/brokers/myfundedfuture.svg"),

  earn2trade: propFirm("earn2trade", "Earn2Trade", "Prop firm futures. Export CSV depuis la plateforme.", "#FC8400", "E2", "/brokers/earn2trade.png"),
  upcomers: propFirm("upcomers", "Upcomers", "Prop firm futures. Export CSV depuis la plateforme.", "#7329F3", "U", "/brokers/upcomers.png"),
  fundednext: propFirm("fundednext", "FundedNext Futures", "Prop firm futures. Export CSV depuis la plateforme.", "#635BFF", "FN", "/brokers/fundednext.png"),
  takeprofittrader: propFirm("takeprofittrader", "Take Profit Trader", "Prop firm futures. Export CSV depuis la plateforme.", "#25BF7A", "TP", "/brokers/takeprofittrader.svg"),
  // ── Prop firms forex / CFD ──
  ftmo: propFirm("ftmo", "FTMO", "Prop firm forex/CFD. Export CSV ou rapport HTML MetaTrader.", "#2563EB", "F", "/brokers/ftmo.png", "generic"),
  the5ers: propFirm("the5ers", "The5ers", "Prop firm forex/CFD. Export CSV ou rapport HTML MetaTrader.", "#DDFD6C", "5", "/brokers/the5ers.png", "generic"),
  alphacapital: propFirm("alphacapital", "Alpha Capital Group", "Prop firm forex/CFD. Export CSV ou rapport HTML MetaTrader.", "#1F6BFF", "AC", "/brokers/alphacapital.png", "generic"),
};

export function getBroker(id: string): BrokerAdapter | null {
  return BROKERS[id as BrokerId] || null;
}

export function listBrokers(): BrokerAdapter[] {
  return Object.values(BROKERS);
}
