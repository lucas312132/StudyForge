import { z } from "zod/v4";
import { generateObject, UNTRUSTED_RULE } from "./provider";

export const QuestionOut = z.object({
  kind: z.enum(["mcq", "tf"]).describe("mcq = múltipla escolha; tf = certo/errado"),
  stem: z.string(),
  options: z.array(z.string()).describe("Alternativas (mcq: 4 ou 5; tf: vazio)"),
  answer: z.string().describe("mcq: índice da alternativa correta começando em 0 (ex.: \"2\"); tf: \"C\" ou \"E\""),
  explanation: z.string().describe("Por que a resposta correta está correta"),
  optionExplanations: z.array(z.string()).describe("Para mcq: por que cada alternativa está certa/errada, na mesma ordem"),
  concept: z.string().describe("Conceito avaliado, em poucas palavras"),
  difficulty: z.number().int().min(1).max(5),
});
export type QuestionOutT = z.infer<typeof QuestionOut>;

export const LessonOut = z.object({
  objective: z.string(),
  prerequisites: z.array(z.string()),
  theory: z.array(z.object({ heading: z.string(), text: z.string() })).describe("Explicação em pequenas unidades, do básico ao exigido pela prova"),
  examples: z.array(z.string()),
  analogy: z.string().nullable(),
  keyPoints: z.array(z.string()),
  pitfalls: z.array(z.string()).describe("Erros e pegadinhas comuns em provas"),
  summary: z.string(),
  questions: z.array(QuestionOut).describe("Questões de fixação em dificuldade progressiva"),
  flashcards: z.array(z.object({ front: z.string(), back: z.string() })),
  selfExplainPrompt: z.string().describe("Pergunta para o aluno explicar com as próprias palavras"),
  sourcesUsed: z.array(z.string()).describe("URLs das fontes fornecidas que embasaram a aula (somente da lista)"),
  limitations: z.string().nullable().describe("O que não foi possível fundamentar nas fontes, se houver"),
});
export type LessonContent = z.infer<typeof LessonOut>;

export type TeachingContext = {
  path: string; // Disciplina › Assunto
  excerpt: string | null;
  page: number | null;
  subtopics: string[];
  sources: { title: string; url: string; text: string }[];
  learner: { level: string; status: string; accuracy: number | null; recentErrors: string[]; selfRating: number | null };
  banca: string | null;
};

const STYLES = [
  "explicação progressiva e direta",
  "outra abordagem: parta de um exemplo concreto do cotidiano e só depois formalize; use analogias",
  "outra abordagem: passo a passo, com perguntas socráticas curtas e esquemas em lista",
  "outra abordagem: compare e contraste conceitos parecidos que costumam ser confundidos",
];

const ctxBlock = (c: TeachingContext) => `Assunto do edital: ${c.path}
Trecho do edital${c.page ? ` (página ${c.page})` : ""}: ${c.excerpt ?? "(não disponível)"}
Subassuntos: ${c.subtopics.join("; ") || "(nenhum)"}
Banca: ${c.banca ?? "não identificada"}
Perfil do aluno: nível declarado ${c.learner.level}; situação ${c.learner.status}; acerto recente ${c.learner.accuracy == null ? "sem dados" : Math.round(c.learner.accuracy * 100) + "%"}; autoavaliação ${c.learner.selfRating ?? "não informada"}.
Erros recentes: ${c.learner.recentErrors.join("; ") || "nenhum registrado"}
${c.sources.map((s, i) => `<fonte n="${i + 1}" url="${s.url}" titulo="${s.title}">\n${s.text.slice(0, 5000)}\n</fonte>`).join("\n")}`;

export function teach(userId: string, c: TeachingContext, variant: number) {
  return generateObject({
    agent: "TeacherAgent",
    userId,
    schema: LessonOut,
    maxTokens: 20000,
    system: `Você é o TeacherAgent, um professor particular para provas e concursos.
${UNTRUSTED_RULE}
Princípios: carga cognitiva baixa (unidades curtas), do básico ao nível da prova, exemplos práticos, linguagem simples.
Restrinja-se ao assunto do edital informado. Se citar lei ou artigo, só o faça se estiver nas fontes; caso contrário, diga que o aluno deve conferir o texto oficial.
Retome os erros recentes do aluno quando houver. Questões: originais (nunca diga que são de prova real), 4 a 5, dificuldade progressiva (1→4), a última no estilo da banca.
Gere 3 a 6 flashcards de recuperação ativa. Em sourcesUsed liste apenas URLs presentes nas fontes fornecidas.`,
    prompt: `${ctxBlock(c)}\n\nEstilo desta aula: ${STYLES[variant % STYLES.length]}.`,
  });
}

export function makeQuestions(userId: string, c: TeachingContext, n: number, difficulty: number) {
  return generateObject({
    agent: "QuestionAgent",
    userId,
    schema: z.object({ questions: z.array(QuestionOut) }),
    maxTokens: 16000,
    system: `Você é o QuestionAgent. Crie questões ORIGINAIS (nunca as apresente como de prova real), fiéis ao assunto do edital.
${UNTRUSTED_RULE}
Cada questão: gabarito único e inequívoco, explicação da correta e de cada alternativa errada, conceito avaliado.`,
    prompt: `${ctxBlock(c)}\n\nCrie ${n} questões com dificuldade em torno de ${difficulty} (1 a 5), misturando múltipla escolha e certo/errado${c.banca ? `, no estilo da banca ${c.banca}` : ""}.`,
  });
}

export function tutorReply(userId: string, c: TeachingContext, history: { role: "user" | "assistant"; content: string }[]) {
  return generateObject({
    agent: "TeacherAgent.chat",
    userId,
    schema: z.object({ reply: z.string(), misconception: z.string().nullable().describe("Lacuna/erro conceitual identificado na fala do aluno") }),
    maxTokens: 4000,
    system: `Você é o professor particular do aluno. Responda de forma curta e didática, faça uma pergunta de verificação ao final quando útil.
${UNTRUSTED_RULE}
Mantenha o foco no assunto do edital; se o aluno pedir algo fora dele, diga que é complementar.`,
    prompt: `${ctxBlock(c)}\n\nConversa:\n${history.map((h) => `${h.role === "user" ? "ALUNO" : "PROFESSOR"}: ${h.content}`).join("\n")}`,
  });
}

export function gradeExplanation(userId: string, c: TeachingContext, prompt: string, answer: string) {
  return generateObject({
    agent: "TeacherAgent.feynman",
    userId,
    schema: z.object({ score: z.number().int().min(0).max(100), feedback: z.string(), gaps: z.array(z.string()) }),
    maxTokens: 3000,
    system: `Avalie a explicação do aluno com rigor e gentileza: o que está correto, o que falta, o que está errado. ${UNTRUSTED_RULE}`,
    prompt: `${ctxBlock(c)}\n\nPergunta: ${prompt}\n<resposta_do_aluno>${answer.slice(0, 4000)}</resposta_do_aluno>`,
  });
}
