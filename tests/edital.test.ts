import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHeuristic } from "@/lib/edital/heuristic";
import { sniff } from "@/lib/edital/extract";
import { diffDrafts, validateAgainstText } from "@/lib/edital/analyze";

const text = fs.readFileSync("tests/fixtures/edital-ficticio.txt", "utf8");

describe("parser por regras do edital", () => {
  const d = parseHeuristic([text]);

  it("extrai as disciplinas sem inventar cabeçalhos de grupo", () => {
    expect(d.subjects.map((s) => s.title)).toEqual([
      "Língua Portuguesa",
      "Noções de Direito Constitucional",
      "Noções de Administração Pública",
    ]);
  });

  it("monta assuntos e subassuntos pela numeração", () => {
    const pt = d.subjects[0];
    expect(pt.children).toHaveLength(5);
    expect(pt.children[3].title).toBe("Domínio dos mecanismos de coesão textual");
    expect(pt.children[3].children.map((c) => c.title)).toEqual([
      "Emprego de elementos de referenciação, substituição e repetição, de conectores e de outros elementos de sequenciação textual",
      "Emprego de tempos e modos verbais",
    ]);
  });

  it("não confunde número de lei com item", () => {
    const dc = d.subjects[1];
    expect(dc.children.map((c) => c.title)).toContain("Poder Judiciário, conforme Lei nº 8.112/1990 quando aplicável");
    expect(dc.children).toHaveLength(4);
  });

  it("identifica metadados", () => {
    expect(d.exam.organizer).toBe("Cebraspe");
    expect(d.exam.name).toMatch(/^EDITAL Nº 1/);
    expect(d.exam.role).toContain("Técnico Judiciário");
    expect(d.criteria.some((c) => c.includes("eliminado"))).toBe(true);
    expect(d.legislation).toContain("Lei nº 14.133/2021");
    expect(d.stages[0].date).toBe("14/06/2026");
  });

  it("todo item é literal do documento", () => {
    const v = validateAgainstText(d, text);
    const flagged = v.subjects.flatMap((s) => [s, ...s.children]).filter((n) => n.flags.includes("not_in_text"));
    expect(flagged).toEqual([]);
  });
});

describe("validação contra o texto", () => {
  it("sinaliza tópicos que não aparecem no edital", () => {
    const d = parseHeuristic([text]);
    d.subjects[0].children.push({ title: "Física quântica avançada", page: null, excerpt: "Física quântica", flags: [], children: [] });
    const v = validateAgainstText(d, text);
    expect(v.subjects[0].children.at(-1)!.flags).toContain("not_in_text");
  });
});

describe("retificação (diff entre versões)", () => {
  it("detecta incluídos e removidos", () => {
    const a = parseHeuristic([text]);
    const b = parseHeuristic([text.replace("3 Domínio da ortografia oficial.", "3 Domínio da acentuação gráfica.")]);
    const diff = diffDrafts(a, b);
    expect(diff.added).toContain("Língua Portuguesa › Domínio da acentuação gráfica");
    expect(diff.removed).toContain("Língua Portuguesa › Domínio da ortografia oficial");
  });
});

describe("detecção de tipo de arquivo", () => {
  it("usa magic bytes", () => {
    expect(sniff(Buffer.from("%PDF-1.7 ..."), "x.pdf")).toBe("pdf");
    expect(sniff(Buffer.from("%PDF-1.7"), "x.txt")).toBe("pdf");
    expect(sniff(Buffer.from("MZ\0\0binary"), "virus.pdf")).toBeNull();
    expect(sniff(Buffer.from("texto simples"), "a.txt")).toBe("txt");
  });
});
