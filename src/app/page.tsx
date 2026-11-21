import Link from "next/link";
import type { CSSProperties } from "react";
import { Logo } from "@/components/logo";
import { PlayWhenVisible } from "@/components/play-when-visible";
import { LinkButton } from "@/components/ui";
import { getUser } from "@/lib/auth";

const CYCLE = ["PDF do edital", "Edital verticalizado", "Você confere", "Plano de estudo", "Revisões"];

const PILLARS = [
  {
    t: "Do PDF ao edital verticalizado",
    d: "Disciplinas, assuntos e subassuntos em lista, com peso e número de questões quando o edital informa. Acabou a tarde montando planilha.",
  },
  {
    t: "Tudo com a página do edital",
    d: "Cada assunto guarda a página e o trecho original. Você revisa a estrutura e confirma antes de ela virar plano.",
  },
  {
    t: "Saiu retificação?",
    d: "Envie a nova versão. Os assuntos removidos ficam registrados e o seu histórico de estudo continua.",
  },
  {
    t: "Status de cada assunto",
    d: "Não iniciado, em aprendizado, em revisão, dominado ou precisando de reforço, com o domínio de cada disciplina.",
  },
  {
    t: "Plano e revisões",
    d: "O plano respeita sua rotina e a data da prova. A repetição espaçada (FSRS) agenda cada revisão antes de você esquecer.",
  },
  {
    t: "Complementa onde você já estuda",
    d: "Continue fazendo questões na sua plataforma. Aqui ficam a organização do edital, o plano e a lei seca de fontes oficiais.",
  },
];

// Trecho literal do conteúdo programático de um edital (Língua Portuguesa, p. 28).
const TOPICS = [
  "Ortografia e acentuação.",
  "Emprego do sinal indicativo de crase.",
  "Compreensão e interpretação de textos de gêneros variados.",
  "Pontuação.",
  "Concordância nominal e concordância verbal.",
  "Regência nominal e regência verbal.",
];

/** O que o produto faz, mostrado: cada assunto é marcado no texto corrido e vira uma linha do edital verticalizado. */
function Verticalize() {
  const i = (n: number) => ({ "--i": n }) as CSSProperties;
  return (
    <section className="mb-14" aria-label="Exemplo de edital verticalizado">
      <div className="grid gap-3 text-left md:grid-cols-[1fr_1fr]">
        <div className="rounded-xl border bg-surface p-5">
          <div className="mb-3 text-xs font-medium text-muted">PDF do edital</div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Anexo II · Conteúdo programático</p>
          <p className="mt-2 text-sm leading-7">
            <span className="font-semibold">LÍNGUA PORTUGUESA:</span>{" "}
            {TOPICS.map((t, n) => (
              <span key={t}>
                <span className="vt-mark px-0.5" style={i(n)}>
                  {t}
                </span>{" "}
              </span>
            ))}
            <span className="text-muted">Vozes do verbo. Correlação de tempos e modos verbais. Coordenação e subordinação…</span>
          </p>
        </div>
        <div className="rounded-xl border bg-surface p-5">
          <div className="mb-3 text-xs font-medium text-muted">Edital verticalizado</div>
          <div className="flex items-baseline justify-between gap-3 border-b pb-2">
            <span className="font-medium">Língua Portuguesa</span>
            <span className="vt-count text-xs tabular-nums text-muted" style={{ "--n": TOPICS.length } as CSSProperties}>
              {TOPICS.length} assuntos
            </span>
          </div>
          <ul className="mt-1">
            {TOPICS.map((t, n) => (
              <li key={t} className="vt-row flex items-center gap-3 border-b border-border/60 py-2 text-sm last:border-0" style={i(n)}>
                <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-[4px] border-[1.5px] border-muted/50" />
                <span className="min-w-0 flex-1">{t.replace(/\.$/, "")}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted">p. 28</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default async function Landing() {
  const user = await getUser();
  return (
    <div className="mx-auto max-w-5xl px-5">
      <header className="flex h-16 items-center justify-between">
        <Logo />
        <nav className="flex items-center gap-2">
          {user ? (
            <LinkButton href="/app">Abrir painel</LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost">
                Entrar
              </LinkButton>
              <LinkButton href="/signup">Criar conta</LinkButton>
            </>
          )}
        </nav>
      </header>

      <section className="pt-20 pb-12 text-center animate-in">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Envie o PDF do edital. Receba o edital verticalizado.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-muted">
          O StudyForge lê o edital do seu concurso e organiza cada disciplina e assunto com peso e página. Você confere, acompanha seu avanço e recebe um plano com revisões até a prova.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href="/signup" className="h-10 px-5">
            Começar grátis
          </LinkButton>
          <LinkButton href="/login" variant="secondary" className="h-10 px-5">
            Já tenho conta
          </LinkButton>
        </div>
      </section>

      <PlayWhenVisible>
        <Verticalize />

        <section className="mb-20 flex flex-wrap items-center justify-center gap-2 text-sm" aria-label="Como funciona">
        {CYCLE.map((c, i) => (
          <span key={c} className="cycle-step flex items-center gap-2" style={{ "--i": i } as CSSProperties}>
            <span className="rounded-full border bg-surface px-3 py-1">{c}</span>
            {i < CYCLE.length - 1 && (
              <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden className="text-muted">
                <path d="M1 5h11M8.5 1.5 12 5 8.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </span>
        ))}
        </section>
      </PlayWhenVisible>

      <section className="mb-24 grid gap-4 md:grid-cols-3">
        {PILLARS.map((p) => (
          <div key={p.t} className="rounded-xl border bg-surface p-6">
            <h2 className="font-medium">{p.t}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{p.d}</p>
          </div>
        ))}
      </section>

      <footer className="flex flex-wrap justify-between gap-2 border-t py-8 text-xs text-muted">
        <span>StudyForge AI</span>
        <Link href="/privacy">Privacidade e LGPD</Link>
      </footer>
    </div>
  );
}
