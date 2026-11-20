import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { combine, parseGabarito, parseProva } from "@/lib/learning/past-exams";

const tf = fs.readFileSync("tests/fixtures/prova-ficticia.txt", "utf8");
const mcq = fs.readFileSync("tests/fixtures/prova-ficticia-mcq.txt", "utf8");
const NODES = [
  { id: "ms", title: "Remédios constitucionais: mandado de segurança", subject: "Direito Constitucional" },
  { id: "atos", title: "Atos administrativos", subject: "Direito Administrativo" },
  { id: "lic", title: "Licitações e contratos", subject: "Direito Administrativo" },
];

describe("gabarito", () => {
  it("lê pares em vários formatos e a tabela do Cebraspe", () => {
    expect([...parseGabarito("1 C 2 E 3 C 4 X", true)]).toEqual([
      [1, "CERTO"],
      [2, "ERRADO"],
      [3, "CERTO"],
      [4, "ANULADA"],
    ]);
    expect([...parseGabarito("01-B; 02-C\n03 – anulada", false)]).toEqual([
      [1, "B"],
      [2, "C"],
      [3, "ANULADA"],
    ]);
    expect([...parseGabarito("Item 1 2 3\nGabarito C E C", true)]).toEqual([
      [1, "CERTO"],
      [2, "ERRADO"],
      [3, "CERTO"],
    ]);
  });
});

describe("prova", () => {
  it("itens Certo/Errado em sequência, sem confundir números do texto", () => {
    const items = parseProva(tf);
    expect(items.map((i) => i.number)).toEqual([1, 2, 3, 4]);
    expect(items.every((i) => i.kind === "tf")).toBe(true);
    expect(items[1].stem).toContain("art. 5º, inciso 73"); // "73" no meio da frase não vira item
  });

  it("múltipla escolha com (A) e A)", () => {
    const items = parseProva(mcq);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: "mcq", options: ["Razoabilidade", "Eficiência", "Proporcionalidade", "Segurança jurídica", "Motivação"] });
    expect(items[0].stem).toMatch(/^Assinale/);
    expect(items[1].options).toEqual(["concurso", "leilão", "pregão", "diálogo competitivo"]);
    expect(items[1].stem).toContain("14.133");
  });
});

describe("junção e revisão", () => {
  it("aplica o gabarito, marca problemas e sugere o assunto", () => {
    const out = combine(parseProva(tf), parseGabarito("1 C 2 E 3 C 4 X", true), NODES);
    expect(out.map((o) => o.answer)).toEqual(["C", "E", "C", null]);
    expect(out[3].problem).toMatch(/Anulada/);
    expect(out[0].nodeId).toBe("ms");
    expect(out[2].nodeId).toBe("atos");

    const m = combine(parseProva(mcq), parseGabarito("1-B 2-E", false), NODES);
    expect(m[0].answer).toBe("1");
    expect(m[1].answer).toBeNull(); // E não existe: só 4 alternativas
    expect(m[1].problem).toMatch(/não corresponde/);
    expect(m[1].nodeId).toBe("lic");
  });

  it("item sem gabarito é sinalizado, não adivinhado", () => {
    const out = combine(parseProva(tf), parseGabarito("1 C", true), NODES);
    expect(out[1]).toMatchObject({ answer: null, problem: "Sem gabarito para este número" });
  });
});

describe("texto-base (Cebraspe)", () => {
  const txt = fs.readFileSync("tests/fixtures/prova-ficticia-textos.txt", "utf8");
  it("separa o texto do grupo seguinte e anexa a cada item do grupo", () => {
    const items = parseProva(txt);
    expect(items.map((i) => i.number)).toEqual([1, 2, 3, 4]);
    expect(items[1].stem).toBe("Segundo o texto, a cortesia é dispensável no atendimento."); // sem o Texto 1A1-II colado
    expect(items[0].context).toContain("A eficiência, princípio da administração");
    expect(items[0].context).toMatch(/julgue os itens a seguir\.$/);
    expect(items[1].context).toBe(items[0].context);
    expect(items[2].context).toMatch(/^Texto 1A1-II/);
    expect(items[3].context).toBe(items[2].context);
  });

  it("linha quebrada no meio da frase não vira texto-base", () => {
    const items = parseProva("1 O ato foi praticado pela autoridade e\nConsiderando a lei, é válido.\n2 Outro item qualquer de teste.");
    expect(items[0].stem).toContain("Considerando a lei");
    expect(items[1].context).toBeNull();
  });

  it("prova sem texto-base não ganha contexto inventado", () => {
    expect(parseProva(mcq).every((i) => i.context === null)).toBe(true);
  });
});
