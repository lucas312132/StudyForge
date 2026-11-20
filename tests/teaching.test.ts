import { describe, expect, it } from "vitest";
import wiki from "./fixtures/wiki-ato-administrativo.json";
import { autoQuestions, isCorrect, lessonFromSources } from "@/lib/learning/teaching";

const text = (Object.values((wiki as { query: { pages: Record<string, { extract: string }> } }).query.pages)[0]).extract;

describe("questões geradas a partir da fonte (modo sem IA)", () => {
  const qs = autoQuestions(text, "Ato administrativo (Wikipédia)");

  it("gera questões com gabarito válido e trecho original citado", () => {
    expect(qs.length).toBeGreaterThanOrEqual(2);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map((o) => o.toLowerCase().slice(0, 6))).size).toBe(4); // sem variações do mesmo termo
      const right = q.options[Number(q.answer)];
      expect(q.stem).toContain("_____");
      expect(q.explanation).toContain(right); // a frase original contém o termo correto
      expect(q.explanation).toContain("Wikipédia");
    }
  });

  it("o gabarito não fica sempre na mesma posição", () => {
    expect(new Set(qs.map((q) => q.answer)).size).toBeGreaterThan(1);
  });

  it("aula sem IA só usa o texto da fonte e cita a URL", () => {
    const l = lessonFromSources(
      { path: "Adm › Atos administrativos", excerpt: null, page: null, subtopics: [], sources: [{ title: "Ato administrativo", url: "https://pt.wikipedia.org/wiki/Ato_administrativo", text }], learner: { level: "iniciante", status: "not_started", accuracy: null, recentErrors: [], selfRating: null }, banca: null },
      0,
    )!;
    expect(l.sourcesUsed).toEqual(["https://pt.wikipedia.org/wiki/Ato_administrativo"]);
    for (const t of l.theory) expect(text.replace(/\s+/g, " ")).toContain(t.text.replace(/\s+/g, " "));
  });

  it("sem fonte com texto, não inventa aula", () => {
    expect(lessonFromSources({ path: "x", excerpt: null, page: null, subtopics: [], sources: [], learner: { level: "", status: "", accuracy: null, recentErrors: [], selfRating: null }, banca: null }, 0)).toBeNull();
  });
});

describe("correção", () => {
  it("múltipla escolha, certo/errado e discursiva autoavaliada", () => {
    expect(isCorrect("mcq", "2", "2")).toBe(true);
    expect(isCorrect("mcq", "2", "1")).toBe(false);
    expect(isCorrect("tf", "C", "c")).toBe(true);
    expect(isCorrect("open", "resposta-modelo", "C")).toBe(true);
    expect(isCorrect("open", "resposta-modelo", "E")).toBe(false);
  });
});
