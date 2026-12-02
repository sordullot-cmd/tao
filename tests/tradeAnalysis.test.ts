import { describe, expect, it } from "vitest";
import {
  DEFAULT_ANALYSIS_OPTIONS,
  addOption,
  hasAnalysis,
  normalizeAnalysisStore,
  removeOption,
  tagsOf,
  toggleTag,
} from "@/lib/tradeAnalysis";
import { isTradeRecapped } from "@/lib/tradingDay";

describe("tradeAnalysis", () => {
  it("part des valeurs par défaut quand rien n'est stocké", () => {
    const st = normalizeAnalysisStore(null);
    expect(st.options.bonus.map(o => o.label)).toEqual(["SMT", "CISD", "Displacement"]);
    expect(st.byTrade).toEqual({});
  });

  it("garde une liste vidée vide au lieu de la reremplir", () => {
    const st = normalizeAnalysisStore({ options: { confluences: [] } });
    expect(st.options.confluences).toEqual([]);
    expect(st.options.confirmation).toEqual(DEFAULT_ANALYSIS_OPTIONS.confirmation);
  });

  it("coche toutes les exécutions d'un groupe d'un même sens, décidé par la première", () => {
    let st = normalizeAnalysisStore(null);
    st = toggleTag(st, ["b"], "bonus", "smt");
    st = toggleTag(st, ["a", "b"], "bonus", "smt");
    expect(tagsOf(st, "a", "bonus")).toEqual(["smt"]);
    expect(tagsOf(st, "b", "bonus")).toEqual(["smt"]);
    st = toggleTag(st, ["a", "b"], "bonus", "smt");
    expect(st.byTrade).toEqual({});
  });

  it("n'ajoute pas deux fois le même libellé, à la casse près", () => {
    let st = normalizeAnalysisStore(null);
    const before = st.options.confluences.length;
    st = addOption(st, "confluences", "fvg");
    expect(st.options.confluences).toHaveLength(before);
    st = addOption(st, "confluences", "  Équilibre ");
    expect(st.options.confluences.at(-1)).toEqual({ id: "equilibre", label: "Équilibre" });
  });

  it("retire les coches d'une option supprimée", () => {
    let st = toggleTag(normalizeAnalysisStore(null), ["a"], "bonus", "cisd");
    st = removeOption(st, "bonus", "cisd");
    expect(st.options.bonus.some(o => o.id === "cisd")).toBe(false);
    expect(hasAnalysis(st, ["a"])).toBe(false);
  });

  it("compte une étiquette d'analyse comme une trace de recap", () => {
    const analysis = toggleTag(normalizeAnalysisStore(null), ["t1"], "confluences", "fvg");
    expect(isTradeRecapped({ id: "t1" }, { analysis })).toBe(true);
    expect(isTradeRecapped({ id: "t2" }, { analysis })).toBe(false);
  });
});
