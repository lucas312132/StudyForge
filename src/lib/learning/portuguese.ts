import type { ExerciseKind } from "./exercises";

/**
 * Exercícios de Língua Portuguesa escritos pela plataforma (conteúdo original, norma-padrão e Acordo Ortográfico de 1990).
 * Cada item tem uma única alternativa correta e a regra que a justifica. Itens com divergência entre gramáticos ficam de fora.
 */
type Rng = () => number;
const pickIdx = (r: Rng, n: number) => Math.floor(r() * n);

/** Lacuna com alternativas fixas: todas as erradas são erradas por concordância/regência, não por tempo verbal ou estilo. */
type Fill = { s: string; ok: string; bad: string[]; rule: string };
/** Par grafia correta × erro comum. */
type Pair = { ok: string; bad: string; rule: string };

function fillKind(id: string, title: string, match: RegExp, method: string, concept: string, items: Fill[]): ExerciseKind {
  return {
    id,
    title,
    match,
    method,
    make: (r) => {
      const it = items[pickIdx(r, items.length)];
      return {
        stem: `Complete conforme a norma-padrão: ${it.s}`,
        answer: it.ok,
        wrong: it.bad,
        steps: `${it.s.replace("___", it.ok)} — ${it.rule}`,
        concept,
        difficulty: 2,
        note: (o: string) => (o === it.ok ? it.rule : "Não atende à regra da norma-padrão aplicada a esta frase."),
      };
    },
  };
}

function pairKind(id: string, title: string, match: RegExp, method: string, concept: string, pairs: Pair[]): ExerciseKind {
  return {
    id,
    title,
    match,
    method,
    make: (r) => {
      const idx = [...pairs.keys()].sort(() => r() - 0.5).slice(0, 5);
      const [right, ...others] = idx.map((i) => pairs[i]);
      return {
        stem: `Assinale a alternativa em que a palavra está escrita corretamente (${title.toLowerCase()}).`,
        answer: right.ok,
        wrong: others.map((o) => o.bad),
        steps: `"${right.ok}": ${right.rule}\nNas demais, o correto seria: ${others.map((o) => `${o.ok} (não "${o.bad}")`).join("; ")}.`,
        concept,
        difficulty: 2,
        note: (o: string) => {
          if (o === right.ok) return right.rule;
          const p = others.find((x) => x.bad === o);
          return p ? `Errado. O correto é "${p.ok}": ${p.rule}` : "Grafia incorreta.";
        },
      };
    },
  };
}

export const CRASE: Fill[] = [
  { s: "Entreguei o relatório ___ diretora.", ok: "à", bad: ["a", "ao", "há"], rule: "Quem entrega, entrega a alguém (preposição a) + artigo a de \"a diretora\" = à." },
  { s: "Entreguei o relatório ___ diretor.", ok: "ao", bad: ["à", "a", "há"], rule: "Preposição a + artigo masculino o = ao. Não há crase antes de palavra masculina." },
  { s: "Ele começou ___ estudar cedo.", ok: "a", bad: ["à", "ao", "há"], rule: "Não há crase antes de verbo: verbo não admite artigo." },
  { s: "Fiz o pagamento ___ vista.", ok: "à", bad: ["a", "ao", "há"], rule: "Locução adverbial com palavra feminina (à vista, às pressas, à noite) leva crase." },
  { s: "A reunião começa ___ duas horas.", ok: "às", bad: ["as", "a", "há"], rule: "Indicação de hora exata leva crase: às duas horas." },
  { s: "Moro nesta cidade ___ dez anos.", ok: "há", bad: ["a", "à", "às"], rule: "Tempo já decorrido usa o verbo haver: há dez anos (= faz dez anos)." },
  { s: "O prazo termina daqui ___ três dias.", ok: "a", bad: ["há", "à", "às"], rule: "Tempo futuro ou distância usa a preposição a, sem crase: daqui a três dias." },
  { s: "Refiro-me ___ servidoras recém-nomeadas.", ok: "às", bad: ["as", "a", "aos"], rule: "Quem se refere, refere-se a algo (preposição) + artigo as = às." },
  { s: "Todos assistiram ___ palestra.", ok: "à", bad: ["a", "ao", "há"], rule: "Assistir, no sentido de ver, exige a preposição a: assistir à palestra." },
  { s: "Encaminhe o pedido ___ Vossa Senhoria.", ok: "a", bad: ["à", "ao", "há"], rule: "Pronomes de tratamento (exceto senhora, senhorita e dona) não admitem artigo: sem crase." },
  { s: "No feriado, vou ___ Bahia.", ok: "à", bad: ["a", "ao", "há"], rule: "Teste da volta: \"volto da Bahia\" (da = de + a) indica artigo, logo há crase." },
  { s: "No feriado, vou ___ Curitiba.", ok: "a", bad: ["à", "ao", "há"], rule: "Teste da volta: \"volto de Curitiba\" (sem artigo), logo não há crase." },
  { s: "Ela chegou ___ uma conclusão.", ok: "a", bad: ["à", "ao", "há"], rule: "Não há crase antes de artigo indefinido (uma)." },
  { s: "Os candidatos ficaram frente ___ frente.", ok: "a", bad: ["à", "ao", "há"], rule: "Não há crase entre palavras repetidas (frente a frente, cara a cara, dia a dia)." },
  { s: "Obedeça ___ normas do edital.", ok: "às", bad: ["as", "a", "aos"], rule: "Obedecer exige a preposição a + artigo as de \"as normas\" = às." },
  { s: "Comprei o equipamento ___ prazo.", ok: "a", bad: ["à", "ao", "há"], rule: "\"Prazo\" é masculino: não há crase (compare com \"à vista\")." },
  { s: "Escreveu o bilhete ___ lápis.", ok: "a", bad: ["à", "ao", "há"], rule: "Locução com palavra masculina (a lápis, a pé, a cavalo) não leva crase." },
  { s: "O servidor fez referência ___ portaria anterior.", ok: "à", bad: ["a", "ao", "há"], rule: "Fazer referência a algo (preposição) + artigo a de \"a portaria\" = à." },
];

export const CONCORDANCIA: Fill[] = [
  { s: "___ muitos candidatos na sala.", ok: "Havia", bad: ["Haviam", "Houveram", "Existia"], rule: "Haver no sentido de existir é impessoal e fica no singular. (Existir concordaria: existiam.)" },
  { s: "___ dez anos que ele trabalha aqui.", ok: "Faz", bad: ["Fazem", "Fizeram", "Faziam"], rule: "Fazer indicando tempo decorrido é impessoal e fica no singular." },
  { s: "___ dois dias para a prova.", ok: "Faltam", bad: ["Falta", "Faltou", "Faltará"], rule: "O sujeito é \"dois dias\" (plural), mesmo vindo depois do verbo." },
  { s: "___ casas na região central.", ok: "Vendem-se", bad: ["Vende-se", "Vendeu-se", "Vendia-se"], rule: "Voz passiva sintética: \"casas são vendidas\". O verbo concorda com o sujeito (casas)." },
  { s: "___ de técnicos qualificados.", ok: "Precisa-se", bad: ["Precisam-se", "Precisaram-se", "Precisavam-se"], rule: "Verbo com preposição (precisar de) + se: índice de indeterminação do sujeito, verbo no singular." },
  { s: "___ três horas no relógio da igreja.", ok: "Bateram", bad: ["Bateu", "Bate", "Batia"], rule: "Com dar, bater e soar indicando horas, o verbo concorda com o número de horas." },
  { s: "Fui eu que ___ o relatório.", ok: "fiz", bad: ["fez", "fizeram", "faz"], rule: "Com \"que\", o verbo concorda com o antecedente do pronome: eu fiz." },
  { s: "Tu e eu ___ ao evento amanhã.", ok: "iremos", bad: ["irão", "irá", "irás"], rule: "Sujeito com 1ª pessoa (eu) leva o verbo à 1ª pessoa do plural." },
  { s: "Seguem ___ as fotos do local.", ok: "anexas", bad: ["anexo", "anexos", "anexa"], rule: "\"Anexo\" é adjetivo e concorda com o substantivo: fotos anexas." },
  { s: "Ela ficou ___ preocupada com o resultado.", ok: "meio", bad: ["meia", "meias", "meios"], rule: "\"Meio\" como advérbio (= um pouco) é invariável." },
  { s: "\"Muito ___\", disse a candidata ao examinador.", ok: "obrigada", bad: ["obrigado", "obrigados", "obrigadas"], rule: "\"Obrigado\" concorda com quem agradece: a candidata diz \"obrigada\"." },
  { s: "Elas ___ organizaram a cerimônia.", ok: "mesmas", bad: ["mesmo", "mesma", "mesmos"], rule: "\"Mesmo\" com sentido de \"próprio\" concorda com o substantivo/pronome: elas mesmas." },
];

export const ACENTUACAO: Pair[] = [
  { ok: "ideia", bad: "idéia", rule: "Pelo Acordo de 1990, ditongos abertos éi e ói em paroxítonas perdem o acento (ideia, assembleia)." },
  { ok: "heroico", bad: "heróico", rule: "Ditongo aberto ói em paroxítona não é mais acentuado (heroico, jiboia)." },
  { ok: "voo", bad: "vôo", rule: "O acento circunflexo do hiato oo caiu com o Acordo de 1990 (voo, enjoo)." },
  { ok: "leem", bad: "lêem", rule: "Formas verbais com ee perderam o circunflexo (leem, creem, veem)." },
  { ok: "saúde", bad: "saude", rule: "U tônico em hiato, sozinho na sílaba, é acentuado: sa-ú-de." },
  { ok: "juíza", bad: "juiza", rule: "I tônico em hiato, sozinho na sílaba, é acentuado: ju-í-za." },
  { ok: "juiz", bad: "juíz", rule: "I tônico em hiato seguido de z na mesma sílaba não é acentuado: ju-iz." },
  { ok: "raiz", bad: "raíz", rule: "I tônico em hiato seguido de z na mesma sílaba não é acentuado: ra-iz (mas raízes)." },
  { ok: "órgão", bad: "orgão", rule: "Paroxítona terminada em ão leva acento: ór-gão." },
  { ok: "caráter", bad: "carater", rule: "Paroxítona terminada em r leva acento: ca-rá-ter." },
  { ok: "item", bad: "ítem", rule: "Paroxítonas terminadas em em/ens não são acentuadas (item, itens, hifens)." },
  { ok: "itens", bad: "ítens", rule: "Paroxítonas terminadas em ens não são acentuadas." },
  { ok: "hífen", bad: "hifen", rule: "Paroxítona terminada em n leva acento: hí-fen (mas hifens, sem acento)." },
  { ok: "rubrica", bad: "rúbrica", rule: "É paroxítona (ru-BRI-ca) terminada em a: não leva acento." },
  { ok: "gratuito", bad: "gratuíto", rule: "A sílaba tônica é TUI (ditongo), não há hiato: gra-tui-to, sem acento." },
  { ok: "também", bad: "tambem", rule: "Oxítona terminada em em leva acento: tam-bém." },
  { ok: "fácil", bad: "facil", rule: "Paroxítona terminada em l leva acento: fá-cil." },
];

export const ORTOGRAFIA: Pair[] = [
  { ok: "exceção", bad: "excessão", rule: "Vem de exceto: escreve-se com ç." },
  { ok: "privilégio", bad: "previlégio", rule: "Grafa-se pri-vi-lé-gio (do latim privilegium)." },
  { ok: "paralisar", bad: "paralizar", rule: "Vem de paralisia (com s): paralisar, paralisação." },
  { ok: "análise", bad: "análize", rule: "Vem do grego analysis: com s (analisar, análise)." },
  { ok: "pesquisa", bad: "pesquiza", rule: "Com s: pesquisa, pesquisar." },
  { ok: "obsessão", bad: "obseção", rule: "Grafa-se com ss: obsessão (de obsesso)." },
  { ok: "ascensão", bad: "acensão", rule: "Família de ascender: grafa-se com sc." },
  { ok: "beneficente", bad: "beneficiente", rule: "Não há i depois do c: be-ne-fi-cen-te." },
  { ok: "empecilho", bad: "impecilho", rule: "Começa com em: empecilho." },
  { ok: "cabeleireiro", bad: "cabelereiro", rule: "Deriva de cabeleira + eiro: cabeleireiro." },
  { ok: "prazeroso", bad: "prazeiroso", rule: "Deriva de prazer + oso: prazeroso, sem i." },
  { ok: "reivindicar", bad: "reinvindicar", rule: "Grafa-se rei-vin-di-car (não há n depois de rei)." },
  { ok: "xícara", bad: "chícara", rule: "Com x: xícara." },
  { ok: "enchente", bad: "enxente", rule: "Deriva de encher (com ch): enchente." },
  { ok: "mexer", bad: "mecher", rule: "Com x: mexer, mexerica." },
  { ok: "ansioso", bad: "anscioso", rule: "Deriva de ânsia (com s): ansioso." },
  { ok: "cansaço", bad: "cansasso", rule: "Sufixo -aço com ç: cansaço." },
  { ok: "excesso", bad: "exceço", rule: "Família de exceder: excesso, com ss." },
];

export const PORTUGUESE: ExerciseKind[] = [
  fillKind(
    "crase",
    "Crase",
    /crase|acento grave/,
    "Há crase quando se juntam a preposição a (exigida por um termo) e o artigo a (de palavra feminina). Testes práticos: troque a palavra feminina por uma masculina — se virar \"ao\", há crase; com lugares, use o teste da volta (\"volto da\" = crase; \"volto de\" = sem crase). Nunca há crase antes de verbo, de palavra masculina, de artigo indefinido nem entre palavras repetidas.",
    "acento indicativo de crase",
    CRASE,
  ),
  fillKind(
    "concordancia",
    "Concordância verbal e nominal",
    /concordanc/,
    "O verbo concorda com o sujeito em número e pessoa, mesmo quando o sujeito vem depois. Haver (= existir) e fazer (tempo) são impessoais: ficam no singular. Na voz passiva com se, o verbo concorda com o sujeito paciente (vendem-se casas); com verbo + preposição, o se indetermina o sujeito e o verbo fica no singular (precisa-se de). Adjetivos concordam com o substantivo; advérbios (meio = um pouco) não variam.",
    "concordância",
    CONCORDANCIA,
  ),
  pairKind(
    "acentuacao",
    "Acentuação gráfica",
    /acentuac|acento grafico|acentos? graficos?/,
    "Oxítonas: acentue as terminadas em a(s), e(s), o(s), em, ens. Paroxítonas: acentue as terminadas em l, n, r, x, ps, ã(s), ão(s), i(s), us, um, uns, om, ons e ditongo; não acentue as terminadas em em/ens. Proparoxítonas: todas. Acordo de 1990: caem o acento dos ditongos abertos éi/ói em paroxítonas (ideia, heroico) e o circunflexo de êe/ôo (leem, voo).",
    "regras de acentuação",
    ACENTUACAO,
  ),
  pairKind(
    "ortografia",
    "Ortografia",
    /ortografi/,
    "Na dúvida, procure a palavra primitiva da família: a grafia se mantém (paralisia → paralisar; exceto → exceção; encher → enchente). Confira sempre no VOLP (Vocabulário Ortográfico da Língua Portuguesa, da Academia Brasileira de Letras).",
    "grafia oficial",
    ORTOGRAFIA,
  ),
];
