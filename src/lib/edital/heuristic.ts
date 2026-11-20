import type { Draft, DraftNode } from "./types";

/**
 * Parser por regras para o "modo sem IA". Reconhece o padrão mais comum de editais brasileiros:
 * cabeçalhos de disciplina em CAIXA ALTA seguidos de itens numerados (1, 2, 2.1 …).
 * Não inventa nada: todo item é um trecho literal do documento.
 */
const UP = "A-ZÁÉÍÓÚÂÊÔÃÕÇÀÜ";
const SECTION_START = new RegExp(
  `(CONTE[ÚU]DOS? PROGRAM[ÁA]TICOS?|OBJETOS? DE AVALIA[ÇC][ÃA]O|CONHECIMENTOS (?:B[ÁA]SICOS|GERAIS|ESPEC[ÍI]FICOS))`,
);
const SUBJECT_HEADER = new RegExp(`(?:^|\\n|[.;]\\s)\\s*([${UP}][${UP}0-9 ,()/–-]{3,90}?)\\s*:`, "g");
const ITEM = new RegExp(`(?:^|[\\s.;:])(\\d{1,2}(?:\\.\\d{1,2}){0,2})[.)]?\\s+(?=[${UP}a-zà-ü])`, "g");
const BANCAS = [
  "Cebraspe",
  "CESPE",
  "Fundação Getulio Vargas",
  "FGV",
  "Fundação Carlos Chagas",
  "FCC",
  "VUNESP",
  "CESGRANRIO",
  "IBFC",
  "IDECAN",
  "Instituto AOCP",
  "Quadrix",
  "CETAP",
  "FUNDATEC",
  "Consulplan",
  "IADES",
  "FEPESE",
  "INEP",
  "Instituto Consulplan",
];

type Pos = { offset: number };

export function parseHeuristic(pages: string[]): Draft {
  const starts: number[] = [];
  let full = "";
  for (const p of pages) {
    starts.push(full.length);
    full += p + "\n";
  }
  const pageOf = (off: number) => {
    let i = 0;
    while (i + 1 < starts.length && starts[i + 1] <= off) i++;
    return pages.length > 1 ? i + 1 : null;
  };

  const section = full.search(SECTION_START);
  const base = section >= 0 ? section : 0;
  const body = full.slice(base);

  // Disciplinas
  const headers: { title: string; start: number; end: number }[] = [];
  for (const m of body.matchAll(SUBJECT_HEADER)) {
    const title = m[1].trim();
    if (title.split(/\s+/).length > 12 || /^(ANEXO|EDITAL|CAP[ÍI]TULO|ITEM)\b/.test(title)) continue;
    const at = m.index! + m[0].indexOf(m[1]);
    headers.push({ title, start: at, end: m.index! + m[0].length });
  }

  const subjects: DraftNode[] = [];
  headers.forEach((h, i) => {
    let text = body.slice(h.end, headers[i + 1]?.start ?? body.length);
    const anexo = text.search(/\n\s*ANEXO\s+[IVX]+/);
    if (anexo >= 0) text = text.slice(0, anexo);
    // Remove cabeçalhos de grupo em caixa alta que precedem a próxima disciplina (ex.: "CONHECIMENTOS ESPECÍFICOS").
    text = text.replace(new RegExp(`(\\n\\s*[${UP} ]{4,}\\s*)+$`), "");
    const offset = base + h.end;
    const topics = parseItems(text, { offset }, pageOf);
    if (!topics.length) return; // cabeçalho de grupo (ex.: "CONHECIMENTOS BÁSICOS") sem itens
    subjects.push({
      title: titleCase(h.title),
      page: pageOf(base + h.start),
      excerpt: h.title,
      flags: ["heuristic", "no_weight"],
      weight: null,
      questionCount: null,
      children: topics,
    });
  });

  return {
    exam: {
      name: firstMatch(full, /(?:^|\n)\s*((?:EDITAL|CONCURSO P[ÚU]BLICO)\b[^\n]{0,140})/),
      organizer: BANCAS.find((b) => new RegExp(`\\b${b}\\b`, "i").test(full)) ?? null,
      institution: firstMatch(full, /\n\s*((?:MINIST[ÉE]RIO|TRIBUNAL|PREFEITURA|SECRETARIA|UNIVERSIDADE|INSTITUTO|POL[ÍI]CIA|BANCO|C[ÂA]MARA|ASSEMBLEIA|DEFENSORIA|MINIST[ÉE]RIO P[ÚU]BLICO)[^\n]{3,100})/i),
      role: firstMatch(full, /\bcargos?\s*(?:de|:)\s*([^\n.;]{3,80})/i),
    },
    subjects,
    criteria: sentences(full, /(eliminad|aprovad|nota m[íi]nima|reprovad|classificad)/i, 8),
    stages: [...full.matchAll(/([^\n.;]{0,80}\bprovas?\b[^\n.;]{0,80}?)(\d{1,2}\/\d{1,2}\/\d{4})/gi)]
      .slice(0, 6)
      .map((m) => ({ name: m[1].trim(), date: m[2] })),
    references: sentences(full, /bibliografia/i, 6),
    legislation: [
      ...new Set(
        [...full.matchAll(/\b(Lei(?: Complementar)?\s+n?[º°.]?\s*[\d.]+\/\d{2,4}|Decreto(?:-Lei)?\s+n?[º°.]?\s*[\d.]+\/\d{2,4}|Constitui[çc][ãa]o Federal(?: de 1988)?)/gi)].map(
          (m) => m[1].replace(/\s+/g, " "),
        ),
      ),
    ].slice(0, 40),
    warnings: [
      "Estrutura extraída automaticamente por regras. Revise disciplinas, assuntos, pesos e quantidade de questões.",
      ...(subjects.length ? [] : ["Nenhuma disciplina foi reconhecida automaticamente. Adicione-as manualmente ou configure a IA."]),
    ],
  };
}

function parseItems(text: string, pos: Pos, pageOf: (o: number) => number | null): DraftNode[] {
  const marks: { num: number[]; at: number; end: number }[] = [];
  let top = 0;
  let sub = 0;
  for (const m of text.matchAll(ITEM)) {
    const num = m[1].split(".").map(Number);
    // Aceita apenas numeração coerente: 1,2,3… e N.1, N.2… do item atual. Evita confundir "Lei 8.112".
    const ok = (num.length === 1 && num[0] === top + 1) || (num.length === 2 && num[0] === top && num[1] === sub + 1) || (num.length === 3 && num[0] === top);
    if (!ok) continue;
    if (num.length === 1) {
      top = num[0];
      sub = 0;
    } else if (num.length === 2) sub = num[1];
    marks.push({ num, at: m.index! + m[0].indexOf(m[1]), end: m.index! + m[0].length });
  }

  const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[\s.;,]+$/, "").trim();

  if (!marks.length) {
    return text
      .split(/[.;]\s+/)
      .map(clean)
      .filter((s) => s.length > 3)
      .slice(0, 60)
      .map((s) => ({ title: s.slice(0, 300), page: pageOf(pos.offset + text.indexOf(s)), excerpt: s.slice(0, 200), flags: ["heuristic"], children: [] }));
  }

  const topics: DraftNode[] = [];
  marks.forEach((mk, i) => {
    const raw = clean(text.slice(mk.end, marks[i + 1]?.at ?? text.length));
    if (!raw) return;
    const node: DraftNode = {
      title: raw.slice(0, 300),
      page: pageOf(pos.offset + mk.at),
      excerpt: `${mk.num.join(".")} ${raw}`.slice(0, 200),
      flags: ["heuristic"],
      children: [],
    };
    if (mk.num.length === 1 || !topics.length) topics.push(node);
    else topics[topics.length - 1].children.push(node); // 3º nível é achatado no subassunto
  });
  return topics;
}

function firstMatch(s: string, re: RegExp) {
  const m = s.match(re);
  return m ? m[1].replace(/\s+/g, " ").trim() : null;
}

function sentences(s: string, re: RegExp, max: number) {
  return [
    ...new Set(
      s
        .replace(/\s+/g, " ")
        .split(/(?<=[.;])\s+/)
        .filter((x) => re.test(x) && x.length < 400),
    ),
  ].slice(0, max);
}

const SMALL = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o", "para"]);
function titleCase(s: string) {
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
