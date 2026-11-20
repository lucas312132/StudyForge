import { describe, expect, it } from "vitest";
import { EXERCISES, exercisesFor, makeExercises } from "@/lib/learning/exercises";
import { ACENTUACAO, CONCORDANCIA, CRASE, ORTOGRAFIA } from "@/lib/learning/portuguese";
import { ARQUIVAMENTO, EMAIL, GESTAO_DOC, INTERNET, PRINCIPIOS, PROTOCOLO, SEGURANCA } from "@/lib/learning/quizzes";
import { bookMatchesSubject, searchQuery } from "@/lib/research";

describe("exercícios de matemática e RLM", () => {
  it("liga assuntos do edital aos geradores certos e não inventa para outras matérias", () => {
    const ids = (t: string) => exercisesFor(t).map((e) => e.id);
    expect(ids("Porcentagem")).toEqual(["porcentagem"]);
    expect(ids("Juros simples e compostos")).toEqual(expect.arrayContaining(["juros-simples", "juros-compostos"]));
    expect(ids("Juros compostos")).toEqual(["juros-compostos"]);
    expect(ids("Equações de 1º grau")).toEqual(["equacao1"]);
    expect(ids("Regra de três simples e composta")).toEqual(["regra3"]);
    expect(ids("Estruturas lógicas; lógica de argumentação")).toEqual(["logica"]);
    expect(ids("Compreensão e interpretação de textos")).toEqual([]);
    expect(ids("Atualidades")).toEqual([]);
    expect(ids("Mídias sociais")).toEqual([]);
  });

  it("toda questão tem 4–5 alternativas distintas e o gabarito aponta para a conta certa", () => {
    for (const k of EXERCISES)
      for (let seed = 1; seed <= 300; seed++) {
        const made = makeExercises([k], 1, seed);
        expect(made, `${k.id} seed ${seed}`).toHaveLength(1); // todo gerador precisa produzir questão válida
        for (const q of made) {
          expect(q.options.length).toBeGreaterThanOrEqual(4);
          expect(new Set(q.options).size).toBe(q.options.length);
          const i = Number(q.answer);
          expect(i).toBeGreaterThanOrEqual(0);
          expect(q.explanation).toContain(q.options[i]); // a resolução chega exatamente ao valor marcado
        }
      }
  });

  it("o gabarito confere com o cálculo (juros compostos)", () => {
    const [q] = makeExercises([EXERCISES.find((e) => e.id === "juros-compostos")!], 1, 42);
    const [c, i, t] = [...q.stem.matchAll(/\d[\d.]*(?:,\d+)?/g)].map((m) => Number(m[0].replace(/\./g, "").replace(",", ".")));
    const expected = (c * (1 + i / 100) ** t).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    expect(q.options[Number(q.answer)]).toBe(expected);
  });

  it("gera quantidade pedida, sem repetir enunciado", () => {
    const qs = makeExercises(EXERCISES, 20, 7);
    expect(qs).toHaveLength(20);
    expect(new Set(qs.map((q) => q.stem)).size).toBe(20);
  });
});

describe("exercícios de português", () => {
  it("liga os assuntos de gramática e não inventa para interpretação de texto", () => {
    const ids = (t: string) => exercisesFor(t).map((e) => e.id);
    expect(ids("Emprego do sinal indicativo de crase")).toEqual(["crase"]);
    expect(ids("Concordância verbal e nominal")).toEqual(["concordancia"]);
    expect(ids("Acentuação gráfica")).toEqual(["acentuacao"]);
    expect(ids("Ortografia oficial")).toEqual(["ortografia"]);
    expect(ids("Compreensão e interpretação de textos")).toEqual([]);
  });

  it("lacunas: uma única resposta certa, distratores distintos, frase com lacuna", () => {
    for (const it of [...CRASE, ...CONCORDANCIA]) {
      expect(it.s).toContain("___");
      expect(it.bad).not.toContain(it.ok);
      expect(new Set(it.bad).size).toBe(it.bad.length);
    }
  });

  it("grafias: nenhuma forma errada coincide com uma forma certa (senão haveria duas respostas)", () => {
    for (const set of [ACENTUACAO, ORTOGRAFIA]) {
      const ok = new Set(set.map((p) => p.ok));
      expect(ok.size).toBe(set.length);
      for (const p of set) {
        expect(p.bad).not.toBe(p.ok);
        expect(ok.has(p.bad)).toBe(false);
      }
      const kind = EXERCISES.find((e) => e.id === (set === ACENTUACAO ? "acentuacao" : "ortografia"))!;
      for (let seed = 1; seed <= 100; seed++) {
        const [q] = makeExercises([kind], 1, seed);
        expect(q.options.filter((o) => ok.has(o))).toEqual([q.options[Number(q.answer)]]);
      }
    }
  });

  it("busca sem palavras genéricas do edital", () => {
    expect(searchQuery("Emprego do sinal indicativo de crase")).toBe("crase");
    expect(searchQuery("Concordância verbal e nominal")).toBe("Concordância verbal nominal");
  });
});

describe("Wikilivros: livro da mesma disciplina", () => {
  it("aceita o livro de Português para Língua Portuguesa e recusa o de Inglês", () => {
    expect(bookMatchesSubject("Português/Acentuação e sinais auxiliares da escrita", "Língua Portuguesa")).toBe(true);
    expect(bookMatchesSubject("Inglês/Gramática/Vocabulário/Acentuação gráfica", "Língua Portuguesa")).toBe(false);
    expect(bookMatchesSubject("Matemática para concursos/Porcentagem", "Matemática")).toBe(true);
    expect(bookMatchesSubject("Guia do Linux/Configuração/Acentuação", "Língua Portuguesa")).toBe(false);
  });
});

describe("informática e arquivologia", () => {
  it("liga os assuntos típicos do edital", () => {
    const ids = (t: string) => exercisesFor(t).map((e) => e.id);
    expect(ids("Planilhas eletrônicas")).toEqual(["planilhas"]);
    expect(ids("Segurança da informação")).toEqual(["seguranca"]);
    expect(ids("Correio eletrônico")).toEqual(["email"]);
    expect(ids("Conceitos de Internet e intranet")).toEqual(["internet"]);
    expect(ids("Gestão de documentos")).toEqual(["gestao-doc"]);
    expect(ids("Protocolo")).toEqual(["protocolo"]);
    expect(ids("Métodos de arquivamento")).toEqual(["arquivamento"]);
    expect(ids("Segurança pública")).toEqual([]); // não confundir com segurança da informação
    expect(ids("Tecnologia da informação")).toEqual([]);
  });

  it("itens conceituais: uma única resposta certa e distratores distintos", () => {
    for (const set of [SEGURANCA, EMAIL, INTERNET, GESTAO_DOC, PRINCIPIOS, PROTOCOLO, ARQUIVAMENTO])
      for (const it of set) {
        expect(it.bad).not.toContain(it.ok);
        expect(new Set(it.bad).size).toBe(it.bad.length);
        expect(it.bad.length).toBeGreaterThanOrEqual(3);
      }
  });

  it("planilha: o gabarito confere com a conta", () => {
    const kind = EXERCISES.find((e) => e.id === "planilhas")!;
    for (let seed = 1; seed <= 200; seed++) {
      const [q] = makeExercises([kind], 1, seed);
      const m = q.stem.match(/A1 = (\d+), A2 = (\d+), A3 = (\d+), A4 = (\d+)\. Qual o resultado de =(.+?)\(A1:A4(?:;">(\d+)")?\)/);
      if (!m) continue; // pergunta de cópia de fórmula
      const v = m.slice(1, 5).map(Number);
      const lim = Number(m[6]);
      const expected = { SOMA: v.reduce((a, b) => a + b), MÉDIA: v.reduce((a, b) => a + b) / 4, MÁXIMO: Math.max(...v), MÍNIMO: Math.min(...v), "CONT.SE": v.filter((x) => x > lim).length }[m[5]]!;
      expect(q.options[Number(q.answer)]).toBe(expected.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
    }
  });
});
