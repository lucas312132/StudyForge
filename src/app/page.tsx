import Link from "next/link";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui";
import { getUser } from "@/lib/auth";

const CYCLE = ["Edital", "Conteúdo", "Aula", "Questões", "Correção", "Revisão", "Evolução"];

const PILLARS = [
  {
    t: "O edital é a fonte da verdade",
    d: "Cada disciplina, assunto e subassunto guarda a página e o trecho original do edital. Nada entra no plano oficial sem correspondência identificável.",
  },
  {
    t: "Memória de longo prazo",
    d: "Repetição espaçada com FSRS estima quando você está prestes a esquecer e agenda a revisão antes disso. Erros viram cartões automaticamente.",
  },
  {
    t: "Lei seca e fontes oficiais",
    d: "Cada assunto é ligado ao texto oficial atualizado da Constituição e das leis, recortado nos artigos que caem. Nada de resumo inventado: você estuda a fonte.",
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

      <section className="py-20 text-center animate-in">
        <p className="mb-4 text-sm text-accent">Aprendizagem adaptativa para provas e concursos</p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Envie o edital. Receba uma jornada de estudo que se ajusta a você.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-muted">
          O StudyForge lê o edital, organiza o conteúdo programático, liga cada assunto à lei seca e a fontes abertas, testa sua memória e reorganiza o plano conforme seu desempenho real.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href="/signup" className="h-10 px-5">
            Começar agora
          </LinkButton>
          <LinkButton href="/login" variant="secondary" className="h-10 px-5">
            Já tenho conta
          </LinkButton>
        </div>
      </section>

      <section className="mb-20 flex flex-wrap items-center justify-center gap-2 text-sm">
        {CYCLE.map((c, i) => (
          <span key={c} className="flex items-center gap-2">
            <span className="rounded-full border bg-surface px-3 py-1">{c}</span>
            {i < CYCLE.length - 1 && <span className="text-muted">→</span>}
          </span>
        ))}
      </section>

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
