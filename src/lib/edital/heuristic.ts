import type { Draft, DraftNode } from "./types";

/**
 * Parser por regras para o "modo sem IA". Reconhece o padrão mais comum de editais brasileiros:
 * cabeçalhos de disciplina em CAIXA ALTA seguidos de itens numerados (1, 2, 2.1 …).
 * Não inventa nada: todo item é um trecho literal do documento.
 */
const UP = "A-ZÁÉÍÓÚÂÊÔÃÕÇÀÜ";
// Só um TÍTULO abre a seção (linha própria, opcionalmente "ANEXO II – …"). Menção no meio de uma frase
// ("o CONTEÚDO PROGRAMÁTICO está no Anexo II") não conta: senão o resto do edital vira "disciplina".
const SECTION_START = new RegExp(
  `(?:^|\\n)[ \\t]*(?:ANEXO\\s+(?:[IVXL]+|\\d{1,2})\\s*[–—-]?\\s*)?(?:CONTE[ÚU]DOS? PROGRAM[ÁA]TICOS?|OBJETOS? DE AVALIA[ÇC][ÃA]O|CONHECIMENTOS (?:B[ÁA]SICOS|GERAIS|ESPEC[ÍI]FICOS))[^\\n]{0,80}(?=\\n|$)`,
);
const NO_SECTION =
  "Este documento não tem a seção de conteúdo programático (parece ser uma retificação, aviso ou cronograma). Envie o edital de abertura ou o anexo com o conteúdo programático.";
const SUBJECT_HEADER = new RegExp(`(?:^|\\n|[.;]\\s)\\s*([${UP}][${UP}0-9 ,()/–-]{3,90}?)\\s*:`, "g");
// Disciplina em caixa alta sozinha na linha ("LÍNGUA PORTUGUESA", "CONHECIMENTOS ESPECÍFICOS COMUNS AOS CARGOS 01 E 02.").
const UPPER_LINE = new RegExp(`(?:^|\\n)[ \\t]*([${UP}][${UP}0-9 ,()/–-]{3,140}\\.?)[ \\t]*(?=\\n)`, "g");
// Disciplina numerada em caixa alta no início da linha: "1. LÍNGUA PORTUGUESA:" ou "5. NOÇÕES DE DIREITO PENAL. 1. …".
const NUM_UPPER = new RegExp(`(?:^|\\n)[ \\t]*\\d{1,2}[.)]\\s+([${UP}][${UP} ,()/–-]{3,90}?)[.:](?=\\s)`, "g");
// Bloco de um cargo: "Cargo 04: Analista Legislativo - Auditoria".
const CARGO_LINE = /(?:^|\n)[ \t]*(Cargo\s+\d{1,3}\s*[:–-][^\n]{3,140}?)[ \t]*(?=\n)/g;
// "Direito Civil: 1 …" no início da linha, logo após uma frase terminada em ponto.
// Pode haver linhas em branco no meio (cabeçalho de página apagado entre a frase e a disciplina).
const MIXED_HEADER = new RegExp(`\\.\\s*\\n[ \\t]*([${UP}][^\\n:.;\\d]{2,70}?):`, "g");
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

export function parseHeuristic(rawPages: string[]): Draft {
  const pages = rawPages.map((p) => p.replace(/\r\n?/g, "\n")); // .txt salvo no Windows vem com CRLF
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
  const base = section >= 0 ? section : full.length;
  // Cabeçalho/rodapé repetido em toda página vira espaço (mesmo tamanho: as posições e páginas continuam certas).
  const blanked = blankPageHeaders(full, starts);
  let body = (section >= 0 ? blankSectionHeaders(full, blanked, starts, section) : blanked).slice(base);
  // O conteúdo acaba no próximo anexo que não é de conteúdo (cronograma, modelo de requerimento…).
  // ("ANEXO II" pode estar sozinho na linha, com "CONTEÚDO PROGRAMÁTICO" na de baixo.)
  const isContent = new RegExp(`^${SECTION_START.source}`);
  const after = [...body.matchAll(/\n[ \t]*ANEXO\s+(?:[IVXL]+|\d{1,2})\b/g)].find((m) => !isContent.test(body.slice(m.index)));
  if (after) body = body.slice(0, after.index);

  // Disciplinas, nos formatos que os editais usam:
  // "LÍNGUA PORTUGUESA: 1 …" · "LÍNGUA PORTUGUESA" sozinha na linha · "Cargo 04: Analista …" · "Direito Civil: 1 …" no início da linha.
  // `from`: onde o texto da disciplina anterior termina (antes do "5." de uma disciplina numerada).
  type Header = { title: string; start: number; end: number; kind: "upper" | "cargo" | "mixed"; from?: number };
  const headers: Header[] = [];
  const add = (m: RegExpMatchArray, kind: Header["kind"], from?: number) => {
    const title = m[1].trim().replace(/\.$/, "");
    if (title.split(/\s+/).length > 16 || /^(ANEXO|EDITAL|CAP[ÍI]TULO|T[ÍI]TULO|SE[ÇC][ÃA]O|ITEM|CONCURSO)\b/.test(title)) return;
    const start = m.index! + m[0].indexOf(m[1]);
    if (headers.some((h) => start < h.end && h.start < start + m[1].length)) return;
    headers.push({ title, start, end: m.index! + m[0].length, kind, from });
  };
  for (const m of body.matchAll(NUM_UPPER)) add(m, "upper", m.index! + m[0].search(/\d/));
  for (const m of body.matchAll(SUBJECT_HEADER)) add(m, "upper");
  for (const m of body.matchAll(UPPER_LINE)) add(m, "upper");
  for (const m of body.matchAll(CARGO_LINE)) add(m, "cargo");
  headers.sort((a, b) => a.start - b.start);
  // "Disciplina: …" em minúsculas só conta num bloco que é lista de disciplinas: logo após um título de grupo
  // sem conteúdo próprio ("CONHECIMENTOS ESPECÍFICOS COMUNS…") ou após outra disciplina desse formato.
  // Dentro de uma disciplina com conteúdo ou de um cargo, "Comunicação assertiva: …" é assunto.
  for (const m of body.matchAll(MIXED_HEADER)) {
    const start = m.index! + m[0].indexOf(m[1]);
    const prev = headers.filter((h) => h.start < start).at(-1);
    if (prev?.kind === "cargo") continue;
    if (prev?.kind === "upper" && /[a-zà-ü]/.test(body.slice(prev.end, start))) continue;
    add(m, "mixed");
    headers.sort((a, b) => a.start - b.start);
  }
  headers.sort((a, b) => a.start - b.start);

  const subjects: DraftNode[] = [];
  headers.forEach((h, i) => {
    let text = body.slice(h.end, headers[i + 1]?.from ?? headers[i + 1]?.start ?? body.length);
    const anexo = text.search(/\n\s*ANEXO\s+(?:[IVXL]+|\d{1,2})\b/);
    if (anexo >= 0) text = text.slice(0, anexo);
    // Remove cabeçalhos de grupo em caixa alta que precedem a próxima disciplina (ex.: "CONHECIMENTOS ESPECÍFICOS").
    // Linha a linha (um regex com repetição aninhada travava em linhas longas de espaços).
    const lines = text.split("\n");
    while (lines.length > 1 && !/[a-zà-ü0-9]/.test(lines.at(-1)!)) lines.pop();
    text = lines.join("\n");
    if (!/[a-zà-ü]/.test(text)) return; // sem conteúdo de verdade (título de grupo, nome da instituição…)
    const offset = base + h.end;
    const topics = parseItems(text, { offset }, pageOf);
    if (!topics.length) return; // cabeçalho de grupo (ex.: "CONHECIMENTOS BÁSICOS") sem itens
    subjects.push({
      title: h.kind === "upper" ? titleCase(h.title) : h.title,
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
      examDate: examDate(full),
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
      ...(section < 0 ? [NO_SECTION] : subjects.length ? [] : ["Nenhuma disciplina foi reconhecida automaticamente. Adicione-as manualmente ou configure a IA."]),
    ],
  };
}

/** Linhas repetidas no topo da maioria das páginas (cabeçalho do PDF) viram espaços do mesmo tamanho. */
function blankPageHeaders(full: string, starts: number[]) {
  if (starts.length < 3) return full;
  const key = (l: string) => l.trim().replace(/\s+\d+\s*\/\s*\d+$/, "");
  const seen = new Map<string, number>();
  for (const [i, s] of starts.entries()) {
    const lines = full.slice(s, starts[i + 1] ?? full.length).split("\n").filter((l) => l.trim());
    const edges = [...lines.slice(0, 6), ...lines.slice(-3)]; // topo (cabeçalho) e fim (rodapé) da página
    for (const k of new Set(edges.map(key))) if (k.length > 8) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const header = new Set([...seen].filter(([, n]) => n >= Math.ceil(starts.length / 2)).map(([k]) => k));
  if (!header.size) return full;
  return full
    .split("\n")
    .map((l) => (header.has(key(l)) ? " ".repeat(l.length) : l))
    .join("\n");
}

/**
 * O anexo repete no topo de cada página dele o que vem antes do próprio título ("ANEXO 01 – CONTEÚDO PROGRAMÁTICO",
 * nome do concurso…). Nas páginas seguintes essas linhas viram espaço, senão cortam ou sujam a disciplina.
 */
function blankSectionHeaders(full: string, text: string, starts: number[], section: number) {
  let p = 0;
  while (p + 1 < starts.length && starts[p + 1] <= section + 1) p++;
  const titleEnd = full.indexOf("\n", section + 1);
  const head = new Set(
    full
      .slice(starts[p], titleEnd < 0 ? full.length : titleEnd)
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 8),
  );
  let out = text;
  for (const s of starts.slice(p + 1)) {
    let at = s;
    for (let i = 0; i < 6; i++) {
      const end = out.indexOf("\n", at);
      if (end < 0) break;
      if (head.has(out.slice(at, end).trim())) out = out.slice(0, at) + " ".repeat(end - at) + out.slice(end);
      at = end + 1;
    }
  }
  return out;
}

/**
 * Assuntos sem numeração: corta em ";" e em "." seguido de maiúscula/número, fora de parênteses
 * e sem cortar abreviações ("arts. 11", "nº. 5"). Guarda a posição de cada pedaço para achar a página.
 */
function splitTopics(text: string) {
  const out: { s: string; at: number }[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (c === ";" || c === ".") && /\s/.test(text[i + 1] ?? " ")) {
      if (c === "." && /\b(?:arts?|incs?|n[ºo°]?|p|ex|al)$/i.test(text.slice(Math.max(0, i - 5), i))) continue;
      if (c === "." && !/^\s+[A-ZÀ-Ú0-9"“(\-–•]/.test(text.slice(i + 1, i + 6)) && text.slice(i + 1).trim()) continue;
      out.push({ s: text.slice(from, i), at: from + (text.slice(from, i).length - text.slice(from, i).trimStart().length) });
      from = i + 1;
    }
  }
  out.push({ s: text.slice(from), at: from });
  return out;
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

  const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[\s.;,]+$/, "").trim().replace(/^[-–•]\s*/, "");

  // Lista numerada só se a disciplina começa no item 1 (aceita um rótulo curto antes, "Contabilidade Pública: 1 …");
  // um "01 e 02/2025" no meio do texto não é numeração.
  const pre = marks.length ? text.slice(0, marks[0].at).trim() : "";
  if (pre && !/^[^.;\n]{1,80}:$/.test(pre)) marks.length = 0;

  if (!marks.length) {
    return splitTopics(text)
      .map((p) => ({ ...p, s: clean(p.s) }))
      .filter((p) => p.s.length > 3)
      .slice(0, 200)
      .map((p) => ({ title: p.s.slice(0, 300), page: pageOf(pos.offset + p.at), excerpt: p.s.slice(0, 200), flags: ["heuristic"], children: [] }));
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

/** Data da prova: "provas objetivas serão aplicadas em 14/06/2026" ou linha do cronograma "Aplicação das provas … 14/06/2026". */
export function examDate(s: string) {
  const m =
    s.match(/provas?(?: objetivas?)?[^\n.;]{0,60}?\bser[ãa]o? aplicadas?[^\n.;]{0,40}?(\d{2})\/(\d{2})\/(\d{4})/i) ??
    s.match(/aplica[çc][ãa]o d[aeo]s? provas?[^\n]{0,80}?(\d{2})\/(\d{2})\/(\d{4})/i);
  return m ? isoDate(`${m[1]}/${m[2]}/${m[3]}`) : null;
}

/** "14/06/2026" ou "2026-06-14" → "2026-06-14"; data inexistente (31/02) ou outro formato → null. */
export function isoDate(s: string | null | undefined) {
  const t = s?.trim() ?? "";
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [y, mo, d] = (m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]]).map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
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

const SMALL = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o", "os", "as", "para", "no", "na", "nos", "nas", "ao", "aos", "à", "às", "ou", "com", "por"]);
function titleCase(s: string) {
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const NUM = String.raw`\d{1,3}(?:[,.]\d{1,2})?`;
// Depois do nome da disciplina, a linha da tabela de provas só tem números (e talvez "questões", "peso", "pontos").
const ROW = new RegExp(String.raw`^[\s|:–—-]*(${NUM})\s*(?:quest(?:oes|ao)|itens)?[\s|–—-]*(?:peso\s*)?(${NUM})?(?:[\s|–—-]+(?:pontos?\s*)?${NUM})*\s*(?:pontos?)?\s*$`);

/**
 * Lê a tabela de provas do edital ("Língua Portuguesa | 10 | 1,0 | 10,00") e preenche nº de questões e peso
 * das disciplinas que ainda não têm. Só aceita linha que começa com o nome da disciplina e segue só com números,
 * então "Língua Portuguesa: 1 Compreensão…" (conteúdo programático) não é confundido com a tabela.
 * shortcut: em edital com vários cargos e tabelas diferentes, vale a primeira linha encontrada; a revisão mostra para conferir.
 */
export function fillWeights(draft: Draft, fullText: string): Draft {
  const lines = fullText.replace(/\r\n?/g, "\n").split("\n").map(fold);
  // Ordem das colunas vem do cabeçalho mais próximo: "Peso | Nº de questões" inverte a leitura.
  const weightFirst = (i: number) => {
    for (let j = i - 1; j >= Math.max(0, i - 40); j--) {
      if (lines[j].length > 90 || /[.;]$/.test(lines[j])) continue; // frase ("o peso de cada questão…"), não cabeçalho
      const q = lines[j].search(/quest|itens/), p = lines[j].indexOf("peso");
      if (q >= 0 && p >= 0) return p < q;
    }
    return false;
  };
  const num = (s: string | undefined) => (s == null ? null : Number(s.replace(",", ".")));
  for (const s of draft.subjects) {
    if (s.weight != null || s.questionCount != null) continue;
    const name = fold(s.title);
    if (name.length < 4) continue;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith(name)) continue;
      let rest = lines[i].slice(name.length);
      if (/^[a-z]/.test(rest)) continue; // "Direito Civil" não casa com "Direito Civilista"
      // Célula quebrada pelo PDF: nome numa linha, números nas seguintes.
      if (!rest.trim()) rest = lines.slice(i + 1, i + 4).filter((l) => /^[\d,.\s]+$/.test(l) && l.trim()).join(" ");
      const m = rest.match(ROW);
      if (!m) continue;
      let [a, b] = [num(m[1]), num(m[2])];
      if (weightFirst(i) && b != null) [a, b] = [b, a];
      if (a == null || !Number.isInteger(a) || a < 1 || a > 200) continue;
      s.questionCount = a;
      s.weight = b != null && b > 0 && b <= 10 ? b : null;
      s.flags = s.flags.filter((f) => f !== "no_weight");
      break;
    }
  }
  return draft;
}
