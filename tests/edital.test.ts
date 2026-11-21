import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { fillWeights, isoDate, parseHeuristic } from "@/lib/edital/heuristic";
import { sniff } from "@/lib/edital/extract";
import { analysisToDraft, diffDrafts, fillMissingTopics, validateAgainstText } from "@/lib/edital/analyze";
import { DraftNodeSchema, TITLE_MAX } from "@/lib/edital/types";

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

describe("só o conteúdo programático vira disciplina", () => {
  it("retificação sem conteúdo programático não gera nenhuma disciplina", () => {
    const ret = fs.readFileSync("tests/fixtures/edital-retificacao-cronograma.txt", "utf8");
    const d = parseHeuristic([ret]);
    expect(d.subjects).toEqual([]);
    expect(d.warnings.join(" ")).toMatch(/conteúdo programático/i);
  });

  it("menção ao conteúdo programático no meio do texto não abre a seção", () => {
    const doc = `3 DOS REQUISITOS
3.1 O CONTEÚDO PROGRAMÁTICO está no Anexo II.
REQUISITOS: 1 Ter diploma. 2 Estar quite com o serviço militar.
${text}`;
    const titles = parseHeuristic([doc]).subjects.map((s) => s.title);
    expect(titles).not.toContain("Requisitos");
    expect(titles).toContain("Língua Portuguesa");
  });

  it("título no formato \"ANEXO II – CONTEÚDO PROGRAMÁTICO\" abre a seção", () => {
    const doc = `NOTAS: 1 Texto que não é matéria.
ANEXO II – CONTEÚDO PROGRAMÁTICO
DIREITO PENAL: 1 Crimes contra a pessoa. 2 Crimes contra o patrimônio.`;
    expect(parseHeuristic([doc]).subjects.map((s) => s.title)).toEqual(["Direito Penal"]);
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

describe("data da prova", () => {
  it("lê a data de aplicação da prova e não inventa quando não há", async () => {
    const { examDate } = await import("@/lib/edital/heuristic");
    expect(parseHeuristic([text]).exam.examDate).toBe("2026-06-14");
    expect(examDate("21 APLICAÇÃO DAS PROVAS OBJETIVAS 07/02/2027")).toBe("2027-02-07");
    expect(examDate(fs.readFileSync("tests/fixtures/edital-retificacao-cronograma.txt", "utf8"))).toBeNull();
  });
});

describe("edital real com formatos misturados (ALEPA, Anexo II)", () => {
  const pages = fs.readFileSync("tests/fixtures/edital-alepa-anexo2.txt", "utf8").split("\f");
  const d = parseHeuristic(pages);
  const titles = d.subjects.map((s) => s.title);
  const topicsOf = (t: string) => d.subjects.find((s) => s.title === t)?.children.map((c) => c.title) ?? [];

  it("reconhece disciplinas em linha própria, 'Disciplina:' e blocos de cargo", () => {
    expect(titles).toEqual(
      expect.arrayContaining([
        "Língua Portuguesa",
        "Legislação e Ética no Serviço Público",
        "Noções de Informática",
        "Raciocínio Lógico",
        "Direito Administrativo",
        "Direito Constitucional",
        "Processo Legislativo e Técnica Legislativa",
        "Noções de Direitos Humanos",
        "Cargo 04: Analista Legislativo - Auditoria PL.AL.103",
        "Cargo 11: Analista Legislativo - Administração PL.AL.081",
      ]),
    );
  });

  it("não transforma cabeçalho de página, instituição ou subárea de assunto em disciplina", () => {
    for (const t of titles) expect(t).not.toMatch(/assembl|concurso p|anexo|edital de abertura|sistemas operacionais|auditoria governamental/i);
  });

  it("assuntos sem numeração são separados por ponto e ponto e vírgula", () => {
    expect(topicsOf("Língua Portuguesa")).toEqual(expect.arrayContaining(["Ortografia", "Acentuação gráfica", "Emprego do sinal indicativo de crase"]));
  });

  it("frase quebrada na troca de página continua inteira, sem o cabeçalho no meio", () => {
    const all = d.subjects.flatMap((s) => [s, ...s.children, ...s.children.flatMap((c) => c.children)]).map((n) => n.title);
    expect(all.some((t) => /Linkedin, WhatsApp/.test(t))).toBe(true);
    expect(all.some((t) => /CONCURSO PÚBLICO N|ASSEMBL[ÉE]IA LEGISLATIVA DO ESTADO/.test(t))).toBe(false);
  });

  it("assuntos numerados dentro do cargo continuam numerados", () => {
    expect(topicsOf("Cargo 05: Analista Legislativo - Programação PL.AL.092")[0]).toMatch(/^Hardware e Software/);
  });
});

describe("peso e nº de questões da tabela de provas", () => {
  const syllabus = `ANEXO II – CONTEÚDO PROGRAMÁTICO
LÍNGUA PORTUGUESA: 1 Compreensão e interpretação de textos. 2 Ortografia oficial. 3 Emprego do sinal indicativo de crase.
NOÇÕES DE INFORMÁTICA: 1 Sistema operacional Windows. 2 Planilhas eletrônicas. 3 Segurança da informação.
DIREITO CONSTITUCIONAL: 1 Princípios fundamentais. 2 Direitos e garantias fundamentais. 3 Organização do Estado.
`;
  const weights = (table: string) =>
    Object.fromEntries(fillWeights(parseHeuristic([table, syllabus]), table + "\n" + syllabus).subjects.map((s) => [s.title, [s.questionCount, s.weight, s.flags.includes("no_weight")]]));

  it("uma linha por disciplina: questões, peso e total", () => {
    const w = weights(`8.1 A prova objetiva terá a seguinte composição:
Disciplina Nº de questões Peso Total de pontos
Língua Portuguesa 15 1,0 15,00
Noções de Informática 10 1 10
Direito Constitucional 25 2,00 50,00
`);
    expect(w["Língua Portuguesa"]).toEqual([15, 1, false]);
    expect(w["Noções de Informática"]).toEqual([10, 1, false]);
    expect(w["Direito Constitucional"]).toEqual([25, 2, false]);
  });

  it("célula quebrada pelo PDF e coluna de peso antes das questões", () => {
    const w = weights(`QUADRO DE PROVAS
DISCIPLINA PESO QUANTIDADE DE QUESTÕES
LÍNGUA PORTUGUESA
2
20
DIREITO CONSTITUCIONAL 3 30
`);
    expect(w["Língua Portuguesa"]).toEqual([20, 2, false]);
    expect(w["Direito Constitucional"]).toEqual([30, 3, false]);
    expect(w["Noções de Informática"]).toEqual([null, null, true]); // fora da tabela: não inventa
  });

  it("texto corrido com 'questões' e 'peso'", () => {
    expect(weights(`Língua Portuguesa – 10 questões – peso 2\n`)["Língua Portuguesa"]).toEqual([10, 2, false]);
  });

  it("frase com 'peso' e 'questão' acima da tabela não inverte as colunas", () => {
    const w = weights(`8.2 O peso de cada questão está no quadro abaixo.
Disciplina Nº de questões Peso
Língua Portuguesa 15 2
`);
    expect(w["Língua Portuguesa"]).toEqual([15, 2, false]);
  });

  it("o próprio conteúdo programático não vira peso", () => {
    const w = weights("");
    expect(Object.values(w).every((x) => x[0] == null && x[2])).toBe(true);
  });
});

describe("data da prova", () => {
  it("aceita dd/mm/aaaa e ISO, recusa data inexistente e outros formatos", () => {
    expect(isoDate("14/06/2026")).toBe("2026-06-14");
    expect(isoDate("2026-06-14")).toBe("2026-06-14");
    expect(isoDate("29/02/2028")).toBe("2028-02-29");
    expect(isoDate("31/02/2026")).toBeNull();
    expect(isoDate("junho de 2026")).toBeNull();
    expect(isoDate(null)).toBeNull();
  });
});

describe("edital real com anexo em número arábico (Marituba/PA, Anexo 01)", () => {
  const pages = fs.readFileSync("tests/fixtures/edital-marituba-anexo1.txt", "utf8").split("\f");
  const d = parseHeuristic(pages);
  const titles = d.subjects.map((s) => s.title);
  const topicsOf = (t: string) => d.subjects.find((s) => s.title === t)?.children.map((c) => c.title) ?? [];

  it("acha a seção 'ANEXO 01 – CONTEÚDO PROGRAMÁTICO'", () => {
    expect(d.warnings.join(" ")).not.toMatch(/não tem a seção/);
  });

  it("reconhece disciplinas numeradas, com ':' ou com '.'", () => {
    expect(titles).toEqual([
      "Língua Portuguesa",
      "Matemática e Raciocínio Lógico",
      "Informática",
      "Legislação",
      "Conhecimentos Específicos",
      "Noções de Direito Constitucional",
      "Noções de Direito Administrativo",
      "Noções de Direito Penal",
      "Noções de Direito Processual Penal",
      "Conhecimentos Específicos",
    ]);
  });

  it("o título do anexo repetido no topo da página não corta a disciplina nem entra nos assuntos", () => {
    const adm = topicsOf("Noções de Direito Administrativo");
    expect(adm).toContain("Fatos e atos administrativos: tipos de atos, ato nulo e anulável, vícios");
    expect(adm).toContain("Processo administrativo (Lei nº 9.784/1999)");
    for (const s of d.subjects) for (const c of s.children) expect(c.title).not.toMatch(/ANEXO|GUARDA CIVIL/);
  });

  it("separa assuntos sem numeração e tira o travessão da lista", () => {
    expect(topicsOf("Língua Portuguesa")).toContain("Compreensão e Interpretação de Textos");
    expect(topicsOf("Legislação")[0]).toMatch(/^Lei n° 036, de 06 de abril de 1998/);
    expect(topicsOf("Conhecimentos Específicos").at(-1)).toMatch(/Estatuto da Pessoa com Deficiência .*alterações$/);
  });

  it("para no anexo seguinte (cronograma)", () => {
    for (const t of titles) expect(t).not.toMatch(/cronograma|afixa/i);
  });
});

describe("resposta da IA com assuntos faltando (modelo menor)", () => {
  const pages = fs.readFileSync("tests/fixtures/edital-marituba-anexo1.txt", "utf8").split("\f");
  const leaf = (title: string) => ({ title, page: 1, excerpt: title });
  const subject = (title: string, topics: string[]) => ({ ...leaf(title), weight: null, questionCount: null, topics: topics.map((t) => ({ ...leaf(t), subtopics: [] })) });
  const ai = analysisToDraft({
    exam: { name: null, organizer: null, institution: null, role: null, examDate: null },
    subjects: [subject("1. LÍNGUA PORTUGUESA:", []), subject("3. INFORMÁTICA:", ["Sistema operacional e ambiente Windows 7. Edição de textos"]), subject("Noções de Direito Penal", ["a", "b"])],
    criteria: [],
    stages: [],
    references: [],
    legislation: [],
    warnings: [],
  });

  it("tira a numeração e os dois-pontos do nome", () => {
    expect(ai.subjects.map((s) => s.title)).toEqual(["LÍNGUA PORTUGUESA", "INFORMÁTICA", "Noções de Direito Penal"]);
  });

  it("completa com os assuntos literais do leitor por regras só onde a IA trouxe 0 ou 1", () => {
    const d = fillMissingTopics(ai, parseHeuristic(pages));
    expect(d.subjects[0].children.map((c) => c.title)).toContain("Ortografia");
    expect(d.subjects[1].children.length).toBeGreaterThan(1);
    expect(d.subjects[2].children.map((c) => c.title)).toEqual(["a", "b"]);
  });

  it("não copia quando a disciplina aparece em mais de um cargo (não dá para saber qual é a do cargo escolhido)", () => {
    const node = (title: string, children: string[]): (typeof ai.subjects)[number] => ({ title, page: 1, excerpt: null, flags: [], weight: null, questionCount: null, children: children.map((c) => node(c, [])) });
    const rules = { ...ai, subjects: [node("LÍNGUA PORTUGUESA", ["Crase", "Regência"]), node("Língua Portuguesa", ["Semântica", "Estilística"])] };
    expect(fillMissingTopics(ai, rules).subjects[0].children).toEqual([]);
  });
});

describe("DraftNodeSchema", () => {
  const node = (title: string, excerpt: string | null = null) => ({ title, page: 3, excerpt, flags: [], children: [] });
  it("aceita assunto longo de edital real (acima dos 400 caracteres antigos)", () => {
    const longo = "Lei nº 8.112/1990: provimento, vacância, remoção, redistribuição e substituição; ".repeat(8);
    expect(longo.length).toBeGreaterThan(400);
    expect(DraftNodeSchema.safeParse(node(longo)).success).toBe(true);
  });
  it("corta o trecho de referência em vez de impedir a confirmação", () => {
    const r = DraftNodeSchema.safeParse(node("Crase", "x".repeat(5000)));
    expect(r.success && r.data.excerpt?.length).toBe(2000);
  });
  it("recusa bloco de texto acima do limite", () => {
    expect(DraftNodeSchema.safeParse(node("a".repeat(TITLE_MAX + 1))).success).toBe(false);
  });
});
