import { describe, expect, it } from "vitest";
import { parseRules, perItem, project, realVsPlatform, toCertoErrado } from "@/lib/learning/approval";
import { EXERCISES, makeExercises, rng } from "@/lib/learning/exercises";

const EDITAL =
  "A organização do certame fica a cargo do Cebraspe. 1.1 A prova objetiva terá 120 itens. Será eliminado o candidato que obtiver nota inferior a 40% na prova objetiva. Será considerado aprovado o candidato que obtiver nota mínima de 60 pontos.";

describe("regras do edital", () => {
  it("lê banca, itens, mínimo percentual e nota mínima", () => {
    expect(parseRules("Cebraspe", EDITAL)).toEqual({ banca: "Cebraspe", cebraspe: true, totalItems: 120, minPct: 0.4, minPoints: 60, minPctPerSubject: null });
    expect(parseRules("FGV", "Sem critérios aqui.")).toEqual({ banca: "FGV", cebraspe: false, totalItems: null, minPct: null, minPoints: null, minPctPerSubject: null });
  });

  it("separa o mínimo por disciplina do mínimo da prova", () => {
    const r = parseRules("FCC", "Será eliminado quem obtiver nota inferior a 30% em qualquer uma das disciplinas. Será eliminado quem obtiver menos de 50 pontos; nota inferior a 50% no total.");
    expect(r.minPctPerSubject).toBe(0.3);
    expect(r.minPct).toBe(0.5);
  });

  it("Cebraspe: errada anula certa, e abaixo de 50% compensa deixar em branco", () => {
    expect(perItem(0.8, true)).toBeCloseTo(0.6);
    expect(perItem(0.4, true)).toBe(0);
    expect(perItem(0.4, false)).toBe(0.4);
  });
});

describe("projeção", () => {
  const rules = parseRules("FGV", EDITAL.replace("Cebraspe", "outra"));
  it("usa o corte mais exigente e pondera pelo nº de itens", () => {
    const r = project(rules, [
      { id: "a", title: "Português", items: 80, n: 10, correct: 5 },
      { id: "b", title: "Direito", items: 40, n: 10, correct: 8 },
    ]);
    expect(r.cut).toBe(0.5); // 60 de 120 pontos > 40%
    expect(r.projected).toBeCloseTo((80 * 0.5 + 40 * 0.8) / 120);
    expect(r.rows[0].id).toBe("a"); // mais pontos a ganhar: 80 itens × 30 p.p.
    expect(r.rows[0].gain).toBeCloseTo(24);
  });

  it("marca risco de eliminação por disciplina e põe no topo", () => {
    const r = project({ ...rules, minPctPerSubject: 0.3 }, [
      { id: "a", title: "A", items: 60, n: 10, correct: 7 },
      { id: "b", title: "B", items: 10, n: 10, correct: 2 },
    ]);
    expect(r.rows[0]).toMatchObject({ id: "b", belowMin: true });
    expect(r.rows[1].belowMin).toBe(false);
  });

  it("sem dados suficientes não projeta; sem divisão por disciplina estima igualmente", () => {
    const r = project(rules, [
      { id: "a", title: "A", items: null, n: 2, correct: 2 },
      { id: "b", title: "B", items: null, n: 0, correct: 0 },
    ]);
    expect(r.projected).toBeNull();
    expect(r.unmeasured).toHaveLength(2);
    expect(r.rows.every((x) => x.itemsUsed === 60 && x.estimatedItems)).toBe(true);
  });
});

describe("Certo/Errado", () => {
  it("o gabarito do item corresponde à alternativa exibida", () => {
    const r = rng(7);
    let c = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const [x] = makeExercises([EXERCISES[seed % EXERCISES.length]], 1, seed);
      const tf = toCertoErrado(x, r);
      const shown = tf.stem.split("\n\nResposta proposta: ")[1].split("\n\nJulgue")[0];
      expect(tf.kind).toBe("tf");
      expect(tf.answer).toBe(shown === x.options[Number(x.answer)] ? "C" : "E");
      if (tf.answer === "C") c++;
    }
    expect(c).toBeGreaterThan(60);
    expect(c).toBeLessThan(140);
  });
});

describe("prova real × plataforma", () => {
  it("só compara com amostra suficiente e aponta quando a prova real é mais difícil", () => {
    expect(realVsPlatform({ real_n: 4, real_ok: 1, other_n: 50, other_ok: 40 })).toBeNull();
    expect(realVsPlatform({ real_n: 20, real_ok: 10, other_n: 50, other_ok: 40 })).toMatchObject({ real: 0.5, other: 0.8, harder: true });
    expect(realVsPlatform({ real_n: 20, real_ok: 15, other_n: 50, other_ok: 40 })).toMatchObject({ harder: false });
  });
});
