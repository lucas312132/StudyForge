import { z } from "zod/v4";

// Estrutura usada tanto pela IA (saída estruturada) quanto pelo parser por regras e pela tela de revisão.
const leaf = z.object({
  title: z.string(),
  page: z.number().int().nullable(),
  excerpt: z.string().nullable().describe("Trecho literal e curto do edital onde o item aparece"),
});

export const TopicSchema = leaf.extend({ subtopics: z.array(leaf) });

export const SubjectSchema = leaf.extend({
  weight: z.number().nullable().describe("Peso da disciplina, se o edital informar"),
  questionCount: z.number().int().nullable().describe("Quantidade de questões, se o edital informar"),
  topics: z.array(TopicSchema),
});

export const AnalysisSchema = z.object({
  exam: z.object({
    name: z.string().nullable(),
    organizer: z.string().nullable().describe("Banca organizadora"),
    institution: z.string().nullable(),
    role: z.string().nullable().describe("Cargo(s), quando aplicável"),
    examDate: z.string().nullable().describe("Data de aplicação da prova objetiva no formato AAAA-MM-DD, só se o documento informar"),
  }),
  subjects: z.array(SubjectSchema),
  criteria: z.array(z.string()).describe("Critérios de aprovação, eliminação e pontuação, citados do edital"),
  stages: z.array(z.object({ name: z.string(), date: z.string().nullable() })),
  references: z.array(z.string()).describe("Bibliografia indicada"),
  legislation: z.array(z.string()).describe("Legislação citada"),
  warnings: z.array(z.string()).describe("Trechos ilegíveis, ambiguidades ou informações incompletas"),
});

export type Analysis = z.infer<typeof AnalysisSchema>;
export type Subject = z.infer<typeof SubjectSchema>;
export type Topic = z.infer<typeof TopicSchema>;

/** Árvore usada após a análise: rascunho revisável pelo usuário (IA ou regras produzem o mesmo formato). */
export type DraftNode = {
  title: string;
  page: number | null;
  excerpt: string | null;
  flags: string[];
  weight?: number | null;
  questionCount?: number | null;
  children: DraftNode[];
};

export type Draft = Omit<Analysis, "subjects"> & { subjects: DraftNode[] };

export const TITLE_MAX = 2000;

export const DraftNodeSchema: z.ZodType<DraftNode> = z.lazy(() =>
  z.object({
    // Editais reais têm assuntos longos (ex.: lista de capítulos de uma lei); acima disso é um bloco de texto que precisa ser dividido.
    title: z.string().trim().min(1, "Há um item sem nome.").max(TITLE_MAX, `Um item passa de ${TITLE_MAX} caracteres.`),
    page: z.number().int().nullable(),
    excerpt: z
      .string()
      .nullable()
      .transform((s) => s && s.slice(0, 2000)), // trecho de referência, não editável: corta em vez de impedir a confirmação
    flags: z.array(z.string().max(80)).max(10),
    weight: z.number().min(0).max(100).nullable().optional(),
    questionCount: z.number().int().min(0).max(1000).nullable().optional(),
    children: z.array(DraftNodeSchema).max(300),
  }),
);

export const FLAG_LABEL: Record<string, string> = {
  not_in_text: "Não localizado no texto extraído — confira no edital",
  no_page: "Página não identificada",
  heuristic: "Extraído por regras — revise",
  no_weight: "Peso/nº de questões não identificado",
  ocr: "Texto obtido por OCR — pode conter erros",
  added_by_user: "Adicionado manualmente",
};
