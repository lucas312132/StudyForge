import { describe, expect, it } from "vitest";
import { EXERCISES, exercisesFor, makeExercises } from "@/lib/learning/exercises";
import * as D from "@/lib/learning/quizzes-direito";
import * as G from "@/lib/learning/quizzes-gestao";

const ids = (topic: string, subject: string) => exercisesFor(topic, subject).map((e) => e.id);

describe("demais matérias: ligação assunto × disciplina", () => {
  it("Direito", () => {
    expect(ids("Princípios fundamentais", "Noções de Direito Constitucional")).toEqual(["cf-fundamentais"]);
    expect(ids("Princípios fundamentais", "Língua Portuguesa")).toEqual([]); // o filtro de disciplina evita confusão
    expect(ids("Direitos e garantias fundamentais", "Direito Constitucional")).toEqual(expect.arrayContaining(["cf-remedios", "cf-politicos"]));
    expect(ids("Nacionalidade", "Direito Constitucional")).toEqual(["cf-nacionalidade"]);
    expect(ids("Atos administrativos", "Direito Administrativo")).toEqual(["adm-atos"]);
    expect(ids("Princípios da administração pública", "Noções de Administração Pública")).toEqual(["adm-principios"]);
    expect(ids("Licitações e contratos, conforme Lei nº 14.133/2021", "Noções de Administração Pública")).toEqual(["licitacoes"]);
    expect(ids("Crimes contra a administração pública", "Direito Penal")).toEqual(["penal-adm"]);
    expect(ids("Inquérito policial", "Direito Processual Penal")).toEqual(["proc-penal"]);
    expect(ids("Capacidade processual", "Direito Processual Civil")).toEqual([]);
    expect(ids("Pessoas naturais: personalidade e capacidade", "Direito Civil")).toEqual(["civil-pessoas"]);
    expect(ids("Lei nº 8.112/1990", "Legislação")).toEqual(["servidores-8112"]);
    expect(ids("Ética no serviço público", "Ética")).toEqual(["etica"]);
    expect(ids("Aritmética", "Matemática")).not.toContain("etica");
  });

  it("Gestão, redação oficial, AFO e contabilidade", () => {
    expect(ids("Planejamento estratégico", "Administração Geral")).toEqual(["adm-funcoes"]);
    expect(ids("Motivação", "Administração Geral")).toEqual(["adm-motivacao"]);
    expect(ids("Modelos de administração pública: patrimonialista, burocrático e gerencial", "Administração Pública")).toEqual(["adm-modelos"]);
    expect(ids("Redação oficial", "Língua Portuguesa")).toEqual(["redacao-oficial"]);
    expect(ids("Plano plurianual, LDO e LOA", "AFO")).toEqual(["afo-instrumentos"]);
    expect(ids("Créditos adicionais", "Administração Financeira e Orçamentária")).toEqual(["afo-execucao"]);
    expect(ids("Patrimônio: equação patrimonial", "Contabilidade Geral")).toEqual(expect.arrayContaining(["contab-equacao", "contab-contas"]));
    expect(ids("Patrimônio cultural", "Direito Constitucional")).toEqual([]);
  });
});

describe("integridade dos itens", () => {
  const all = Object.entries({ ...D, ...G }).filter(([, v]) => Array.isArray(v) && (v as { q?: string }[])[0]?.q) as [string, { q: string; ok: string; bad: string[]; rule: string }[]][];
  it("cada item tem uma única resposta certa, 3+ distratores distintos e a regra", () => {
    expect(all.length).toBeGreaterThan(15);
    for (const [, items] of all)
      for (const it of items) {
        expect(it.bad).not.toContain(it.ok);
        expect(new Set(it.bad).size).toBe(it.bad.length);
        expect(it.bad.length).toBeGreaterThanOrEqual(3);
        expect(it.rule.length).toBeGreaterThan(10);
      }
  });

  it("equação patrimonial: PL = Ativo − Passivo e situação correta", () => {
    const kind = EXERCISES.find((e) => e.id === "contab-equacao")!;
    for (let seed = 1; seed <= 200; seed++) {
      const [q] = makeExercises([kind], 1, seed);
      const [a, p] = [...q.stem.matchAll(/R\$\s*([\d.]+),00/g)].map((m) => Number(m[1].replace(/\./g, "")));
      const pl = a - p;
      const ans = q.options[Number(q.answer)];
      expect(ans.startsWith(pl.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))).toBe(true);
      expect(ans.endsWith(pl > 0 ? "situação líquida ativa" : "passivo a descoberto")).toBe(true);
    }
  });

  it("todos os geradores produzem questões válidas", () => {
    for (const k of EXERCISES)
      for (let seed = 1; seed <= 40; seed++) expect(makeExercises([k], 1, seed), `${k.id} ${seed}`).toHaveLength(1);
  });
});
