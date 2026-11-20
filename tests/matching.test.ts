import { describe, expect, it } from "vitest";
import { classify, reliability } from "@/lib/research";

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
