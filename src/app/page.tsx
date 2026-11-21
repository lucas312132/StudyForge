import Link from "next/link";
import type { CSSProperties } from "react";
import { Logo } from "@/components/logo";
import { PlayWhenVisible } from "@/components/play-when-visible";
import { VerticalizeDemo } from "@/components/verticalize-demo";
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
        <VerticalizeDemo className="mb-14" />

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
