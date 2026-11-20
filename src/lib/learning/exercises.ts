import type { QuestionOutT } from "../ai/agents";
import { normalize } from "../text";
import { PORTUGUESE } from "./portuguese";
import { QUIZZES } from "./quizzes";
import { DIREITO } from "./quizzes-direito";
import { GESTAO } from "./quizzes-gestao";

/**
 * Exercícios de matemática e raciocínio lógico com valores sorteados.
 * O gabarito é calculado (não copiado de lugar nenhum) e a resolução mostra a conta passo a passo.
 * Os distratores são erros típicos (operação trocada, juros simples × compostos etc.), não números aleatórios.
 */
export type Rng = () => number;
type Ex = { stem: string; answer: string; wrong: string[]; steps: string; concept: string; difficulty: number; note?: (option: string) => string };
/** `subject`, quando presente, restringe à disciplina (ex.: "princípios fundamentais" só em Direito Constitucional). */
export type ExerciseKind = { id: string; title: string; match: RegExp; subject?: RegExp; method: string; make: (r: Rng) => Ex };

export function rng(seed: number): Rng {
  // mulberry32: determinístico para testes, variado em produção (semente = horário)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(r: Rng, xs: T[]) => xs[Math.floor(r() * xs.length)];
const num = (x: number, d = 2) => x.toLocaleString("pt-BR", { maximumFractionDigits: d });
const brl = (x: number) => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));

const MATH: ExerciseKind[] = [
  {
    id: "porcentagem",
    title: "Porcentagem",
    match: /porcent|percentu/,
    method: "x% de V = (x/100) × V. Aumento de x%: multiplique por (1 + x/100). Desconto de x%: multiplique por (1 − x/100). Aumentos e descontos sucessivos se multiplicam, não se somam.",
    make: (r) => {
      const v = int(r, 4, 40) * 50, a = pick(r, [10, 20, 25, 30, 40]), d = pick(r, [10, 20, 25]);
      const final = v * (1 + a / 100) * (1 - d / 100);
      return {
        stem: `Um produto custava ${brl(v)}. Sofreu aumento de ${a}% e, depois, desconto de ${d}% sobre o novo preço. Qual o preço final?`,
        answer: brl(final),
        wrong: [brl(v * (1 + (a - d) / 100)), brl(v * (1 + a / 100)), brl(v * (1 - d / 100)), brl(final + v * 0.05)],
        steps: `Após o aumento: ${brl(v)} × ${num(1 + a / 100)} = ${brl(v * (1 + a / 100))}. Após o desconto: × ${num(1 - d / 100)} = ${brl(final)}. Erro comum: fazer ${a}% − ${d}% = ${a - d}% sobre o preço inicial.`,
        concept: "aumentos e descontos sucessivos",
        difficulty: 2,
      };
    },
  },
  {
    id: "regra3",
    title: "Regra de três",
    match: /regra de tres|grandezas.*proporc|proporcionalidade/,
    method: "Monte a tabela das grandezas. Se elas são inversamente proporcionais (mais trabalhadores → menos dias), inverta a razão antes de multiplicar em cruz.",
    make: (r) => {
      const w1 = int(r, 2, 8), d1 = int(r, 2, 6) * 6, k = w1 * d1;
      const w2 = [...Array(20).keys()].map((i) => i + 2).filter((w) => w !== w1 && k % w === 0);
      const w = pick(r, w2.length ? w2 : [w1 * 2]);
      const d2 = k / w;
      return {
        stem: `${w1} pedreiros fazem uma obra em ${d1} dias. Trabalhando no mesmo ritmo, em quantos dias ${w} pedreiros fazem a mesma obra?`,
        answer: `${num(d2)} dias`,
        wrong: [`${num((d1 * w) / w1)} dias`, `${num(d2 + 2)} dias`, `${num(Math.max(1, d2 - 1))} dias`, `${num(d1 + (w1 - w))} dias`].filter((x) => x !== `${num(d2)} dias`),
        steps: `Mais pedreiros → menos dias: grandezas inversamente proporcionais. ${w1} × ${d1} = ${w} × x ⇒ x = ${k} ÷ ${w} = ${num(d2)} dias. Erro comum: regra de três direta, que daria ${num((d1 * w) / w1)}.`,
        concept: "regra de três inversa",
        difficulty: 2,
      };
    },
  },
  {
    id: "juros-simples",
    title: "Juros simples",
    match: /juros simples|juros\b(?!.*compost)/,
    method: "J = C × i × t (taxa e tempo na mesma unidade). Montante M = C + J.",
    make: (r) => {
      const c = int(r, 2, 30) * 500, i = int(r, 1, 5), t = int(r, 2, 12);
      const j = (c * i * t) / 100;
      return {
        stem: `Um capital de ${brl(c)} foi aplicado a juros simples de ${i}% ao mês durante ${t} meses. Qual o montante ao final?`,
        answer: brl(c + j),
        wrong: [brl(j), brl(c * (1 + i / 100) ** t), brl(c + j / t), brl(c + j + (c * i) / 100)],
        steps: `J = ${brl(c)} × ${i}/100 × ${t} = ${brl(j)}. M = C + J = ${brl(c)} + ${brl(j)} = ${brl(c + j)}.`,
        concept: "montante a juros simples",
        difficulty: 2,
      };
    },
  },
  {
    id: "juros-compostos",
    title: "Juros compostos",
    match: /juros.*compost|capitaliza/,
    method: "M = C × (1 + i)^t. Diferente dos juros simples, os juros de cada período entram no cálculo do período seguinte.",
    make: (r) => {
      const c = int(r, 2, 20) * 1000, i = pick(r, [2, 5, 10, 20]), t = int(r, 2, 3);
      const m = c * (1 + i / 100) ** t;
      return {
        stem: `Aplicam-se ${brl(c)} a juros compostos de ${i}% ao mês. Qual o montante após ${t} meses?`,
        answer: brl(m),
        wrong: [brl(c * (1 + (i * t) / 100)), brl(m - c), brl(c * (1 + i / 100) ** (t + 1)), brl(c * (i / 100) ** t + c)],
        steps: `M = ${brl(c)} × (1 + ${num(i / 100)})^${t} = ${brl(c)} × ${num((1 + i / 100) ** t, 4)} = ${brl(m)}. A juros simples daria ${brl(c * (1 + (i * t) / 100))}, valor menor.`,
        concept: "montante a juros compostos",
        difficulty: 3,
      };
    },
  },
  {
    id: "equacao1",
    title: "Equação do 1º grau",
    match: /equac|\b1 o? ?grau|primeiro grau/,
    method: "Isole a incógnita: passe os termos com x para um lado e os números para o outro, trocando o sinal ao mudar de lado; divida pelo coeficiente de x.",
    make: (r) => {
      const x = int(r, -9, 12), a = int(r, 2, 7), c = int(r, 1, a - 1), b = int(r, -15, 15);
      const d = a * x + b - c * x;
      const sg = (n: number) => (n < 0 ? `− ${-n}` : `+ ${n}`);
      return {
        stem: `Resolva: ${a}x ${sg(b)} = ${c}x ${sg(d)}. O valor de x é:`,
        answer: num(x),
        wrong: [num(-x || 1), num((d + b) / (a - c)), num(x + 1), num((d - b) / (a + c))],
        steps: `${a}x − ${c}x = ${d} ${sg(-b)} ⇒ ${a - c}x = ${d - b} ⇒ x = ${d - b} ÷ ${a - c} = ${num(x)}.`,
        concept: "isolar a incógnita",
        difficulty: 1,
      };
    },
  },
  {
    id: "mmc-mdc",
    title: "MMC e MDC",
    match: /\bmmc\b|\bmdc\b|multiplo|divisor/,
    method: "MMC: menor número múltiplo de todos (fenômenos que se repetem e coincidem). MDC: maior número que divide todos (dividir em partes iguais do maior tamanho possível). MMC(a,b) × MDC(a,b) = a × b.",
    make: (r) => {
      const a = pick(r, [6, 8, 10, 12, 15, 18, 20]), b = pick(r, [9, 14, 16, 24, 25, 30].filter((x) => x !== a));
      const l = (a * b) / gcd(a, b);
      return {
        stem: `Dois ônibus saem juntos do terminal às 6h. Um parte a cada ${a} minutos e o outro a cada ${b} minutos. Depois de quantos minutos eles voltam a sair juntos pela primeira vez?`,
        answer: `${l} minutos`,
        wrong: [`${a * b} minutos`, `${gcd(a, b)} minutos`, `${a + b} minutos`, `${l + Math.min(a, b)} minutos`].filter((x) => x !== `${l} minutos`),
        steps: `Encontros se repetem no MMC(${a}, ${b}). MDC = ${gcd(a, b)}, então MMC = ${a} × ${b} ÷ ${gcd(a, b)} = ${l} minutos.`,
        concept: "MMC em problemas de coincidência",
        difficulty: 2,
      };
    },
  },
  {
    id: "media",
    title: "Média aritmética",
    match: /\bmedias?\b|estatistic/,
    method: "Média = soma dos valores ÷ quantidade. Para incluir um novo valor e atingir uma média, a nova soma deve ser (nova média × nova quantidade).",
    make: (r) => {
      const n = int(r, 3, 6), m = int(r, 5, 8), target = m + 1;
      const sum = n * m, need = target * (n + 1) - sum;
      return {
        stem: `Um candidato fez ${n} simulados com média ${m}. Que nota precisa tirar no próximo para que a média dos ${n + 1} suba para ${target}?`,
        answer: num(need),
        wrong: [num(target), num(need - 1), num(target + 1), num(need + 2)].filter((x) => x !== num(need)),
        steps: `Soma atual = ${n} × ${m} = ${sum}. Soma necessária = ${n + 1} × ${target} = ${target * (n + 1)}. Nota = ${target * (n + 1)} − ${sum} = ${num(need)}.`,
        concept: "média aritmética",
        difficulty: 2,
      };
    },
  },
  {
    id: "probabilidade",
    title: "Probabilidade",
    match: /probabilidad/,
    method: "P = casos favoráveis ÷ casos possíveis. Sem reposição, o total diminui a cada retirada; eventos sucessivos se multiplicam.",
    make: (r) => {
      const a = int(r, 2, 6), b = int(r, 3, 8), t = a + b;
      const g = gcd(a * (a - 1), t * (t - 1));
      const ans = `${(a * (a - 1)) / g}/${(t * (t - 1)) / g}`;
      const simp = (x: number, y: number) => `${x / gcd(x, y)}/${y / gcd(x, y)}`;
      return {
        stem: `Uma urna tem ${a} bolas azuis e ${b} vermelhas. Retiram-se duas bolas, sem reposição. Qual a probabilidade de ambas serem azuis?`,
        answer: ans,
        wrong: [simp(a * a, t * t), simp(a, t), simp(a - 1, t - 1), simp(a * (a - 1), t * t)].filter((x) => x !== ans),
        steps: `1ª azul: ${a}/${t}. 2ª azul (sobram ${a - 1} azuis em ${t - 1}): ${a - 1}/${t - 1}. P = ${a}/${t} × ${a - 1}/${t - 1} = ${ans}.`,
        concept: "probabilidade sem reposição",
        difficulty: 3,
      };
    },
  },
  {
    id: "combinatoria",
    title: "Análise combinatória",
    match: /combinat|permuta|arranjo|contagem/,
    method: "Se a ordem importa (cargos diferentes), use arranjo: A(n,p) = n!/(n−p)!. Se a ordem não importa (comissão), use combinação: C(n,p) = n!/(p!(n−p)!).",
    make: (r) => {
      const n = int(r, 5, 10), p = int(r, 2, 3), ordered = r() < 0.5;
      const A = fact(n) / fact(n - p), C = A / fact(p);
      return {
        stem: ordered
          ? `De ${n} servidores, serão escolhidos ${p} para os cargos de ${p === 2 ? "chefe e subchefe" : "chefe, subchefe e secretário"}. Quantas escolhas são possíveis?`
          : `De ${n} servidores, será formada uma comissão de ${p} membros, sem cargos. Quantas comissões são possíveis?`,
        answer: num(ordered ? A : C),
        wrong: [num(ordered ? C : A), num(n * p), num(n ** p), num(fact(n) / fact(p))].filter((x) => x !== num(ordered ? A : C)),
        steps: ordered
          ? `Cargos distintos: a ordem importa. A(${n},${p}) = ${n}!/${n - p}! = ${num(A)}.`
          : `Comissão sem cargos: a ordem não importa. C(${n},${p}) = ${n}!/(${p}!·${n - p}!) = ${num(C)}.`,
        concept: ordered ? "arranjo" : "combinação",
        difficulty: 3,
      };
    },
  },
  {
    id: "pa",
    title: "Progressão aritmética",
    match: /progress/,
    method: "Termo geral da PA: aₙ = a₁ + (n − 1)·r. Soma dos n primeiros termos: Sₙ = (a₁ + aₙ)·n/2.",
    make: (r) => {
      const a1 = int(r, 1, 15), d = int(r, 2, 9), n = int(r, 8, 30);
      const an = a1 + (n - 1) * d;
      return {
        stem: `Em uma PA, o primeiro termo é ${a1} e a razão é ${d}. Qual é o ${n}º termo?`,
        answer: num(an),
        wrong: [num(a1 + n * d), num(a1 * n * d), num(an - d), num(n * d)].filter((x) => x !== num(an)),
        steps: `a${n} = ${a1} + (${n} − 1) × ${d} = ${a1} + ${(n - 1) * d} = ${num(an)}. Erro comum: usar n em vez de n − 1.`,
        concept: "termo geral da PA",
        difficulty: 2,
      };
    },
  },
  {
    id: "logica",
    title: "Lógica proposicional",
    match: /logic|proposic|conectiv|tabela.verdade|equivalenc|negac/,
    method: "Condicional (p → q) só é falsa quando p é V e q é F. Negação de \"se p, então q\" é \"p e não q\". Negação de \"p e q\" é \"não p ou não q\"; de \"p ou q\" é \"não p e não q\".",
    make: (r) => {
      const ps = [
        ["chove", "a rua fica molhada"],
        ["estudo", "sou aprovado"],
        ["o servidor atrasa", "perde o ponto"],
        ["a proposta é aprovada", "o contrato é assinado"],
      ];
      const [p, q] = pick(r, ps);
      return {
        stem: `Qual é a negação lógica de "Se ${p}, então ${q}"?`,
        answer: `${cap(p)} e não ${q}.`,
        wrong: [`Se não ${p}, então não ${q}.`, `Se ${q}, então ${p}.`, `Não ${p} ou ${q}.`, `Se ${p}, então não ${q}.`],
        steps: `"Se p, então q" equivale a "não p ou q". Negando (De Morgan): "p e não q". A condicional só é falsa quando o antecedente acontece e o consequente não.`,
        concept: "negação da condicional",
        difficulty: 2,
      };
    },
  },
];
export const EXERCISES: ExerciseKind[] = [...MATH, ...PORTUGUESE, ...QUIZZES, ...DIREITO, ...GESTAO];

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Tipos de exercício que correspondem ao título do assunto do edital. Assunto não reconhecido: nenhum (não inventamos correspondência). */
export function exercisesFor(topic: string, subject = ""): ExerciseKind[] {
  const t = normalize(topic);
  const s = normalize(subject);
  return EXERCISES.filter((e) => e.match.test(t) && (!e.subject || e.subject.test(s)));
}

/** Gera n exercícios de múltipla escolha (4 ou 5 alternativas, uma única correta, resolução comentada). */
export function makeExercises(kinds: ExerciseKind[], n: number, seed = Date.now()): QuestionOutT[] {
  const r = rng(seed);
  const out: QuestionOutT[] = [];
  for (let i = 0; i < n * 10 && out.length < n && kinds.length; i++) {
    const k = kinds[i % kinds.length];
    const e = k.make(r);
    const wrong = [...new Set(e.wrong)].filter((w) => w !== e.answer).slice(0, 4);
    if (wrong.length < 3 || out.some((o) => o.stem === e.stem && o.options.includes(e.answer))) continue;
    const pos = int(r, 0, wrong.length);
    const options = [...wrong.slice(0, pos), e.answer, ...wrong.slice(pos)];
    out.push({
      kind: "mcq",
      stem: e.stem,
      options,
      answer: String(pos),
      explanation: `${e.steps}\nResposta: ${e.answer}\nMétodo (${k.title}): ${k.method}`,
      optionExplanations: options.map((o) => e.note?.(o) ?? (o === e.answer ? "Resultado correto da conta." : "Resultado de um erro comum de cálculo ou de interpretação.")),
      concept: e.concept,
      difficulty: e.difficulty,
    });
  }
  return out;
}
