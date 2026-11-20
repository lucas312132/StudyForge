import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { citationLabel, cleanForQuestions, extractLawText, legalRefsFor, parseCitations, sliceArticles } from "@/lib/legal";
import { autoQuestions } from "@/lib/learning/teaching";

const cfText = extractLawText(fs.readFileSync("tests/fixtures/legin/cf-recorte.html", "utf8"));

describe("citações de normas no edital", () => {
  it("reconhece leis, LC, decreto-lei, decreto e a Constituição, com artigos", () => {
    const cs = parseCitations(
      "Lei nº 8.112/1990; Lei Complementar nº 101, de 4 de maio de 2000; Decreto-Lei nº 2.848/40; Decreto nº 1.171/1994; arts. 37 a 41 da Constituição Federal; Lei 9.784/99, art. 2º.",
    );
    const by = (k: string) => cs.find((c) => c.kind === k)!;
    expect(by("lei")).toMatchObject({ number: "8112", year: "1990", arts: null });
    expect(by("leicom")).toMatchObject({ number: "101", year: "2000" });
    expect(by("declei")).toMatchObject({ number: "2848", year: "1940" });
    expect(by("decreto")).toMatchObject({ number: "1171", year: "1994" });
    expect(by("cf").arts).toEqual([37, 41]);
    expect(cs.find((c) => c.number === "9784")).toMatchObject({ year: "1999", arts: [2, 2] });
    expect(cs.filter((c) => c.kind === "lei")).toHaveLength(2);
    expect(citationLabel(by("lei"))).toBe("Lei nº 8.112/1990");
  });

  it("decreto-lei não é confundido com decreto", () => {
    const cs = parseCitations("Decreto-Lei nº 3.689/1941");
    expect(cs.map((c) => c.kind)).toEqual(["declei"]);
  });

  it("liga assuntos constitucionais ao título/capítulo da CF", () => {
    const r = legalRefsFor({ title: "Direitos e garantias fundamentais", subject: "Noções de Direito Constitucional" });
    expect(r).toEqual([expect.objectContaining({ kind: "cf", arts: [5, 17], how: "named" })]);
    expect(legalRefsFor({ title: "Direitos sociais", subject: "Direito Constitucional" })[0].arts).toEqual([6, 11]);
    expect(legalRefsFor({ title: "Intervenção do Estado na propriedade", subject: "Direito Administrativo" })).toEqual([]);
  });

  it("liga temas às leis que os regulam, sem inventar nada para temas sem norma", () => {
    expect(legalRefsFor({ title: "Improbidade administrativa", subject: "Direito Administrativo" })[0]).toMatchObject({ number: "8429", how: "theme" });
    expect(legalRefsFor({ title: "Código Penal: parte geral", subject: "Direito Penal" })[0]).toMatchObject({ kind: "declei", number: "2848", how: "named" });
    expect(legalRefsFor({ title: "Compreensão e interpretação de textos", subject: "Língua Portuguesa" })).toEqual([]);
  });
});

describe("texto oficial (LegIn)", () => {
  it("extrai do art. 1º em diante, sem cabeçalho nem assinaturas", () => {
    expect(cfText.startsWith("Art. 1º A República Federativa do Brasil")).toBe(true);
    expect(cfText).not.toMatch(/CÂMARA DOS DEPUTADOS|Ulysses Guimarães/);
  });
  it("recorta artigos e ignora o ADCT (que recomeça a numeração)", () => {
    const art5 = sliceArticles(cfText, 5, 5);
    expect(art5.startsWith("Art. 5º Todos são iguais perante a lei")).toBe(true);
    expect(art5).not.toMatch(/^Art\. 6/m);
    const one = sliceArticles(cfText, 1, 1);
    expect(one).toMatch(/^Art\. 1º A República/);
    expect(one).not.toMatch(/Presidente do Supremo Tribunal Federal e os membros do Congresso/); // art. 1º do ADCT
  });
  it("texto para questões sai sem anotações de alteração e as questões citam a norma", () => {
    const clean = cleanForQuestions(sliceArticles(cfText, 5, 6));
    expect(clean).not.toMatch(/Redação dada|Incluído pela|Vide/i);
    const qs = autoQuestions(clean, "Constituição Federal");
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      expect(q.explanation).toContain("Constituição Federal");
      expect(new Set(q.options.map((o) => /^\p{Lu}/u.test(o))).size).toBe(1); // a caixa não denuncia o gabarito
    }
  });
});
