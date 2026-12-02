import { describe, it, expect } from "vitest";
import { PROP_FIRM_PRESETS } from "@/lib/brokers/platforms";
import {
  FIRM_CATALOGS, findProgram, programKey, programPhase, programPhases, programSize,
  expandOptions, programTabs, tabAxes, pickVariant,
} from "@/lib/propCatalog";
import type { PropProgram } from "@/lib/propCatalog";
import { resolveProgramRules } from "@/lib/propFirmRules";
import { normalizeContract, resolveObjectives, rulesForAccount, contractOf } from "@/lib/accountContracts";

/* Un programme fabriqué : les tests de fusion ne doivent pas dépendre des
   grilles réelles, qui changent au gré des firmes. */
const FAKE: PropProgram = {
  id: "fake",
  name: "Fake",
  common: {
    eval: { ddKind: "eod", minDays: 2, consistencyPct: 50, notes: ["commune"] },
    funded: { ddKind: "eod", payoutDays: 5, qualifyingDayMin: 200, consistencyPct: null, dailyLoss: 1_000, dailyLossKind: "soft" },
  },
  sizes: [
    { size: "50k", capital: 50_000, eval: { target: 3_000, maxDD: 2_000, notes: ["taille"] }, funded: { maxDD: 2_000 } },
  ],
};

describe("catalogue des programmes", () => {
  it("ne référence que des marques connues du catalogue des plateformes", () => {
    const known = new Set(PROP_FIRM_PRESETS.map((p) => p.id));
    for (const c of FIRM_CATALOGS) expect(known.has(c.brand)).toBe(true);
  });

  it("donne à chaque programme au moins une taille, des ids uniques et des capitaux cohérents", () => {
    for (const c of FIRM_CATALOGS) {
      const ids = c.programs.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of c.programs) {
        expect(p.sizes.length).toBeGreaterThan(0);
        expect(p.id).not.toContain(":");
        for (const s of p.sizes) expect(programSize(p, s.size)?.capital).toBe(s.capital);
      }
    }
  });

  it("n'offre pas d'évaluation à un programme direct", () => {
    for (const c of FIRM_CATALOGS) {
      for (const p of c.programs.filter((x) => x.direct)) {
        expect(programPhases(p)).toEqual(["funded"]);
        expect(programPhase(p, p.sizes[0], "eval")).toBeNull();
      }
    }
  });

  it("retrouve un programme par sa clé et rend null sur une clé périmée", () => {
    const c = FIRM_CATALOGS[0];
    const key = programKey(c.brand, c.programs[0].id);
    expect(findProgram(key)?.program.id).toBe(c.programs[0].id);
    expect(findProgram(`${c.brand}:disparu`)).toBeNull();
    expect(findProgram(null)).toBeNull();
  });
});

describe("fusion commun / taille", () => {
  it("laisse la taille écraser le commun et additionne les notes", () => {
    const p = programPhase(FAKE, FAKE.sizes[0], "eval");
    expect(p).toMatchObject({ target: 3_000, maxDD: 2_000, minDays: 2, consistencyPct: 50 });
    expect(p?.notes).toEqual(["commune", "taille"]);
  });

  it("lit la taille quelle que soit son écriture", () => {
    expect(programSize(FAKE, "50K")?.capital).toBe(50_000);
    expect(programSize(FAKE, "50000")?.capital).toBe(50_000);
    expect(programSize(FAKE, "100k")).toBeNull();
  });
});

describe("barème d'un compte à programme", () => {
  const c = FIRM_CATALOGS.find((x) => x.programs.some((p) => !p.direct && p.sizes.some((s) => s.eval?.target || p.common?.eval?.target)));

  it("retombe sur l'ancien barème sans programme", () => {
    const contract = contractOf({}, "a");
    const rules = rulesForAccount({ account_type: "eval", eval_account_size: "50k" }, contract, { brand: "topstep" });
    expect(rules.maxDD).toBe(2_000);
  });

  it("prend la cible publiée du programme plutôt que le repli", () => {
    if (!c) return;
    const program = c.programs.find((p) => !p.direct)!;
    const size = program.sizes.find((s) => programPhase(program, s, "eval")?.target != null);
    if (!size) return;
    const phase = programPhase(program, size, "eval")!;
    const rules = resolveProgramRules(programKey(c.brand, program.id), size.size, "eval");
    expect(rules?.target).toBe(phase.target);
    expect(rules?.source).toBe("firm");
  });

  it("ne reprend une perte journalière que si elle est éliminatoire", () => {
    for (const c of FIRM_CATALOGS) {
      for (const p of c.programs) {
        for (const s of p.sizes) {
          for (const ph of programPhases(p)) {
            const phase = programPhase(p, s, ph);
            const rules = resolveProgramRules(programKey(c.brand, p.id), s.size, ph);
            if (!phase || !rules) continue;
            const expected = phase.dailyLossKind === "hard" && phase.dailyLoss ? phase.dailyLoss : 0;
            expect(rules.dailyLoss).toBe(expected);
          }
        }
      }
    }
  });

  it("garde la clé de programme dans le contrat, et seulement une clé bien formée", () => {
    expect(normalizeContract({ program: "alphafutures:advanced" }).program).toBe("alphafutures:advanced");
    expect(normalizeContract({ program: "sans-deux-points" }).program).toBeNull();
    expect(normalizeContract({}).program).toBeNull();
  });

  it("applique la consistance du programme, 0 quand il n'en a pas", () => {
    const base = resolveProgramRules(null, "50k", "eval");
    expect(base).toBeNull();
    const rules = { ...rulesForAccount({ account_type: "eval", eval_account_size: "50k" }, contractOf({}, "a"), null), consistencyPct: 0 };
    expect(resolveObjectives(contractOf({}, "a"), rules).consistencyPct).toBe(0);
    const noRule = rulesForAccount({ account_type: "eval", eval_account_size: "50k" }, contractOf({}, "a"), null);
    expect(resolveObjectives(contractOf({}, "a"), noRule).consistencyPct).toBe(50);
  });
});

describe("options à l'achat et familles", () => {
  const WITH_OPTIONS: PropProgram = { ...FAKE, options: { dd: ["intraday"], dailyLoss: true } };

  it("dédouble un programme en une variante par combinaison, la première gardant son id", () => {
    const out = expandOptions(WITH_OPTIONS);
    expect(out.map((p) => p.id)).toEqual(["fake", "fake-no-dll", "fake-intraday", "fake-intraday-no-dll"]);
    expect(out.every((p) => p.family === "fake" && !p.options)).toBe(true);
    expect(out[0].variant).toEqual({ dd: "eod", dailyLoss: true });
  });

  it("retire la perte journalière seulement là où la grille en parlait", () => {
    const noDll = expandOptions(WITH_OPTIONS).find((p) => p.id === "fake-no-dll")!;
    expect(programPhase(noDll, noDll.sizes[0], "funded")?.dailyLoss).toBeNull();
    expect(programPhase(noDll, noDll.sizes[0], "funded")?.dailyLossKind).toBeUndefined();
    // L'évaluation n'en disait rien : la complétion la dit « aucune ».
    expect(programPhase(noDll, noDll.sizes[0], "eval")?.dailyLoss).toBeNull();
  });

  it("porte le drawdown choisi dans les deux phases", () => {
    const intra = expandOptions(WITH_OPTIONS).find((p) => p.id === "fake-intraday")!;
    expect(programPhase(intra, intra.sizes[0], "eval")?.ddKind).toBe("intraday");
    expect(programPhase(intra, intra.sizes[0], "funded")?.ddKind).toBe("intraday");
  });

  it("réunit les jumeaux d'une famille sous un onglet à bascule de drawdown", () => {
    const tradeday = FIRM_CATALOGS.find((c) => c.brand === "tradeday")!;
    const quick = programTabs(tradeday).find((x) => x.id === "quick-pay")!;
    expect(tabAxes(quick)).toEqual({ track: [], dd: ["intraday", "eod"], dailyLoss: [] });
  });

  it("garde Apex en deux onglets, EOD et intraday", () => {
    const apex = FIRM_CATALOGS.find((c) => c.brand === "apex")!;
    expect(programTabs(apex).map((x) => x.id)).toEqual(["eod", "intraday"]);
  });

  it("fait l'emporter l'axe touché quand la combinaison exacte n'existe pas", () => {
    const members = expandOptions({ ...FAKE, options: { dailyLoss: true } });
    const only = [members[0], { ...members[1], variant: { dd: "intraday" as const, dailyLoss: false } }];
    expect(pickVariant(only, { dd: "eod", dailyLoss: false }, "dailyLoss").variant?.dailyLoss).toBe(false);
  });

  it("réunit le Select de Tradeify en un onglet, Flex / Daily en formule, le 300K en taille", () => {
    const tradeify = FIRM_CATALOGS.find((c) => c.brand === "tradeify")!;
    const select = programTabs(tradeify).find((x) => x.id === "select")!;
    expect(tabAxes(select).track).toEqual(["Flex", "Daily"]);
    for (const m of select.members) expect(programSize(m, "300k")).toBeTruthy();
    // La perte journalière du 300K ne déborde pas sur les autres tailles.
    const flex = select.members[0];
    expect(programPhase(flex, programSize(flex, "300k"), "eval")?.dailyLoss).toBe(4000);
    expect(programPhase(flex, programSize(flex, "50k"), "eval")?.dailyLoss).toBeNull();
  });

  it("retrouve un programme fondu dans un autre par son ancien id", () => {
    expect(findProgram("tradeify:select-300k-daily")?.program.id).toBe("select-daily");
    expect(resolveProgramRules("tradeify:select-300k-flex", "300k", "eval")?.target).toBe(14000);
  });

  it("ramène FTMO et Topstep à quelques onglets à bascules", () => {
    const tabsOf = (b: string) => programTabs(FIRM_CATALOGS.find((c) => c.brand === b)!);
    expect(tabsOf("ftmo").map((x) => x.id)).toEqual(["challenge", "instant", "futures"]);
    const combine = tabsOf("topstep").find((x) => x.id === "combine")!;
    expect(tabAxes(combine)).toMatchObject({ dd: ["eod", "static"], dailyLoss: [true, false] });
  });

  it("garde la formule quand la combinaison exacte manque", () => {
    const tradeify = FIRM_CATALOGS.find((c) => c.brand === "tradeify")!;
    const select = programTabs(tradeify).find((x) => x.id === "select")!;
    expect(pickVariant(select.members, { track: "Daily", dd: "intraday" }).id).toBe("select-daily");
  });

  it("donne à chaque famille au moins deux membres", () => {
    for (const c of FIRM_CATALOGS) {
      for (const tab of programTabs(c)) {
        if (c.families?.[tab.id]) expect(tab.members.length).toBeGreaterThan(1);
      }
    }
  });
});

describe("complétion du catalogue", () => {
  it("ne laisse aucune phase sans drawdown, type, perte journalière, jours minimum ni consistance", () => {
    const trous: string[] = [];
    for (const c of FIRM_CATALOGS) for (const p of c.programs) for (const ph of programPhases(p)) for (const s of p.sizes) {
      const r = programPhase(p, s, ph) as Record<string, unknown> | null;
      const champs = ["maxDD", "ddKind", "dailyLoss", "minDays", "consistencyPct", ...(ph === "eval" ? ["target"] : [])];
      for (const k of champs) if (r?.[k] === undefined) trous.push(`${c.brand}:${p.id} ${s.size} ${ph} ${k}`);
    }
    expect(trous).toEqual([]);
  });

  it("garde le drawdown intraday d'un programme intraday, et l'EOD d'un EOD", () => {
    const intraday = findProgram("apex:intraday")!.program;
    const eod = findProgram("apex:eod")!.program;
    for (const ph of ["eval", "funded"] as const) {
      expect(programPhase(intraday, intraday.sizes[0], ph)?.ddKind).toBe("intraday");
      expect(programPhase(eod, eod.sizes[0], ph)?.ddKind).toBe("eod");
    }
    expect(resolveProgramRules("apex:intraday", intraday.sizes[0].size, "eval")?.intraday).toBe(true);
    expect(resolveProgramRules("apex:eod", eod.sizes[0].size, "eval")?.intraday).toBe(false);
  });

  it("reprend en financé les limites que l'évaluation publie", () => {
    const miami = findProgram("tradeify:miami")!.program;
    const ev = programPhase(miami, miami.sizes[0], "eval")!;
    const fu = programPhase(miami, miami.sizes[0], "funded")!;
    expect(fu.maxDD).toBe(ev.maxDD);
    expect(fu.dailyLoss).toBe(ev.dailyLoss);
  });

  it("n'écrase jamais une valeur lue chez la firme", () => {
    const combine = findProgram("topstep:combine")!.program;
    expect(programPhase(combine, combine.sizes[0], "eval")?.minDays).toBe(2);
  });
});
