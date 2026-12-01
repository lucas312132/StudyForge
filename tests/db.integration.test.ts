import fs from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createSession, hashPassword, sha256, userFromToken, verifyPassword } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { confirmVersion, editalAiUsedThisMonth, processVersion } from "@/lib/edital/analyze";
import { parseHeuristic } from "@/lib/edital/heuristic";
import type { Draft } from "@/lib/edital/types";
import { errorSession, pendingErrors } from "@/lib/learning/errors";
import { regeneratePlan } from "@/lib/learning/planner";
import { getNode, insertQuestions, recordAttempt } from "@/lib/learning/teaching";
import { ownedProject } from "@/lib/project";
import { researchProgress, researchProject } from "@/lib/research";

// Banco Postgres embutido em memória (PGLITE_DIR=memory:// no vitest.config) com as migrações reais.
const text = fs.readFileSync("tests/fixtures/edital-ficticio.txt", "utf8");
let alice: string, bob: string, project: string;

async function newUser(email: string) {
  const u = await one<{ id: string }>(`INSERT INTO users(email, name, password_hash) VALUES ($1,'Teste',$2) RETURNING id`, [email, await hashPassword("senha-forte-123")]);
  await q(`INSERT INTO user_settings(user_id, onboarded) VALUES ($1, true)`, [u!.id]);
  return u!.id;
}
async function newVersion(version: number) {
  const v = await one<{ id: string }>(
    `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256, status) VALUES ($1,$2,$3,'e.txt','text/plain',1,'/dev/null','x','review') RETURNING id`,
    [project, alice, version],
  );
  return v!.id;
}
const liveTopics = () =>
  q<{ id: string; title: string }>(`SELECT id, title FROM syllabus_nodes WHERE project_id=$1 AND kind='topic' AND removed_in_version_id IS NULL ORDER BY title`, [project]);

beforeAll(async () => {
  alice = await newUser("alice@example.test");
  bob = await newUser("bob@example.test");
  project = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name, exam_date) VALUES ($1,'Prova', CURRENT_DATE + 60) RETURNING id`, [alice]))!.id;
});

describe("autenticação", () => {
  it("senha com hash (scrypt) e verificação", async () => {
    const row = await one<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id=$1`, [alice]);
    expect(row!.password_hash).not.toContain("senha-forte-123");
    expect(await verifyPassword("senha-forte-123", row!.password_hash)).toBe(true);
    expect(await verifyPassword("errada", row!.password_hash)).toBe(false);
  });
  it("sessão: banco guarda só o hash do token", async () => {
    const token = await createSession(alice);
    expect(await one(`SELECT 1 FROM sessions WHERE token_hash=$1`, [token])).toBeUndefined();
    expect(await one(`SELECT 1 FROM sessions WHERE token_hash=$1`, [sha256(token)])).toBeTruthy();
    expect((await userFromToken(token))!.id).toBe(alice);
    expect(await userFromToken("token-invalido")).toBeNull();
  });
});

describe("edital como fonte da verdade", () => {
  it("confirmar a versão cria a árvore com trecho e página de origem", async () => {
    const v1 = await newVersion(1);
    await confirmVersion(alice, v1, parseHeuristic([text]));
    const topics = await liveTopics();
    expect(topics.length).toBeGreaterThan(5);
    const withExcerpt = await one<{ n: number }>(`SELECT count(*)::int n FROM syllabus_nodes WHERE project_id=$1 AND source_excerpt IS NOT NULL`, [project]);
    expect(withExcerpt!.n).toBeGreaterThan(5);
  });

  it("isolamento: outro usuário não acessa projeto nem assuntos", async () => {
    const [t] = await liveTopics();
    expect(await ownedProject(bob, project)).toBeUndefined();
    expect(await getNode(bob, t.id)).toBeFalsy();
    expect(await getNode(alice, t.id)).toBeTruthy();
    await expect(confirmVersion(bob, (await one<{ id: string }>(`SELECT id FROM edital_versions WHERE project_id=$1`, [project]))!.id, parseHeuristic([text]))).rejects.toThrow();
  });

  it("retificação: diff preserva histórico dos assuntos mantidos e arquiva os removidos", async () => {
    const before = await liveTopics();
    const kept = before[0];
    const gone = before[1];
    await q(`INSERT INTO learning_progress(user_id, node_id, status, mastery) VALUES ($1,$2,'developing',0.5)`, [alice, kept.id]);

    const draft: Draft = parseHeuristic([text]);
    for (const s of draft.subjects) s.children = s.children.filter((c) => c.title !== gone.title);
    draft.subjects[0].children.push({ title: "Assunto incluído na retificação", page: null, excerpt: null, flags: ["added_by_user"], children: [] });
    const v2 = await newVersion(2);
    await confirmVersion(alice, v2, draft);

    const after = await liveTopics();
    expect(after.find((t) => t.id === kept.id)).toBeTruthy(); // mesmo id → histórico mantido
    expect(after.find((t) => t.id === gone.id)).toBeUndefined();
    expect(after.some((t) => t.title === "Assunto incluído na retificação")).toBe(true);
    expect((await one<{ removed_in_version_id: string }>(`SELECT removed_in_version_id FROM syllabus_nodes WHERE id=$1`, [gone.id]))!.removed_in_version_id).toBe(v2);
    expect((await one<{ status: string }>(`SELECT status FROM learning_progress WHERE node_id=$1`, [kept.id]))!.status).toBe("developing");
    const statuses = await q<{ version: number; status: string }>(`SELECT version, status FROM edital_versions WHERE project_id=$1 ORDER BY version`, [project]);
    expect(statuses.map((s) => s.status)).toEqual(["superseded", "confirmed"]);
  });
});

describe("ciclo questão → correção → revisão → evolução", () => {
  it("erro vira flashcard, progresso é recalculado e o plano respeita a meta diária", async () => {
    const [t] = await liveTopics();
    const node = (await getNode(alice, t.id))!;
    const [qid] = await insertQuestions(alice, node, [{ kind: "tf", stem: "Afirmação de teste para correção.", options: [], answer: "C", explanation: "Explicação.", optionExplanations: [], concept: "conceito-x", difficulty: 2 }], "auto", "https://example.org/fonte");
    const r = await recordAttempt(alice, { questionId: qid, chosen: "E", confidence: 3 });
    expect(r!.correct).toBe(false);
    expect(await one(`SELECT 1 FROM flashcards WHERE user_id=$1 AND node_id=$2 AND origin='error'`, [alice, t.id])).toBeTruthy();
    expect(await one(`SELECT 1 FROM learning_progress WHERE user_id=$1 AND node_id=$2`, [alice, t.id])).toBeTruthy();

    // Bob não consegue responder a questão da Alice.
    await expect(recordAttempt(bob, { questionId: qid, chosen: "C" })).rejects.toThrow();

    // Caderno de erros: o erro fica até a questão ser acertada depois.
    expect((await pendingErrors(alice, project)).map((e) => e.id)).toContain(qid);
    const drill = await errorSession(alice, project, 10);
    expect(drill.map((s) => s.type === "question" && s.question.id)).toContain(qid);
    expect(JSON.stringify(drill)).not.toContain("Explicação."); // gabarito/explicação não vão ao navegador
    expect(await pendingErrors(bob, project)).toEqual([]);
    await recordAttempt(alice, { questionId: qid, chosen: "C" });
    expect((await pendingErrors(alice, project)).map((e) => e.id)).not.toContain(qid);

    await regeneratePlan(alice, project);
    const days = await q<{ total: number }>(`SELECT sum(minutes)::int total FROM plan_items WHERE project_id=$1 GROUP BY day`, [project]);
    expect(days.length).toBeGreaterThan(3);
    for (const d of days) expect(d.total).toBeLessThanOrEqual(120);
  });
});

describe("sessão de estudo contínua", () => {
  it("monta a fila com regra + questões geradas e respeita o dono", async () => {
    const { buildSession } = await import("@/lib/learning/session");
    const items = await buildSession(alice, project);
    expect(items.length).toBeGreaterThan(0);
    const qs = items.filter((x) => x.type === "question");
    expect(qs.length).toBeGreaterThan(0);
    // Toda questão da sessão pertence à usuária e existe no banco (para registrar tentativas e FSRS).
    for (const x of qs) {
      const id = x.type === "question" ? x.question.id : "";
      expect(await one(`SELECT 1 FROM questions WHERE id=$1 AND user_id=$2`, [id, alice])).toBeTruthy();
    }
    if (items[0].type === "rule") expect(items[1].type).toBe("question");
    expect(new Set(qs.map((x) => (x.type === "question" ? x.question.id : ""))).size).toBe(qs.length); // sem repetir questão
    expect(await buildSession(bob, project)).toEqual([]); // outro usuário: nada
  });
});

describe("Raio-X da aprovação", () => {
  it("projeta pelo acerto por disciplina e guarda a evolução semanal", async () => {
    const { approvalReport, approvalHistory } = await import("@/lib/learning/approval");
    const x = await one<{ id: string }>(`SELECT id FROM questions WHERE user_id=$1 AND project_id=$2 AND kind IN ('mcq','tf') LIMIT 1`, [alice, project]);
    await q(`DELETE FROM question_attempts WHERE user_id=$1`, [alice]);
    for (let k = 0; k < 6; k++) await recordAttempt(alice, { questionId: x!.id, chosen: "zz", timeMs: 1000 }); // 6 erros
    // Tentativas de 3 semanas atrás: entram nas janelas de 60 dias das últimas 4 semanas.
    await q(`UPDATE question_attempts SET created_at = now() - interval '21 days' WHERE user_id=$1`, [alice]);
    const r = await approvalReport(alice, project);
    const measured = r.rows.filter((s) => s.acc !== null);
    expect(measured).toHaveLength(1);
    expect(measured[0].acc).toBe(0);
    expect(r.projected).toBe(0);
    const h = await approvalHistory(alice, project, r.rules);
    expect(h.length).toBeGreaterThanOrEqual(3);
    expect(h.every((p) => p.nota === 0)).toBe(true);
    expect((await approvalReport(bob, project)).rows).toEqual([]); // dados de outro usuário não aparecem
  });
});

describe("questões de provas anteriores", () => {
  it("entram na sessão com a fonte e só para a dona", async () => {
    const { buildSession } = await import("@/lib/learning/session");
    const topics = await liveTopics();
    const node = topics[topics.length - 1];
    const r = await one<{ id: string }>(
      `INSERT INTO questions(user_id, project_id, node_id, kind, stem, options, answer, explanation, origin, source_ref, banca, year)
       VALUES ($1,$2,$3,'tf','Item fictício de prova anterior para teste.','[]','C','Gabarito oficial: Certo.','real','Banca X · Prova Y · 2024 · item 1','Banca X',2024) RETURNING id`,
      [alice, project, node.id],
    );
    const items = await buildSession(alice, project);
    const hit = items.find((x) => x.type === "question" && x.question.id === r!.id);
    // Entra pelo assunto em foco (prioridade às reais) ou pela vaga fixa de prova anterior.
    expect(hit).toMatchObject({ question: { origin: "real", source_ref: expect.stringContaining("2024") } });
    expect((await buildSession(bob, project)).some((x) => x.type === "question" && x.question.id === r!.id)).toBe(false);
    // A origem "real" exige fonte (restrição do banco).
    await expect(q(`INSERT INTO questions(user_id, project_id, node_id, kind, stem, answer, explanation, origin) VALUES ($1,$2,$3,'tf','x','C','x','real')`, [alice, project, node.id])).rejects.toThrow();
  });
});

describe("refazer prova anterior", () => {
  it("agrupa por prova e monta o simulado na ordem original", async () => {
    const { pastExams, createExamSimulado } = await import("@/lib/learning/simulado");
    const node = (await liveTopics())[0];
    for (const n of [3, 1, 10, 2])
      await q(
        `INSERT INTO questions(user_id, project_id, node_id, kind, stem, answer, explanation, origin, source_ref) VALUES ($1,$2,$3,'tf',$4,'C','x','real',$5)`,
        [alice, project, node.id, `Item fictício número ${n} de teste.`, `Banca Z · Prova Teste · 2023 · item ${n}`],
      );
    const exams = await pastExams(alice, project);
    const e = exams.find((x) => x.exam === "Banca Z · Prova Teste · 2023")!;
    expect(e).toMatchObject({ n: 4, minutes: 6 });
    const id = await createExamSimulado(alice, project, e.exam, e.minutes);
    const sim = await one<{ question_ids: string[] }>(`SELECT question_ids FROM simulados WHERE id=$1`, [id]);
    const stems = await q<{ stem: string }>(`SELECT stem FROM questions WHERE id = ANY($1::uuid[]) ORDER BY array_position($1::uuid[], id)`, [sim!.question_ids]);
    expect(stems.map((s) => s.stem.match(/\d+/)![0])).toEqual(["1", "2", "3", "10"]);
    await expect(createExamSimulado(bob, project, e.exam, 10)).rejects.toThrow();
  });
  it("entregar o mesmo simulado duas vezes ao mesmo tempo grava as respostas uma vez só", async () => {
    const { finishSimulado } = await import("@/lib/learning/simulado");
    const sim = (await one<{ id: string; question_ids: string[] }>(`SELECT id, question_ids FROM simulados WHERE user_id=$1 ORDER BY started_at DESC LIMIT 1`, [alice]))!;
    const answers = sim.question_ids.map((questionId) => ({ questionId, chosen: "C", timeMs: 1000 }));
    await Promise.all([finishSimulado(alice, sim.id, answers), finishSimulado(alice, sim.id, answers)]);
    const n = await one<{ n: number }>(`SELECT count(*)::int n FROM question_attempts WHERE simulado_id=$1`, [sim.id]);
    expect(n!.n).toBe(sim.question_ids.length);
    expect((await one<{ score: number }>(`SELECT score FROM simulados WHERE id=$1`, [sim.id]))!.score).toBe(100);
  });
});

describe("sessão: tamanho e reta final", () => {
  it("respeita o tamanho e, na reta final, não abre assunto novo", async () => {
    const { buildSession } = await import("@/lib/learning/session");
    const { loadUnits } = await import("@/lib/learning/planner");
    const short = await buildSession(alice, project, 5);
    const long = await buildSession(alice, project, 20);
    expect(short.length).toBeLessThanOrEqual(5);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.length).toBeGreaterThanOrEqual(short.length);
    const units = await loadUnits(alice, project);
    const fresh = new Set(units.filter((u) => u.status === "not_started").map((u) => u.title));
    const started = units.some((u) => u.status !== "not_started");
    const fin = await buildSession(alice, project, 10, undefined, true);
    if (started) for (const it of fin) if (it.type === "rule") expect(fresh.has(it.topic)).toBe(false);
  });
});

describe("limite anti-abuso no banco", () => {
  it("conta por chave, bloqueia acima do limite e reabre quando a janela vence", async () => {
    const { rateLimit } = await import("@/lib/ratelimit");
    expect(await rateLimit("t:a", 2, 60_000)).toBe(true);
    expect(await rateLimit("t:a", 2, 60_000)).toBe(true);
    expect(await rateLimit("t:a", 2, 60_000)).toBe(false);
    expect(await rateLimit("t:b", 2, 60_000)).toBe(true); // outra chave, outra conta
    await q(`UPDATE rate_limits SET reset_at = now() - interval '1 second' WHERE key='t:a'`);
    expect(await rateLimit("t:a", 2, 60_000)).toBe(true);
  });
});

describe("envio de documento sem conteúdo programático", () => {
  it("retificação de cronograma vira erro claro, sem disciplinas", async () => {
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,'Retificação') RETURNING id`, [alice]))!.id;
    const v = (await one<{ id: string }>(
      `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256) VALUES ($1,$2,1,'r.txt','text/plain',1,'tests/fixtures/edital-retificacao-cronograma.txt','x') RETURNING id`,
      [p, alice],
    ))!.id;
    await processVersion(v);
    const r = await one<{ status: string; error: string; analysis: unknown }>(`SELECT status, error, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(r).toMatchObject({ status: "error", analysis: null });
    expect(r!.error).toMatch(/edital de abertura/);
  });
});

describe("limite de leituras do edital por IA", () => {
  afterEach(() => (vi.unstubAllEnvs(), vi.unstubAllGlobals()));

  it("com as 2 leituras do mês usadas, lê sem IA e avisa", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    const api = vi.fn(async () => Promise.reject(new Error("não devia chamar a IA")));
    vi.stubGlobal("fetch", api);
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,'Limite IA') RETURNING id`, [bob]))!.id;
    for (let i = 0; i < 2; i++)
      await q(`INSERT INTO ai_usage(user_id, agent, model, input_tokens, output_tokens, cost_usd) VALUES ($1,'EditalAnalyzer','claude-opus-5-5',1,1,0)`, [bob]);
    const v = (await one<{ id: string }>(
      `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256) VALUES ($1,$2,1,'e.txt','text/plain',1,'tests/fixtures/edital-ficticio.txt','x') RETURNING id`,
      [p, bob],
    ))!.id;
    await processVersion(v);
    const r = await one<{ status: string; method: string; analysis: Draft }>(`SELECT status, method, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(r).toMatchObject({ status: "review", method: "heuristic" });
    expect(r!.analysis.warnings.join(" ")).toMatch(/2 leituras por IA deste mês/);
    expect(api).not.toHaveBeenCalled();
  });
});

describe("leitura do edital pelo Gemini", () => {
  afterEach(() => (vi.unstubAllEnvs(), vi.unstubAllGlobals()));
  const leaf = (title: string) => ({ title, page: null, excerpt: title });
  const analysis = {
    exam: { name: "Edital Gemini", organizer: null, institution: null, role: null, examDate: null },
    subjects: [{ ...leaf("Língua Portuguesa"), weight: null, questionCount: null, topics: [{ ...leaf("Compreensão e interpretação de textos de gêneros variados"), subtopics: [] }] }],
    criteria: [],
    stages: [],
    references: [],
    legislation: [],
    warnings: [],
  };
  const version = async (name: string) => {
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,$2) RETURNING id`, [alice, name]))!.id;
    return (await one<{ id: string }>(
      `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256) VALUES ($1,$2,1,'e.txt','text/plain',1,'tests/fixtures/edital-ficticio.txt','x') RETURNING id`,
      [p, alice],
    ))!.id;
  };
  const env = () => (vi.stubEnv("AI_PROVIDER", "gemini"), vi.stubEnv("GEMINI_API_KEY", "chave-de-teste"));
  const reply = (obj: unknown) =>
    Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(obj) }] } }],
      usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 50 },
    });
  const isRoles = (init: RequestInit) => /listar os cargos/.test(JSON.parse(init.body as string).systemInstruction.parts[0].text);
  const gemini = (roles: string[]) => vi.fn(async (_url: string, init: RequestInit) => reply(isRoles(init) ? { roles } : analysis));

  it("envia o edital com schema JSON e grava a estrutura e o uso", async () => {
    env();
    const api = gemini([]);
    vi.stubGlobal("fetch", api);
    const v = await version("Gemini ok");
    await processVersion(v);
    const r = await one<{ status: string; method: string; analysis: Draft }>(`SELECT status, method, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(r).toMatchObject({ status: "review", method: "ai" });
    expect(r!.analysis.subjects[0].title).toBe("Língua Portuguesa");
    expect(api).toHaveBeenCalledTimes(2); // cargos (nenhum) e leitura
    const [url, init] = api.mock.calls[1];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-de-teste");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.properties.subjects).toBeTruthy();
    expect(body.generationConfig.responseJsonSchema.$schema).toBeUndefined();
    expect(body.systemInstruction.parts[0].text).toMatch(/EditalAnalyzer/);
    const u = await one<{ model: string; input_tokens: number; output_tokens: number }>(
      `SELECT model, input_tokens, output_tokens FROM ai_usage WHERE user_id=$1 AND model LIKE 'gemini%' ORDER BY created_at DESC LIMIT 1`,
      [alice],
    );
    expect(u).toEqual({ model: "gemini-3.5-flash-lite", input_tokens: 1000, output_tokens: 250 });
  });

  it("edital com vários cargos: pede o cargo e lê só o conteúdo dele", async () => {
    env();
    const api = gemini(["Cargo 1: Analista – Área Judiciária", "Cargo 2: Técnico – Área Administrativa"]);
    vi.stubGlobal("fetch", api);
    const v = await version("Gemini cargos");
    await processVersion(v);
    const a = await one<{ status: string; roles: string[]; analysis: Draft | null }>(`SELECT status, roles, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(a).toMatchObject({ status: "choose_role", roles: ["Cargo 1: Analista – Área Judiciária", "Cargo 2: Técnico – Área Administrativa"], analysis: null });
    expect(api).toHaveBeenCalledTimes(1);
    const before = await editalAiUsedThisMonth(alice);

    await q(`UPDATE edital_versions SET status='uploaded', role='Cargo 2: Técnico – Área Administrativa' WHERE id=$1`, [v]); // o que chooseRole faz
    await processVersion(v);
    const r = await one<{ status: string; analysis: Draft }>(`SELECT status, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(r!.status).toBe("review");
    expect(r!.analysis.exam.role).toBe("Cargo 2: Técnico – Área Administrativa");
    expect(api).toHaveBeenCalledTimes(2); // não lista os cargos de novo
    expect(JSON.parse(api.mock.calls[1][1].body as string).contents[0].parts.at(-1).text).toMatch(/Cargo escolhido pelo candidato: "Cargo 2: Técnico/);
    expect(await editalAiUsedThisMonth(alice)).toBe(before + 1); // listar cargos não gasta leitura do mês
  });

  it("se o Gemini recusa (limite gratuito), lê sem IA e avisa", async () => {
    env();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota", { status: 429 })));
    await q(`DELETE FROM ai_usage WHERE user_id=$1 AND agent='EditalAnalyzer'`, [alice]); // os testes acima gastaram as 2 leituras do mês
    const v = await version("Gemini 429");
    await processVersion(v);
    const r = await one<{ status: string; method: string; analysis: Draft }>(`SELECT status, method, analysis FROM edital_versions WHERE id=$1`, [v]);
    expect(r).toMatchObject({ status: "review", method: "heuristic" });
    expect(r!.analysis.warnings.join(" ")).toMatch(/leitura por IA falhou \(Limite de uso do Gemini/);
  });

  it("vários editais enviados de uma vez não furam o limite do mês", async () => {
    env();
    vi.stubGlobal("fetch", gemini([]));
    await q(`DELETE FROM ai_usage WHERE user_id=$1 AND agent='EditalAnalyzer'`, [alice]);
    await q(`INSERT INTO ai_usage(user_id, agent, model, input_tokens, output_tokens, cost_usd) VALUES ($1,'EditalAnalyzer','gemini-3.5-flash-lite',1,1,0)`, [alice]); // resta 1 leitura
    const first = await version("Fila 1");
    const second = await version("Fila 2");
    await q(`UPDATE edital_versions SET created_at = now() - interval '1 minute' WHERE id=$1`, [first]);
    await Promise.all([processVersion(first), processVersion(second)]);
    const method = async (id: string) => (await one<{ method: string }>(`SELECT method FROM edital_versions WHERE id=$1`, [id]))!.method;
    expect([await method(first), await method(second)]).toEqual(["ai", "heuristic"]);
  });
});

describe("data da prova vinda do edital", () => {
  it("data futura confirmada na revisão vai para o projeto; data passada não", async () => {
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,'Data') RETURNING id`, [alice]))!.id;
    const draft = (examDate: string) => ({ ...parseHeuristic([text]), exam: { ...parseHeuristic([text]).exam, examDate } });
    const mk = async (n: number) =>
      (await one<{ id: string }>(
        `INSERT INTO edital_versions(project_id, user_id, version, filename, mime, size_bytes, storage_path, sha256, status) VALUES ($1,$2,$3,'e.txt','text/plain',1,'/dev/null','x','review') RETURNING id`,
        [p, alice, n],
      ))!.id;
    await confirmVersion(alice, await mk(1), draft("2099-03-15"));
    expect((await one<{ d: string }>(`SELECT exam_date::text d FROM study_projects WHERE id=$1`, [p]))!.d).toBe("2099-03-15");
    await confirmVersion(alice, await mk(2), draft("2020-01-01"));
    expect((await one<{ d: string }>(`SELECT exam_date::text d FROM study_projects WHERE id=$1`, [p]))!.d).toBe("2099-03-15");
  });
});

describe("pesquisa automática de materiais", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sem internet não marca como pesquisado; com resposta (mesmo vazia) marca e conta o progresso", async () => {
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,'Pesquisa') RETURNING id`, [alice]))!.id;
    const subj = (await one<{ id: string }>(`INSERT INTO syllabus_nodes(project_id, user_id, kind, title) VALUES ($1,$2,'subject','Língua Portuguesa') RETURNING id`, [p, alice]))!.id;
    await q(`INSERT INTO syllabus_nodes(project_id, user_id, parent_id, kind, title) VALUES ($1,$2,$3,'topic','Crase')`, [p, alice, subj]);
    expect(await researchProgress(p)).toMatchObject({ total: 1, done: 0, running: false });

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    await researchProject(alice, p, true);
    expect(await researchProgress(p)).toMatchObject({ done: 0, running: false, coolingDown: true });

    // Pausa entre execuções vale para a biblioteca; o "force" (edital confirmado) passa por cima.
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ query: { search: [] } })));
    await researchProject(alice, p);
    expect((await researchProgress(p)).done).toBe(0);
    await researchProject(alice, p, true);
    expect((await researchProgress(p)).done).toBe(1);
  });

  it("assunto com uma fonte que falhou (ex.: 429) fica pendente para tentar de novo", async () => {
    const p = (await one<{ id: string }>(`INSERT INTO study_projects(user_id, name) VALUES ($1,'Pesquisa 429') RETURNING id`, [alice]))!.id;
    await q(`INSERT INTO syllabus_nodes(project_id, user_id, kind, title) VALUES ($1,$2,'subject','Ortografia')`, [p, alice]);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("wikiversity") ? new Response("", { status: 503 }) : Response.json({ query: { search: [] } }))));
    await researchProject(alice, p, true);
    expect((await researchProgress(p)).done).toBe(0);
  });
});
