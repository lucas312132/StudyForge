import { describe, expect, it, afterEach, vi } from "vitest";
import { abstractText, ACADEMIC_KIND, bookMatchesSubject, classify, openalex, reliability, wikiFetch } from "@/lib/research";

describe("ContentValidator — correspondência com o edital", () => {
  const topic = "Atos administrativos";
  const subject = "Noções de Administração Pública";

  it("exata quando título e texto cobrem o assunto", () => {
    expect(classify(topic, subject, { title: "Ato administrativo", snippet: "Todo ato administrativo é ato jurídico de direito público" }).level).toBe("exact");
  });
  it("parcial quando só o texto trata do assunto", () => {
    expect(classify(topic, subject, { title: "Ato negocial", snippet: "Atos negociais diferem dos outros atos administrativos" }).level).toBe("partial");
  });
  it("complementar quando só a disciplina corresponde", () => {
    expect(classify(topic, subject, { title: "Burocracia", snippet: "A administração pública brasileira e suas noções de gestão" }).level).toBe("complementary");
  });
  it("não relacionado é identificado", () => {
    expect(classify(topic, subject, { title: "Futebol", snippet: "Campeonato brasileiro de futebol" }).level).toBe("unrelated");
  });
  it("confiabilidade por domínio", () => {
    expect(reliability("https://www.planalto.gov.br/ccivil_03/leis/l8112.htm")).toMatch(/oficial/);
    expect(reliability("https://pt.wikipedia.org/wiki/X")).toMatch(/Média/);
  });
});

describe("fontes abertas novas", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("OpenAlex: só guarda link e trecho do resumo, nunca o texto do artigo; descarta obra sem link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          results: [
            {
              title: "Atos administrativos e sua invalidação",
              doi: "https://doi.org/10.1/x",
              publication_year: 2021,
              open_access: { oa_url: "https://periodicos.exemplo.edu.br/a.pdf" },
              primary_location: { license: "cc-by", source: { display_name: "Revista de Direito" } },
              abstract_inverted_index: { "O": [0], "ato": [1], "administrativo": [2], "é": [3], "válido": [4] },
            },
            { title: "Sem link", doi: null, publication_year: 2020, open_access: { oa_url: null }, primary_location: null, abstract_inverted_index: null },
          ],
        }),
      ),
    );
    const r = await openalex("atos administrativos");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ url: "https://periodicos.exemplo.edu.br/a.pdf", body: null, license: "CC BY", kind: ACADEMIC_KIND, sourceName: "OpenAlex · Revista de Direito", publishedAt: "2021-01-01" });
    expect(r[0].snippet).toBe("O ato administrativo é válido");
    expect(reliability(r[0].url, r[0].kind)).toMatch(/^Alta — artigo acadêmico/);
  });

  it("resumo do OpenAlex é remontado na ordem das posições", () => {
    expect(abstractText({ b: [1], a: [0, 2] })).toBe("a b a");
  });

  it("Wikiversidade: portal de concursos vale para qualquer disciplina; livro de outra matéria não", () => {
    expect(bookMatchesSubject("Portal:Concursos/Atos Administrativos", "Direito Administrativo")).toBe(true);
    expect(bookMatchesSubject("Lógica Matemática/Cálculo Proposicional", "Raciocínio Lógico")).toBe(true);
    expect(bookMatchesSubject("Direito Administrativo Intermediário/Ato administrativo", "Direito Administrativo")).toBe(true);
    expect(bookMatchesSubject("Covid-19 e Educação/Vigilância", "Direito Constitucional")).toBe(false);
  });
});

describe("chamadas educadas à Wikimedia", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uma chamada por vez e, no 429, espera o Retry-After e tenta de novo", async () => {
    let active = 0;
    let maxActive = 0;
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        calls++;
        await new Promise((r) => setTimeout(r, 20));
        active--;
        return calls === 1 ? new Response("", { status: 429, headers: { "retry-after": "1" } }) : new Response("{}", { status: 200 });
      }),
    );
    const t0 = Date.now();
    const [a, b, c] = await Promise.all([wikiFetch("https://w/1"), wikiFetch("https://w/2"), wikiFetch("https://w/3")]);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    expect(calls).toBe(4); // 1ª voltou 429 e foi repetida
    expect(maxActive).toBe(1);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(1000);
  });
});
