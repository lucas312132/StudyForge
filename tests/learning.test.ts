import { describe, expect, it } from "vitest";
import { computeMastery } from "@/lib/learning/mastery";
import { buildPlan, type Unit } from "@/lib/learning/planner";
import { allocate, passProbability } from "@/lib/learning/simulado";
import { newCard, RATINGS, retrievability, review } from "@/lib/learning/srs";
import { addDays } from "@/lib/text";

const unit = (id: string, subjectId: string, weight: number, status: Unit["status"] = "not_started", mastery = 0): Unit => ({
  id,
  subjectId,
  subjectTitle: subjectId,
  title: id,
  weight,
  status,
  mastery,
  accuracy: null,
});
const units = [unit("a1", "A", 1), unit("a2", "A", 1), unit("a3", "A", 1), unit("b1", "B", 0.4), unit("b2", "B", 0.4), unit("c1", "C", 0.2)];
const base = { today: "2026-11-16", examDate: "2027-01-20", dailyMinutes: 120, studyDays: [1, 2, 3, 4, 5], focusMinutes: 25, units, dueReviews: 0 };

describe("planejador", () => {
  const plan = buildPlan(base);
  const byDay = Object.groupBy(plan, (i) => i.day);

  it("nunca agenda mais que a disponibilidade diária", () => {
    for (const items of Object.values(byDay)) expect(items!.reduce((s, i) => s + i.minutes, 0)).toBeLessThanOrEqual(120);
  });
  it("respeita os dias de estudo escolhidos", () => {
    for (const d of Object.keys(byDay)) expect([1, 2, 3, 4, 5]).toContain(new Date(d + "T12:00:00").getDay());
  });
  it("toda atividade tem justificativa", () => {
    for (const i of plan) expect(i.reason.length).toBeGreaterThan(10);
  });
  it("intercala disciplinas (não repete a mesma disciplina em blocos seguidos quando há alternativa)", () => {
    const first = byDay["2026-11-16"]!.filter((i) => i.nodeId).map((i) => units.find((u) => u.id === i.nodeId)!.subjectId);
    for (let k = 1; k < first.length; k++) expect(first[k]).not.toBe(first[k - 1]);
  });
  it("disciplina de maior peso recebe mais tempo", () => {
    const min = (s: string) => plan.filter((i) => i.nodeId && units.find((u) => u.id === i.nodeId)!.subjectId === s).reduce((a, i) => a + i.minutes, 0);
    expect(min("A")).toBeGreaterThan(min("C"));
  });
  it("revisões vencidas entram primeiro, limitadas a 30% do dia", () => {
    const p = buildPlan({ ...base, dueReviews: 200 });
    const first = p.filter((i) => i.day === "2026-11-16");
    expect(first[0].kind).toBe("review");
    expect(first[0].minutes).toBeLessThanOrEqual(36);
  });
  it("nos 3 últimos dias antes da prova não agenda conteúdo novo", () => {
    const exam = "2026-11-20";
    const p = buildPlan({ ...base, examDate: exam, units: [...units.slice(0, 2).map((u) => ({ ...u, status: "developing" as const, mastery: 0.5 })), ...units.slice(2)] });
    expect(p.filter((i) => i.day >= addDays(exam, -3) && i.kind === "learn")).toHaveLength(0);
    expect(p.every((i) => i.day <= exam)).toBe(true);
  });
  it("assunto em reforço tem prioridade sobre assunto dominado da mesma disciplina", () => {
    const p = buildPlan({ ...base, units: [unit("x", "A", 1, "mastered", 0.95), unit("y", "A", 1, "reinforce", 0.2), unit("z", "B", 0.1, "mastered", 0.95)] });
    expect(p.find((i) => i.nodeId)!.nodeId).toBe("y");
  });
});

describe("domínio (mastery)", () => {
  const at = (d: string) => new Date(d + "T12:00:00Z");
  it("ler a aula não é domínio", () => {
    expect(computeMastery({ attempts: [], lessonsSeen: 3, avgRetrievability: null })).toMatchObject({ status: "learning", mastery: 0 });
    expect(computeMastery({ attempts: [], lessonsSeen: 0, avgRetrievability: null }).status).toBe("not_started");
  });
  it("muitos acertos num único dia não bastam para 'dominado'", () => {
    const same = Array.from({ length: 8 }, () => ({ correct: true, at: at("2026-11-16") }));
    expect(computeMastery({ attempts: same, lessonsSeen: 1, avgRetrievability: 0.95 }).status).toBe("reviewing");
  });
  it("uma sessão à noite que cruza a meia-noite UTC continua sendo um dia só", () => {
    // 20h50–21h10 em Brasília = 23h50–00h10 UTC
    const night = Array.from({ length: 6 }, (_, i) => ({ correct: true, at: new Date(Date.UTC(2026, 10, 16, 23, 50 + i * 4)) }));
    expect(computeMastery({ attempts: night, lessonsSeen: 1, avgRetrievability: 0.95 }).status).toBe("reviewing");
  });
  it("acertos espaçados em dias diferentes com boa retenção → dominado", () => {
    const spaced = Array.from({ length: 6 }, (_, i) => ({ correct: true, at: at(addDays("2026-11-10", i)) }));
    expect(computeMastery({ attempts: spaced, lessonsSeen: 1, avgRetrievability: 0.9 }).status).toBe("mastered");
  });
  it("baixo desempenho → reforço", () => {
    const bad = Array.from({ length: 5 }, (_, i) => ({ correct: i === 0, at: at("2026-11-16") }));
    expect(computeMastery({ attempts: bad, lessonsSeen: 1, avgRetrievability: null }).status).toBe("reinforce");
  });
});

describe("repetição espaçada (FSRS)", () => {
  const t0 = new Date("2026-11-16T12:00:00Z");
  it("cartão sobrevive à serialização JSON e intervalos crescem com acertos", () => {
    let card = newCard(t0);
    let now = t0;
    const intervals: number[] = [];
    for (let k = 0; k < 4; k++) {
      const r = review(card, RATINGS.good, now);
      intervals.push(r.scheduledDays);
      card = JSON.parse(JSON.stringify(r.card));
      now = r.due;
    }
    expect(intervals[3]).toBeGreaterThan(intervals[1]);
    expect(intervals[3]).toBeGreaterThan(3);
  });
  it("'errei' agenda revisão curta e 'fácil' agenda mais longe que 'bom'", () => {
    const c = review(newCard(t0), RATINGS.good, t0);
    const later = new Date(c.due.getTime() + 86400000 * 3);
    const again = review(c.card, RATINGS.again, later).scheduledDays;
    const good = review(c.card, RATINGS.good, later).scheduledDays;
    const easy = review(c.card, RATINGS.easy, later).scheduledDays;
    expect(again).toBeLessThan(1);
    expect(easy).toBeGreaterThan(good);
  });
  it("retenção cai com o tempo sem revisão", () => {
    const c = review(newCard(t0), RATINGS.good, t0).card;
    const soon = retrievability(c, new Date(t0.getTime() + 86400000))!;
    const late = retrievability(c, new Date(t0.getTime() + 86400000 * 60))!;
    expect(soon).toBeGreaterThan(late);
    expect(retrievability(newCard(t0))).toBeNull();
  });
});

describe("simulado", () => {
  it("distribui questões proporcionalmente aos pesos, respeitando o disponível", () => {
    const a = allocate(20, { A: 3, B: 1 }, { A: 100, B: 100 });
    expect(a).toEqual({ A: 15, B: 5 });
    const capped = allocate(20, { A: 3, B: 1 }, { A: 8, B: 100 });
    expect(capped.A).toBe(8);
    expect(capped.A + capped.B).toBe(20);
  });
  it("probabilidade só com 3+ simulados e cresce com a média", () => {
    expect(passProbability([60, 70], 70)).toBeNull();
    const low = passProbability([50, 55, 52], 70)!.p;
    const high = passProbability([75, 80, 78], 70)!.p;
    expect(low).toBeLessThan(0.1);
    expect(high).toBeGreaterThan(0.7);
  });
});
