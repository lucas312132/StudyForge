import { coverage, normalize } from "../text";

/**
 * Importação de provas anteriores enviadas pelo próprio aluno (PDF/TXT da prova + gabarito oficial).
 * Nada é buscado na internet nem inventado: enunciado, alternativas e gabarito vêm só dos arquivos enviados,
 * que são tratados como dados (nunca como instruções). O aluno revisa tudo antes de salvar.
 */
export type Answer = "A" | "B" | "C" | "D" | "E" | "CERTO" | "ERRADO" | "ANULADA";
export type ParsedItem = { number: number; kind: "mcq" | "tf"; stem: string; options: string[]; context: string | null };
export type ImportItem = ParsedItem & { answer: string | null; problem: string | null; nodeId: string | null };

const clean = (s: string) => s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Gabarito: aceita pares "1 C", "01-A", "12. E", "3 X/anulada" e o formato em tabela do Cebraspe
 * (uma linha de números seguida de uma linha de respostas).
 */
export function parseGabarito(text: string, cebraspe: boolean): Map<number, Answer> {
  const out = new Map<number, Answer>();
  const map = (raw: string): Answer | null => {
    const v = normalize(raw).toUpperCase();
    if (/^(X|\*|ANULAD[AO]|NULA)$/.test(v)) return "ANULADA";
    if (cebraspe && v === "C") return "CERTO";
    if (cebraspe && v === "E") return "ERRADO";
    if (v === "CERTO" || v === "ERRADO") return v;
    return /^[A-E]$/.test(v) ? (v as Answer) : null;
  };
  // Tabela: linha só de números + linha só de respostas, com a mesma quantidade.
  // Rótulo no começo da linha ("Item", "Gabarito", "Questão") é ignorado.
  const label = (t: string, k: number) => k === 0 && /^\p{L}{3,}:?$/u.test(t) && !map(t);
  const lines = text.split(/\r?\n/).map((l) => l.trim().split(/\s+/).filter((t, k) => t && !label(t, k)));
  for (let i = 0; i + 1 < lines.length; i++) {
    const nums = lines[i].filter((t) => /^\d{1,3}$/.test(t));
    const ans = lines[i + 1].map(map);
    if (nums.length >= 3 && nums.length === lines[i].length && ans.length === nums.length && ans.every(Boolean))
      nums.forEach((n, k) => out.set(Number(n), ans[k]!));
  }
  if (out.size) return out;
  for (const m of text.matchAll(/(?:^|[\s|;,])(\d{1,3})\s*[-–.:)=]?\s*(certo|errado|anulad[ao]|[A-EX*])(?=[\s|;,.]|$)/gim)) {
    const a = map(m[2]);
    if (a) out.set(Number(m[1]), a);
  }
  return out;
}

// Início de um bloco de texto-base/comando: linha que começa com maiúscula e uma destas palavras,
// logo após uma frase terminada (evita cortar linhas quebradas no meio da frase pelo PDF).
const HEADER = /^(Texto|Leia|Considere|Considerando|Com base|Com rela[çc][ãa]o|A respeito|Acerca|No que se refere|Tendo como|Julgue|Figura|Quadro|Tabela)\b/;

function groupHeader(block: string) {
  const lines = block.split("\n");
  let at = lines[0].length + 1;
  for (let k = 1; k < lines.length; k++) {
    const prev = lines[k - 1].trim();
    if (HEADER.test(lines[k].trim()) && /[.?!:)]$/.test(prev)) return at;
    at += lines[k].length + 1;
  }
  return -1;
}

/** Contexto antes do item 1: do último título "Texto …" em diante, ou a última linha se for um comando ("julgue…"). */
function trailingContext(prefix: string) {
  const lines = prefix.trim().split("\n").filter((l) => l.trim());
  const k = lines.findLastIndex((l) => /^\s*(Texto|Leia|Considere)\b/.test(l));
  if (k >= 0) return clean(lines.slice(k).join("\n")).slice(0, 6000);
  const last = lines.at(-1) ?? "";
  return /julgue|com base|considerando|acerca|a respeito/i.test(last) ? clean(last) : null;
}

/** Enunciado completo para salvar/exibir: texto-base (quando há) + item. */
export const fullStem = (it: { stem: string; context: string | null }) => (it.context ? `${it.context}\n\n${it.stem}` : it.stem);

/**
 * Prova: itens numerados em sequência (1, 2, 3…). Exigir a sequência evita confundir com números
 * dentro do texto ("art. 5", "Lei 8.112"). Itens com alternativas (A)…(E) viram múltipla escolha.
 */
export function parseProva(text: string): ParsedItem[] {
  const t = text.replace(/\r/g, "");
  // "QUESTÃO 1" pode ter o enunciado na linha seguinte; "1 …" precisa do texto na mesma linha.
  const marker = (n: number) =>
    new RegExp(`(?:^|\\n)[ \\t]*(?:quest[ãa]o[ \\t]*0?${n}[ \\t]*[.)\\-–:]?\\s+|0?${n}[ \\t]*[.)\\-–:]?[ \\t]+)(?=\\S)`, "giu");
  const starts: { n: number; at: number; body: number }[] = [];
  let from = 0;
  for (let n = 1; n <= 300; n++) {
    const re = marker(n);
    re.lastIndex = from;
    const m = re.exec(t);
    if (!m) break;
    starts.push({ n, at: m.index, body: m.index + m[0].length });
    from = m.index + m[0].length;
  }
  let context = trailingContext(t.slice(0, starts[0]?.at ?? 0));
  return starts.map((s, i) => {
    const raw = t.slice(s.body, starts[i + 1]?.at ?? t.length);
    // O texto-base do próximo grupo ("Texto 1A1-II … julgue os itens") vem colado ao fim deste item: separa.
    const cut = groupHeader(raw);
    const block = cut === -1 ? raw : raw.slice(0, cut);
    const ctx = context;
    if (cut !== -1) context = clean(raw.slice(cut)).slice(0, 6000);
    // Alternativas em ordem A, B, C…, no começo de linha ou após espaço: "(A) …", "A) …", "a. …".
    const opts: { at: number; len: number }[] = [];
    let cursor = 0;
    for (const L of "ABCDE") {
      const re = new RegExp(`(?:^|\\n|\\s)\\(?${L}\\)[ \\t]*|(?:^|\\n)[ \\t]*${L}[.)\\-–][ \\t]+`, "g");
      re.lastIndex = cursor;
      const m = re.exec(block);
      if (!m) break;
      opts.push({ at: m.index, len: m[0].length });
      cursor = m.index + m[0].length;
    }
    if (opts.length >= 4) {
      const options = opts.map((o, k) => clean(block.slice(o.at + o.len, opts[k + 1]?.at ?? block.length)));
      return { number: s.n, kind: "mcq" as const, stem: clean(block.slice(0, opts[0].at)), options, context: ctx };
    }
    return { number: s.n, kind: "tf" as const, stem: clean(block), options: [], context: ctx };
  });
}

/** Sugere o assunto do edital pelo vocabulário em comum (o aluno confirma na revisão). */
export function suggestNode(text: string, nodes: { id: string; title: string; subject: string }[]) {
  let best: { id: string; score: number } | null = null;
  for (const n of nodes) {
    const score = coverage(n.title, text);
    if (score > (best?.score ?? 0)) best = { id: n.id, score };
  }
  return best && best.score >= 0.5 ? best.id : null;
}

/** Junta prova + gabarito e aponta problemas para revisão (sem gabarito, anulada, formato diferente). */
export function combine(items: ParsedItem[], gab: Map<number, Answer>, nodes: { id: string; title: string; subject: string }[]): ImportItem[] {
  return items.map((it) => {
    const g = gab.get(it.number) ?? null;
    let answer: string | null = null;
    let problem: string | null = null;
    if (!g) problem = "Sem gabarito para este número";
    else if (g === "ANULADA") problem = "Anulada no gabarito oficial";
    else if (it.kind === "tf") {
      if (g === "CERTO" || g === "C") answer = "C";
      else if (g === "ERRADO" || g === "E") answer = "E";
      else problem = `Gabarito "${g}" é de múltipla escolha, mas o item não tem alternativas`;
    } else {
      const idx = "ABCDE".indexOf(g);
      if (idx >= 0 && idx < it.options.length) answer = String(idx);
      else problem = `Gabarito "${g}" não corresponde às alternativas encontradas`;
    }
    if (!problem && !it.context && it.stem.length < 15) problem = "Enunciado curto demais: confira se depende de texto anterior";
    return { ...it, answer, problem, nodeId: suggestNode(`${it.stem} ${it.options.join(" ")}`, nodes) };
  });
}
