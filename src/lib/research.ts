import { q } from "./db";
import { LEGAL_KIND, LEGAL_LICENSE, legalMaterials } from "./legal";
import { coverage, normalize, tokens } from "./text";

/**
 * ResearchAgent: busca apenas em APIs oficiais/abertas (sem scraping, sem contornar paywall).
 * - Wikipédia (API pública MediaWiki, licença CC BY-SA) — sempre disponível.
 * - Brave Search API — quando BRAVE_SEARCH_API_KEY estiver definida (prioriza fontes oficiais .gov.br/.leg.br/.jus.br).
 * Nenhum link é gerado pela IA: todo material vem de resposta real de uma API e guarda a URL original.
 */
export type Found = {
  title: string;
  url: string;
  snippet: string;
  body: string | null;
  sourceName: string;
  kind: string;
  license: string | null;
  publishedAt: string | null;
};

const TEX = /\{\\displaystyle ([^}]*)\}/g; // fórmulas LaTeX do MediaWiki viram texto simples

// Palavras de edital que não ajudam a busca ("Emprego do sinal indicativo de crase" → "crase").
const GENERIC = new Set("a o as os e de da do das dos em no na nos nas para por com ao aos à às emprego empregos uso usos dominio nocao nocoes conceito conceitos aspectos geral gerais sinal indicativo estudo principais basicos basicas oficial oficiais reconhecimento elementos mecanismos".split(" "));
export function searchQuery(title: string) {
  const words = title.replace(/[.;:,()]/g, " ").split(/\s+/).filter((w) => w && !GENERIC.has(normalize(w)));
  return (words.length ? words.join(" ") : title).slice(0, 120);
}

/** Página do Wikilivros pertence a um livro ("Inglês/Gramática/…"): o livro precisa ser da mesma disciplina. */
export function bookMatchesSubject(pageTitle: string, subject: string) {
  if (!pageTitle.includes("/")) return true;
  const stem = (w: string) => w.slice(0, 6);
  const subj = new Set(tokens(subject).map(stem));
  return tokens(pageTitle.split("/")[0]).some((w) => subj.has(stem(w)));
}

export const BOOK_KIND = "Livro didático aberto";

const UA = "StudyForgeAI/0.1 (plataforma educacional; contato via site)";

/** MediaWiki aberto (Wikipédia, Wikilivros): API pública, texto CC BY-SA. */
async function mediawiki(host: string, sourceName: string, kind: string, query: string): Promise<Found[]> {
  const base = `https://${host}/w/api.php`;
  const s = await fetch(`${base}?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=4&format=json`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!s.ok) throw new Error(`${sourceName} respondeu ${s.status}`);
  const hits = ((await s.json()).query?.search ?? []) as { pageid: number; title: string; snippet: string; timestamp: string }[];
  const out: Found[] = [];
  for (const h of hits.slice(0, 3)) {
    const r = await fetch(`${base}?action=query&prop=extracts|info&inprop=url&explaintext=1&exchars=8000&pageids=${h.pageid}&format=json`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
    const page = r.ok ? Object.values((await r.json()).query?.pages ?? {})[0] as { extract?: string; fullurl?: string } : null;
    out.push({
      title: h.title,
      url: page?.fullurl ?? `https://${host}/?curid=${h.pageid}`,
      snippet: h.snippet.replace(/<[^>]+>/g, "").replace(TEX, "$1"),
      body: page?.extract?.replace(TEX, "$1") ?? null,
      sourceName,
      kind,
      license: "CC BY-SA 4.0",
      publishedAt: h.timestamp,
    });
  }
  return out;
}

async function brave(query: string): Promise<Found[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return [];
  const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&country=br&search_lang=pt-br&count=8`, {
    headers: { "X-Subscription-Token": key, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Brave Search respondeu ${r.status}`);
  const results = ((await r.json()).web?.results ?? []) as { title: string; url: string; description: string; page_age?: string }[];
  return results.map((x) => ({
    title: x.title,
    url: x.url,
    snippet: x.description.replace(/<[^>]+>/g, ""),
    body: null, // conteúdo de terceiros não é copiado: exibimos só o link e o resumo da API
    sourceName: new URL(x.url).hostname.replace(/^www\./, ""),
    kind: /\.pdf($|\?)/i.test(x.url) ? "Documento PDF" : /youtube\.com|youtu\.be/.test(x.url) ? "Videoaula" : "Página web",
    license: null,
    publishedAt: x.page_age ?? null,
  }));
}

export function reliability(url: string) {
  const host = new URL(url).hostname;
  if (/(\.gov\.br|\.leg\.br|\.jus\.br|\.mp\.br|\.def\.br)$/.test(host)) return "Alta — fonte oficial";
  if (/\.edu\.br$|scielo/.test(host)) return "Alta — instituição acadêmica";
  if (/cebraspe|fgv\.br|fcc\.org|vunesp|cesgranrio/.test(host)) return "Alta — banca organizadora";
  if (/wikibooks\.org$/.test(host)) return "Média — livro didático colaborativo; confira com outra fonte";
  if (/wikipedia\.org$/.test(host)) return "Média — enciclopédia colaborativa; confira as referências do artigo";
  if (/qconcursos|tecconcursos|estrategiaconcursos|grancursosonline|pciconcursos|youtube/.test(host)) return "Média — material de terceiros; verifique atualização";
  return "A verificar";
}

export type MatchLevel = "exact" | "partial" | "complementary" | "unrelated";

/** ContentValidator: classifica a correspondência de um material com o item do edital (determinístico e explicável). */
export function classify(topicTitle: string, subjectTitle: string, m: { title: string; snippet: string; body?: string | null }): { level: MatchLevel; score: number; reason: string } {
  const head = `${m.title} ${m.snippet}`;
  const topicCov = coverage(topicTitle, head + " " + (m.body ?? "").slice(0, 1500));
  const titleCov = coverage(topicTitle, m.title);
  const subjCov = coverage(subjectTitle, head + " " + (m.body ?? "").slice(0, 3000));
  const score = Math.round((0.6 * topicCov + 0.25 * titleCov + 0.15 * subjCov) * 100) / 100;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  if (topicCov >= 0.6 && titleCov > 0.5)
    return { level: "exact", score, reason: `Cobre ${pct(topicCov)} dos termos do assunto do edital, inclusive no título.` };
  if (topicCov >= 0.3) return { level: "partial", score, reason: `Cobre ${pct(topicCov)} dos termos do assunto; trata o tema apenas em parte.` };
  if (subjCov >= 0.5) return { level: "complementary", score, reason: `Relacionado à disciplina (${pct(subjCov)}), mas não ao assunto específico. Conteúdo complementar.` };
  return { level: "unrelated", score, reason: "Não há correspondência suficiente com o item do edital." };
}

/** Pesquisa materiais para um assunto, classifica e grava. Materiais "não relacionados" são descartados. */
export async function researchNode(userId: string, node: { id: string; projectId: string; title: string; subjectTitle: string; excerpt?: string | null }) {
  const query = `${node.title} ${node.subjectTitle}`.slice(0, 180);
  const errors: string[] = [];
  const found: Found[] = [];

  // 1) Lei seca: texto oficial atualizado das normas ligadas ao item do edital.
  const subtopics = (await q<{ title: string }>(`SELECT title FROM syllabus_nodes WHERE parent_id=$1 AND removed_in_version_id IS NULL`, [node.id])).map((r) => r.title);
  const legal = await legalMaterials({ title: node.title, excerpt: node.excerpt, subtopics, subject: node.subjectTitle });
  errors.push(...legal.errors);
  for (const m of legal.materials)
    await q(
      `INSERT INTO materials(user_id, project_id, node_id, title, kind, source_name, url, snippet, body, license, match_level, match_score, match_reason, reliability, published_at)
       VALUES ($1,$2,$3,$4,$5,'Câmara dos Deputados (LegIn)',$6,$7,$8,$9,$10,$11,$12,$13,NULL)
       ON CONFLICT (node_id, url) DO UPDATE SET title=EXCLUDED.title, snippet=EXCLUDED.snippet, body=EXCLUDED.body, match_level=EXCLUDED.match_level,
         match_score=EXCLUDED.match_score, match_reason=EXCLUDED.match_reason, verified_at=now()`,
      [userId, node.projectId, node.id, m.title, LEGAL_KIND, m.url, m.snippet, m.body, LEGAL_LICENSE, m.level, m.score, m.reason, reliability(m.url)],
    );

  // 2) Fontes abertas complementares.
  for (const [name, fn] of [
    ["Wikilivros", () => mediawiki("pt.wikibooks.org", "Wikilivros", BOOK_KIND, searchQuery(node.title))],
    ["Wikipédia", () => mediawiki("pt.wikipedia.org", "Wikipédia", "Artigo enciclopédico", searchQuery(node.title))],
    ["Brave", () => brave(query)],
  ] as const) {
    try {
      found.push(...(await fn()));
    } catch (e) {
      errors.push(`${name}: ${(e as Error).message}`);
    }
  }
  let saved = 0;
  let discarded = 0;
  for (const f of found) {
    const c = classify(searchQuery(node.title), node.subjectTitle, f);
    if (c.level === "unrelated" || (f.sourceName === "Wikilivros" && !bookMatchesSubject(f.title, node.subjectTitle))) {
      discarded++;
      continue;
    }
    await q(
      `INSERT INTO materials(user_id, project_id, node_id, title, kind, source_name, url, snippet, body, license, match_level, match_score, match_reason, reliability, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (node_id, url) DO UPDATE SET snippet=EXCLUDED.snippet, body=EXCLUDED.body, match_level=EXCLUDED.match_level,
         match_score=EXCLUDED.match_score, match_reason=EXCLUDED.match_reason, verified_at=now()`,
      [userId, node.projectId, node.id, f.title, f.kind, f.sourceName, f.url, f.snippet.slice(0, 600), f.body, f.license, c.level, c.score, c.reason, reliability(f.url), f.publishedAt],
    );
    saved++;
  }
  const total = saved + legal.materials.length;
  // Wikipédia e Wikilivros falharam juntas: provável falta de internet; não marca como pesquisado para tentar de novo.
  const offline = !total && errors.filter((e) => /^(Wikilivros|Wikipédia):/.test(e)).length === 2;
  if (!offline) await q(`UPDATE syllabus_nodes SET researched_at=now() WHERE id=$1`, [node.id]);
  return { saved: total, legal: legal.materials.length, discarded, errors, offline };
}

// ---------- Pesquisa automática do edital inteiro ----------

// Assuntos pesquisáveis: tópicos, e disciplinas que não têm tópicos.
const RESEARCHABLE = `n.project_id=$1 AND n.removed_in_version_id IS NULL
  AND (n.kind='topic' OR (n.kind='subject' AND NOT EXISTS (SELECT 1 FROM syllabus_nodes c WHERE c.parent_id=n.id AND c.removed_in_version_id IS NULL)))`;

// shortcut: controle em memória do processo; com várias instâncias, duas podem pesquisar o mesmo projeto (só duplica trabalho, o ON CONFLICT evita duplicar materiais).
const running = new Set<string>();
const lastRun = new Map<string, number>(); // evita reiniciar a cada atualização da página quando um assunto falha
const COOLDOWN = 2 * 60_000;

export async function researchProgress(projectId: string) {
  const r = await q<{ total: number; done: number }>(
    `SELECT count(*)::int total, count(n.researched_at)::int done FROM syllabus_nodes n WHERE ${RESEARCHABLE}`,
    [projectId],
  );
  return { ...r[0], running: running.has(projectId), coolingDown: Date.now() - (lastRun.get(projectId) ?? 0) < COOLDOWN };
}

/**
 * Pesquisa materiais para todos os assuntos do edital ainda não pesquisados, na ordem do edital, 3 por vez.
 * `force` (edital acabou de ser confirmado) ignora a pausa entre execuções; uma execução em andamento nunca é duplicada.
 */
export async function researchProject(userId: string, projectId: string, force = false) {
  if (running.has(projectId) || (!force && Date.now() - (lastRun.get(projectId) ?? 0) < COOLDOWN)) return;
  running.add(projectId);
  try {
    const todo = await q<{ id: string; title: string; excerpt: string | null; subject: string }>(
      `SELECT n.id, n.title, n.source_excerpt excerpt, coalesce(p.title, n.title) subject
       FROM syllabus_nodes n LEFT JOIN syllabus_nodes p ON p.id=n.parent_id
       WHERE ${RESEARCHABLE} AND n.researched_at IS NULL AND n.user_id=$2
       ORDER BY coalesce(p.position, n.position), n.position`,
      [projectId, userId],
    );
    let offline = false;
    const worker = async () => {
      for (let n = todo.shift(); n && !offline; n = todo.shift()) {
        try {
          const r = await researchNode(userId, { id: n.id, projectId, title: n.title, subjectTitle: n.subject, excerpt: n.excerpt });
          if (r.offline) offline = true; // para e tenta de novo na próxima visita à biblioteca
        } catch (e) {
          // Falha de um assunto não derruba os outros (nem libera uma segunda execução com estes ainda rodando).
          console.error("[research] falha no assunto", n.id, e);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } catch (e) {
    console.error("[research] pesquisa automática interrompida", e);
  } finally {
    running.delete(projectId);
    lastRun.set(projectId, Date.now());
  }
}
