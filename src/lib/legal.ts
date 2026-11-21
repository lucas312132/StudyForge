import { one, q } from "./db";
import { normalize } from "./text";

/**
 * Lei seca: liga itens do edital ao texto oficial ATUALIZADO das normas federais.
 * Fonte: LegIn, da Câmara dos Deputados (robots.txt permite /legislacao/busca e /legin).
 * Textos de leis não têm proteção autoral (Lei 9.610/98, art. 8º, IV).
 * Nenhum link é montado à mão: a URL vem sempre do resultado da busca oficial; se a busca não achar, não há link.
 */

export type Kind = "cf" | "lei" | "leicom" | "declei" | "decreto";
export type Citation = { kind: Kind; number: string; year: string | null; arts: [number, number] | null; how: "cited" | "named" | "theme" };
export type LegalDoc = { key: string; label: string; normaUrl: string; textUrl: string; text: string };

// APIs públicas (Wikimedia em especial) limitam quem não se identifica com um endereço de contato.
export const UA = `StudyForgeAI/0.1 (${process.env.APP_URL || "sem APP_URL configurado"}; plataforma educacional)`;
export const LEGAL_LICENSE = "Domínio público — texto oficial de norma (Lei 9.610/98, art. 8º, IV)";
export const LEGAL_KIND = "Legislação — texto oficial atualizado";

const TIPO: Record<Kind, string> = { cf: "Constituição", lei: "Lei Ordinária", leicom: "Lei Complementar", declei: "Decreto-Lei", decreto: "Decreto" };
const FILE: Record<Kind, string> = { cf: "constituicao", lei: "lei", leicom: "leicomplementar", declei: "decreto-lei", decreto: "decreto" };
const NAME: Record<Kind, string> = { cf: "Constituição Federal", lei: "Lei", leicom: "Lei Complementar", declei: "Decreto-Lei", decreto: "Decreto" };

const fmtNumber = (n: string) => (n.length > 3 ? Number(n).toLocaleString("pt-BR") : n);
export const citationLabel = (c: Pick<Citation, "kind" | "number" | "year">) =>
  c.kind === "cf" ? "Constituição Federal de 1988" : `${NAME[c.kind]} nº ${fmtNumber(c.number)}${c.year ? `/${c.year}` : ""}`;
export const citationKey = (c: Pick<Citation, "kind" | "number" | "year">) => `${c.kind}:${c.number}:${c.year ?? ""}`;
const artsLabel = (a: [number, number] | null) => (!a ? "" : a[0] === a[1] ? ` — art. ${a[0]}` : ` — arts. ${a[0]} a ${a[1]}`);

// ---------- Citações no texto do edital ----------
const NUM = String.raw`(?:n[º°o.]?\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,5})`;
const YEAR = String.raw`(?:\s*\/\s*(\d{4}|\d{2})\b|,?\s+de\s+\d{1,2}[º°o]?\s+de\s+[a-zç]+\s+de\s+(\d{4}))?`;
const PATTERNS: [Kind, RegExp][] = [
  ["leicom", new RegExp(String.raw`\blei\s+complementar\s+(?:federal\s+)?${NUM}${YEAR}`, "giu")],
  ["declei", new RegExp(String.raw`\bdecreto[\s-]lei\s+${NUM}${YEAR}`, "giu")],
  ["decreto", new RegExp(String.raw`\bdecreto\s+(?!lei)(?:federal\s+)?${NUM}${YEAR}`, "giu")],
  ["lei", new RegExp(String.raw`(?<!decreto[\s-])\blei\s+(?!complementar)(?:federal\s+|ordin[áa]ria\s+)?${NUM}${YEAR}`, "giu")],
];
const CF_RE = /\b(constitui[çc][ãa]o\s+(?:federal|da\s+rep[úu]blica)|CF\s*\/\s*(?:19)?88|CRFB)/giu;
const ARTS_RE = /\barts?\.?\s*(\d{1,3})[º°o]?(?:\s*(?:a|ao|até|-|–)\s*(\d{1,3})[º°o]?)?/i;

const year4 = (y: string | undefined) => (!y ? null : y.length === 4 ? y : Number(y) > 30 ? `19${y}` : `20${y}`);

function artsNear(text: string, start: number, end: number): [number, number] | null {
  const after = text.slice(end, end + 80).split(/[;]|\blei\b|\bdecreto\b|\bconstitui/i)[0];
  const before = text.slice(Math.max(0, start - 50), start).split(/;\s*/).at(-1) ?? "";
  const m = after.match(ARTS_RE) ?? before.match(ARTS_RE);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return a <= b ? [a, b] : null;
}

/** Normas citadas expressamente (ex.: "Lei nº 8.112/1990", "arts. 37 a 41 da Constituição Federal"). */
export function parseCitations(text: string): Citation[] {
  const out: Citation[] = [];
  for (const [kind, re] of PATTERNS)
    for (const m of text.matchAll(re)) {
      const number = m[1].replace(/\./g, "");
      out.push({ kind, number, year: year4(m[2] ?? m[3]), arts: artsNear(text, m.index!, m.index! + m[0].length), how: "cited" });
    }
  for (const m of text.matchAll(CF_RE)) out.push({ kind: "cf", number: "1988", year: "1988", arts: artsNear(text, m.index!, m.index! + m[0].length), how: "cited" });
  return dedupe(out);
}

// Códigos e leis conhecidos pelo nome (tema). "named": o nome da norma aparece; "theme": o assunto é regulado por ela.
const BY_NAME: [RegExp, Omit<Citation, "arts" | "how">, Citation["how"]][] = [
  [/codigo de processo penal/, { kind: "declei", number: "3689", year: "1941" }, "named"],
  [/codigo penal(?! militar)/, { kind: "declei", number: "2848", year: "1940" }, "named"],
  [/codigo de processo civil/, { kind: "lei", number: "13105", year: "2015" }, "named"],
  [/codigo civil/, { kind: "lei", number: "10406", year: "2002" }, "named"],
  [/codigo tributario nacional|\bctn\b/, { kind: "lei", number: "5172", year: "1966" }, "named"],
  [/codigo de defesa do consumidor|\bcdc\b/, { kind: "lei", number: "8078", year: "1990" }, "named"],
  [/estatuto da crianca e do adolescente|\beca\b/, { kind: "lei", number: "8069", year: "1990" }, "named"],
  [/improbidade administrativa/, { kind: "lei", number: "8429", year: "1992" }, "theme"],
  [/licitac(oes|ao)|contratos administrativos/, { kind: "lei", number: "14133", year: "2021" }, "theme"],
  [/processo administrativo/, { kind: "lei", number: "9784", year: "1999" }, "theme"],
  [/acesso a informacao/, { kind: "lei", number: "12527", year: "2011" }, "theme"],
  [/protecao de dados pessoais|\blgpd\b/, { kind: "lei", number: "13709", year: "2018" }, "theme"],
  [/responsabilidade fiscal/, { kind: "leicom", number: "101", year: "2000" }, "theme"],
  [/regime juridico (unico )?dos servidores|servidores publicos civis da uniao/, { kind: "lei", number: "8112", year: "1990" }, "theme"],
  [/maria da penha|violencia domestica/, { kind: "lei", number: "11340", year: "2006" }, "theme"],
  [/abuso de autoridade/, { kind: "lei", number: "13869", year: "2019" }, "theme"],
  [/crimes hediondos/, { kind: "lei", number: "8072", year: "1990" }, "theme"],
  [/politica nacional de arquivos|arquivos publicos e privados|gestao de documentos|arquivolog/, { kind: "lei", number: "8159", year: "1991" }, "theme"],
  [/estatuto da pessoa com deficiencia/, { kind: "lei", number: "13146", year: "2015" }, "named"],
];

// Estrutura da Constituição de 1988 (títulos e capítulos). Do mais específico para o mais amplo.
const CF_MAP: [RegExp, number, number][] = [
  [/principios fundamentais/, 1, 4],
  [/direitos e deveres individuais e coletivos|direitos individuais|remedios constitucionais|habeas (corpus|data)|mandado de (seguranca|injuncao)|acao popular/, 5, 5],
  [/direitos sociais/, 6, 11],
  [/nacionalidade/, 12, 13],
  [/direitos politicos/, 14, 16],
  [/partidos politicos/, 17, 17],
  [/direitos e garantias fundamentais/, 5, 17],
  [/servidores publicos/, 39, 41],
  [/administracao publica/, 37, 43],
  [/intervencao (federal|nos estados|nos municipios|da uniao)|^da intervencao$/, 34, 36],
  [/municipios/, 29, 31],
  [/organizacao politico.administrativa|organizacao do estado/, 18, 43],
  [/processo legislativo/, 59, 69],
  [/fiscalizacao contabil|tribunais? de contas/, 70, 75],
  [/poder legislativo/, 44, 75],
  [/poder executivo/, 76, 91],
  [/poder judiciario/, 92, 126],
  [/funcoes essenciais a justica|ministerio publico|advocacia publica|defensoria publica/, 127, 135],
  [/organizacao dos poderes/, 44, 135],
  [/seguranca publica/, 144, 144],
  [/defesa do estado/, 136, 144],
  [/sistema tributario|tributacao/, 145, 162],
  [/financas publicas|orcamentos?\b/, 163, 169],
  [/ordem economica/, 170, 192],
  [/seguridade social/, 194, 204],
  [/ordem social/, 193, 232],
];

/** Normas relacionadas a um item do edital: citadas no texto, pelo nome, ou pelo título (Constituição). */
export function legalRefsFor(item: { title: string; excerpt?: string | null; subtopics?: string[]; subject: string }): Citation[] {
  const raw = [item.title, item.excerpt ?? "", ...(item.subtopics ?? [])].join("; ");
  const cited = parseCitations(raw);
  const n = normalize(raw);
  const named = BY_NAME.filter(([re]) => re.test(n)).map(([, c, how]) => ({ ...c, arts: null, how }));
  const subj = normalize(item.subject);
  const cf: Citation[] = [];
  if (/constitucional|administrativ|administracao publica/.test(subj) || /constituicao/.test(n)) {
    const hit = CF_MAP.find(([re]) => re.test(normalize(item.title)));
    if (hit && !cited.some((c) => c.kind === "cf" && c.arts))
      cf.push({ kind: "cf", number: "1988", year: "1988", arts: [hit[1], hit[2]], how: /constitucional/.test(subj) ? "named" : "theme" });
  }
  return dedupe([...cited, ...cf, ...named]).slice(0, 4);
}

function dedupe(cs: Citation[]) {
  const m = new Map<string, Citation>();
  for (const c of cs) {
    const k = c.kind === "cf" ? "cf" : `${c.kind}:${c.number}`;
    const prev = m.get(k);
    if (!prev || (!prev.arts && c.arts) || (!prev.year && c.year)) m.set(k, { ...c, year: c.year ?? prev?.year ?? null, arts: c.arts ?? prev?.arts ?? null });
  }
  return [...m.values()];
}

// ---------- Texto oficial ----------
const ENT: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ordm: "º", ordf: "ª", sect: "§", ndash: "–", mdash: "—" };
const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

const ART_LINE = /^Art\.\s*(\d{1,4})(?:[º°o]|\.)?(?:-[A-Z])?(?=[\s.]|$)/;

/** HTML do LegIn → texto da norma, um parágrafo por linha, do art. 1º até a assinatura. */
export function extractLawText(html: string) {
  const paras = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "")
    .split(/<\/p>/i)
    .map((p) =>
      decode(p.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .replace(/(\d)\s+([º°])/g, "$1$2") // "Art. 1 º" → "Art. 1º"
        .trim(),
    )
    // Rubrica lateral no mesmo parágrafo do artigo ("Anterioridade da lei Art. 1º …") vira linha própria.
    .flatMap((p) => p.replace(/^([^.]{1,80}?)\s+(?=Art\.\s*\d+[º°o.]?\s)/, "$1\n").split("\n"))
    .filter(Boolean);
  const start = paras.findIndex((p) => /^Art\.\s*1(?:[º°o]|\.)?(?=[\s.-]|$)/.test(p));
  if (start < 0) return "";
  let end = paras.length;
  for (let i = paras.length - 1; i > start; i--)
    if (/^(Brasília|Rio de Janeiro),?\s.*\d{4}/.test(paras[i])) {
      end = i;
      break;
    }
  return paras.slice(start, end).join("\n");
}

/** Recorta artigos [de, até] (inclui variações como 37-A). Na Constituição, ignora o ADCT. */
export function sliceArticles(text: string, from: number, to: number) {
  const lines = text.split("\n");
  const adct = lines.findIndex((l) => /^ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS/i.test(l));
  const body = adct > 0 ? lines.slice(0, adct) : lines;
  const out: string[] = [];
  let inside = false;
  for (const l of body) {
    const m = l.match(ART_LINE);
    if (m) {
      const n = Number(m[1]);
      if (n > to) break;
      inside = n >= from;
    }
    if (inside) out.push(l);
  }
  // Remove rubricas/títulos que pertencem ao artigo seguinte (ficam no fim do recorte).
  while (out.length > 1 && !/^(Art\.|§|Parágrafo|Pena|[IVXLC]+\s*[-–]|[a-z]\))/.test(out.at(-1)!)) out.pop();
  return out.join("\n");
}

/** Texto para questões: sem anotações de alteração ("Redação dada pela…") nem dispositivos revogados/vetados. */
export function cleanForQuestions(text: string) {
  return text
    .split("\n")
    .map((l) => l.replace(/\((?:[^()]*(?:reda[çc][ãa]o|inclu[íi]d|acrescid|vide|revogad|vetad|regulament|vig[êe]ncia|declarad|suspens)[^()]*)\)/gi, "").trim())
    .filter((l) => l.length > 40 && !/^\S+\s*(único)?\.?\s*$/i.test(l))
    .join("\n");
}

// Chamadas espaçadas (≥ 1,2 s) para não sobrecarregar o serviço público.
let chain = Promise.resolve();
let last = 0;
function politeGet(url: string) {
  const run = chain.then(async () => {
    const wait = last + 1200 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Câmara dos Deputados respondeu ${r.status}`);
    return r.text();
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Localiza a norma na busca oficial da Câmara e devolve a ficha e o texto atualizado. */
async function resolve(c: Citation) {
  const p = new URLSearchParams({ geral: "", abrangencia: "Legislação Federal", tipo: TIPO[c.kind], numero: c.kind === "cf" ? "" : c.number, ano: c.year ?? "", ordenacao: "data:ASC" });
  const html = await politeGet(`https://www.camara.leg.br/legislacao/busca?${p}`);
  const links = [...new Set(html.match(/https:\/\/www2\.camara\.leg\.br\/legin\/fed\/[^"'\s]+-norma-p[a-z]\.html/g) ?? [])];
  const wanted = c.kind === "cf" ? /\/constituicao-1988-/ : new RegExp(`/${FILE[c.kind]}-${c.number}-`);
  const normaUrl = links.find((l) => wanted.test(l));
  if (!normaUrl) return null;
  const year = c.year ?? normaUrl.match(/-(\d{4})-\d+-norma-/)?.[1] ?? null;
  const ficha = await politeGet(normaUrl);
  const rel = ficha.match(/href="([^"]*normaatualizada[^"]*\.html)"/)?.[1];
  return { normaUrl, textUrl: rel ? new URL(rel, normaUrl).href : null, year };
}

/** Texto oficial atualizado, com cache compartilhado (renovado a cada 30 dias). */
export async function getLegalDoc(c: Citation): Promise<LegalDoc | null> {
  const cached = await one<{ key: string; label: string; norma_url: string; text_url: string; text: string }>(
    `SELECT key, label, norma_url, text_url, text FROM legal_texts WHERE key=$1 AND fetched_at > now() - interval '30 days'`,
    [citationKey(c)],
  );
  if (cached) return { key: cached.key, label: cached.label, normaUrl: cached.norma_url, textUrl: cached.text_url, text: cached.text };
  const r = await resolve(c);
  if (!r?.textUrl) return null; // sem texto atualizado oficial: não usamos a publicação original (pode estar revogada)
  const text = extractLawText(await politeGet(r.textUrl));
  if (text.length < 200) return null;
  const doc = { key: citationKey(c), label: citationLabel({ ...c, year: r.year }), normaUrl: r.normaUrl, textUrl: r.textUrl, text };
  await q(
    `INSERT INTO legal_texts(key, label, norma_url, text_url, text) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (key) DO UPDATE SET label=EXCLUDED.label, norma_url=EXCLUDED.norma_url, text_url=EXCLUDED.text_url, text=EXCLUDED.text, fetched_at=now()`,
    [doc.key, doc.label, doc.normaUrl, doc.textUrl, doc.text],
  );
  return doc;
}

const MAX_BODY = 60_000;
export type LegalMaterial = { title: string; url: string; snippet: string; body: string; level: "exact" | "partial"; score: number; reason: string };

/** Materiais de lei seca para um item do edital (texto oficial, recortado nos artigos pertinentes quando possível). */
export async function legalMaterials(item: Parameters<typeof legalRefsFor>[0]): Promise<{ materials: LegalMaterial[]; errors: string[] }> {
  const materials: LegalMaterial[] = [];
  const errors: string[] = [];
  for (const c of legalRefsFor(item)) {
    try {
      const doc = await getLegalDoc(c);
      // Sem texto atualizado oficial é permanente: não conta como erro (erro faz o assunto ser pesquisado de novo para sempre).
      if (!doc) continue;
      let body = c.arts ? sliceArticles(doc.text, c.arts[0], c.arts[1]) : doc.text;
      if (c.kind === "cf" && !c.arts) body = sliceArticles(doc.text, 1, 250);
      if (body.length < 100) body = doc.text;
      const cut = body.length > MAX_BODY;
      body = cut ? body.slice(0, body.lastIndexOf("\n", MAX_BODY)) : body;
      materials.push({
        title: `${doc.label}${artsLabel(c.arts)}`,
        url: doc.textUrl,
        snippet: body.slice(0, 400),
        body,
        level: c.how === "theme" ? "partial" : "exact",
        score: c.how === "cited" ? 1 : c.how === "named" ? 0.95 : 0.75,
        reason:
          (c.how === "cited"
            ? `O edital cita expressamente ${doc.label}${artsLabel(c.arts)}.`
            : c.how === "named"
              ? `O item do edital corresponde a ${doc.label}${artsLabel(c.arts)}.`
              : `Norma que regula o tema (o edital não a cita expressamente): ${doc.label}${artsLabel(c.arts)}.`) +
          (cut ? " Texto longo: mostramos o início; leia a íntegra no link oficial." : ""),
      });
    } catch (e) {
      errors.push(`${citationLabel(c)}: ${(e as Error).message}`);
    }
  }
  return { materials, errors };
}
