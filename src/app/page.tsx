import Link from "next/link";
import { Logo } from "@/components/logo";
import { LinkButton } from "@/components/ui";
import { getUser } from "@/lib/auth";

const CYCLE = ["Edital", "Conteúdo", "Aula", "Questões", "Correção", "Revisão", "Evolução"];

const PILLARS = [
  {
    t: "Raio-X da aprovação",
    d: "Sua nota projetada contra a nota de corte do edital, disciplina por disciplina, e os pontos mais baratos para subir. Na Cebraspe, com a regra de um erro anula um acerto.",
  },
  {
    t: "Provas anteriores de verdade",
    d: "Envie a prova e o gabarito oficial: cada item vira questão marcada como prova oficial, com fonte. Refaça a prova inteira cronometrada e compare com seu desempenho no resto.",
  },
  {
    t: "Caderno de erros",
    d: "Tudo o que você errou e ainda não acertou, com a resposta certa e a explicação. Refaça só os erros ou imprima para ler na véspera.",
  },
  {
    t: "O edital é a fonte da verdade",
    d: "Cada disciplina, assunto e subassunto guarda a página e o trecho original do edital. Nada entra no plano oficial sem correspondência identificável.",
  },
  {
    t: "Memória de longo prazo",
    d: "Repetição espaçada (FSRS) agenda a revisão antes de você esquecer. Perto da prova, a sessão entra em reta final: só revisão, erros e provas anteriores.",
  },
  {
    t: "Sem questão inventada",
    d: "Questão gerada pela plataforma nunca aparece como oficial, e toda fonte citada é verificável. Lei seca recortada nos artigos que caem.",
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
        <p className="mb-4 text-sm text-accent">Para concursos públicos</p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Saiba quanto falta para passar. E estude exatamente isso.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-muted">
          Envie o edital: o StudyForge monta o plano, mede sua nota projetada contra a nota de corte e cada sessão de estudo ataca o que mais pesa na sua aprovação.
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
