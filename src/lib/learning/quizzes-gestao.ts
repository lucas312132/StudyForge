import type { ExerciseKind } from "./exercises";
import { quizKind, type Quiz } from "./quizzes";

/**
 * Administração Geral e Pública, Redação Oficial (Manual de Redação da Presidência da República, 3ª ed., 2018),
 * AFO (CF e Lei 4.320/1964) e Contabilidade básica. Conteúdo original, só conceitos consolidados.
 */
const ADMIN = /^(?!.*(financeira|orcament|contab)).*(administracao|gestao)/;
const CONTAB = /contab/;

export const ADM_FUNCOES: Quiz[] = [
  { q: "A função administrativa que define objetivos e decide antecipadamente o que fazer para alcançá-los é o:", ok: "Planejamento", bad: ["Controle", "Direção", "Organização"], rule: "Processo administrativo (PODC): Planejar, Organizar, Dirigir e Controlar." },
  { q: "A função que acompanha os resultados, compara com o planejado e corrige desvios é o:", ok: "Controle", bad: ["Planejamento", "Organização", "Direção"], rule: "Controle mede o desempenho e realimenta o planejamento." },
  { q: "A função que envolve liderança, motivação e comunicação com as pessoas é a:", ok: "Direção", bad: ["Organização", "Controle", "Planejamento"], rule: "Direção (ou liderança) orienta as pessoas para executar o planejado." },
  { q: "A função que distribui tarefas, define a estrutura e aloca recursos é a:", ok: "Organização", bad: ["Direção", "Controle", "Planejamento"], rule: "Organizar é dividir o trabalho, agrupar atividades e definir autoridade e recursos." },
  { q: "O planejamento de longo prazo, que abrange a organização como um todo e é feito pela alta administração, é o:", ok: "Estratégico", bad: ["Tático", "Operacional", "Departamental de curto prazo"], rule: "Estratégico: longo prazo, organização inteira. Tático: médio prazo, áreas/departamentos. Operacional: curto prazo, tarefas." },
  { q: "Na matriz SWOT, \"oportunidades\" e \"ameaças\" referem-se ao:", ok: "Ambiente externo", bad: ["Ambiente interno", "Orçamento da organização", "Desempenho individual"], rule: "Forças e fraquezas são internas; oportunidades e ameaças vêm do ambiente externo." },
];

export const ADM_MOTIVACAO: Quiz[] = [
  { q: "Na pirâmide de Maslow, a necessidade da base (a primeira a ser satisfeita) é a:", ok: "Fisiológica", bad: ["Autorrealização", "Estima", "Social"], rule: "De baixo para cima: fisiológicas, segurança, sociais, estima e autorrealização." },
  { q: "Na pirâmide de Maslow, a necessidade do topo é a de:", ok: "Autorrealização", bad: ["Estima", "Segurança", "Fisiológica"], rule: "Autorrealização é desenvolver todo o próprio potencial." },
  { q: "Para Herzberg, o salário é um fator:", ok: "Higiênico, que evita a insatisfação mas não motiva por si só", bad: ["Motivacional, que gera satisfação duradoura", "Irrelevante para a satisfação", "Exclusivamente de autorrealização"], rule: "Teoria dos dois fatores: higiênicos (salário, condições, supervisão) evitam insatisfação; motivacionais (reconhecimento, responsabilidade, o próprio trabalho) geram satisfação." },
  { q: "Para Herzberg, são fatores motivacionais:", ok: "Reconhecimento, responsabilidade e o conteúdo do próprio trabalho", bad: ["Salário, benefícios e condições físicas", "Políticas da empresa e supervisão", "Segurança no emprego e relação com colegas"], rule: "Fatores motivacionais estão ligados ao conteúdo do cargo; os higiênicos, ao contexto." },
];

export const ADM_PUBLICA_MODELOS: Quiz[] = [
  { q: "O modelo de administração pública em que não há separação entre o patrimônio público e o privado do governante é o:", ok: "Patrimonialista", bad: ["Burocrático", "Gerencial", "Societal"], rule: "Patrimonialismo: Estado como extensão do poder do soberano; nepotismo e corrupção são marcas." },
  { q: "O modelo baseado em impessoalidade, formalismo, hierarquia e profissionalismo, com controle rígido dos procedimentos, é o:", ok: "Burocrático", bad: ["Patrimonialista", "Gerencial", "Carismático"], rule: "Burocracia weberiana: racional-legal, controle a priori dos processos." },
  { q: "O modelo voltado a resultados, com foco no cidadão e controle a posteriori, é o:", ok: "Gerencial", bad: ["Burocrático", "Patrimonialista", "Clientelista"], rule: "A administração gerencial (Nova Gestão Pública; no Brasil, Plano Diretor de 1995) controla resultados, não só procedimentos." },
  { q: "NÃO é característica da burocracia segundo Weber:", ok: "Pessoalidade nas relações", bad: ["Formalidade", "Hierarquia da autoridade", "Profissionalização dos funcionários"], rule: "Weber: formalidade, impessoalidade, profissionalismo, hierarquia, rotinas padronizadas e meritocracia." },
];

export const REDACAO_OFICIAL: Quiz[] = [
  { q: "Segundo o Manual de Redação da Presidência da República, o fecho para autoridades de hierarquia SUPERIOR é:", ok: "Respeitosamente", bad: ["Atenciosamente", "Cordialmente", "Sem mais, subscrevo-me"], rule: "Respeitosamente: autoridades de hierarquia superior. Atenciosamente: mesma hierarquia ou inferior." },
  { q: "O fecho para autoridades de MESMA hierarquia ou de hierarquia inferior é:", ok: "Atenciosamente", bad: ["Respeitosamente", "Cordialmente", "Saudações"], rule: "Manual de Redação, 3ª ed.: Atenciosamente." },
  { q: "Com o pronome \"Vossa Excelência\", o verbo e os possessivos ficam na:", ok: "Terceira pessoa (Vossa Excelência sabe que seu...)", bad: ["Segunda pessoa do plural (Vossa Excelência sabeis que vosso...)", "Segunda pessoa do singular", "Primeira pessoa do plural"], rule: "Pronomes de tratamento levam concordância de terceira pessoa." },
  { q: "Usa-se \"Sua Excelência\" (e não \"Vossa Excelência\") quando:", ok: "Se fala SOBRE a autoridade", bad: ["Se fala diretamente COM a autoridade", "A autoridade é do Poder Judiciário", "O documento é um e-mail"], rule: "Vossa: falando com a autoridade. Sua: falando sobre ela." },
  { q: "O vocativo \"Excelentíssimo Senhor\" é reservado, segundo o Manual, aos:", ok: "Chefes de Poder", bad: ["Ministros de Estado", "Deputados e Senadores", "Diretores de autarquias"], rule: "Chefes de Poder: \"Excelentíssimo Senhor + cargo\". Demais autoridades: \"Senhor + cargo\"." },
  { q: "Na 3ª edição do Manual de Redação (2018), aviso e memorando passaram a ser tratados como:", ok: "Ofício (padrão ofício)", bad: ["Mensagem", "Exposição de motivos", "Correio eletrônico"], rule: "A 3ª edição unificou aviso, memorando e ofício sob a denominação \"ofício\"." },
  { q: "Tratamento usado para reitores de universidade:", ok: "Vossa Magnificência", bad: ["Vossa Senhoria", "Vossa Eminência", "Vossa Santidade"], rule: "Reitores: Vossa Magnificência. Cardeais: Vossa Eminência. Papa: Vossa Santidade." },
];

export const AFO_INSTRUMENTOS: Quiz[] = [
  { q: "O instrumento de planejamento que estabelece diretrizes, objetivos e metas da administração para um período de quatro anos é o:", ok: "Plano Plurianual (PPA)", bad: ["Lei de Diretrizes Orçamentárias (LDO)", "Lei Orçamentária Anual (LOA)", "Lei de Responsabilidade Fiscal"], rule: "CF, art. 165: PPA (4 anos), LDO (metas e prioridades, orienta a LOA) e LOA (orçamento do exercício)." },
  { q: "A lei que compreende as metas e prioridades da administração e orienta a elaboração da lei orçamentária anual é a:", ok: "LDO", bad: ["PPA", "LOA", "Lei 4.320/1964"], rule: "CF, art. 165, § 2º." },
  { q: "O princípio pelo qual a LOA não conterá dispositivo estranho à previsão da receita e à fixação da despesa é o da:", ok: "Exclusividade", bad: ["Universalidade", "Unidade", "Anualidade"], rule: "CF, art. 165, § 8º; ressalvadas a autorização para créditos suplementares e operações de crédito." },
  { q: "O princípio segundo o qual o orçamento deve conter todas as receitas e despesas do ente é o da:", ok: "Universalidade", bad: ["Exclusividade", "Especificação", "Não afetação"], rule: "Universalidade: todas as receitas e despesas constam do orçamento (Lei 4.320/1964, arts. 3º e 4º)." },
];

export const AFO_EXECUCAO: Quiz[] = [
  { q: "Os estágios da despesa pública na Lei 4.320/1964 são, em ordem:", ok: "Empenho, liquidação e pagamento", bad: ["Liquidação, empenho e pagamento", "Previsão, lançamento e arrecadação", "Empenho, pagamento e liquidação"], rule: "Empenho (reserva da dotação), liquidação (verifica o direito do credor) e pagamento." },
  { q: "O estágio em que se verifica o direito do credor, com base nos documentos que comprovam a entrega do bem ou serviço, é a:", ok: "Liquidação", bad: ["Empenho", "Pagamento", "Arrecadação"], rule: "Lei 4.320/1964, art. 63." },
  { q: "Os créditos adicionais destinados a despesas urgentes e imprevisíveis, como guerra, comoção interna ou calamidade pública, são os:", ok: "Extraordinários", bad: ["Suplementares", "Especiais", "Ordinários"], rule: "Suplementares reforçam dotação existente; especiais atendem despesas sem dotação específica; extraordinários atendem urgência e imprevisibilidade (CF, art. 167, § 3º)." },
  { q: "Os créditos adicionais destinados a reforço de dotação orçamentária já existente são os:", ok: "Suplementares", bad: ["Especiais", "Extraordinários", "Plurianuais"], rule: "Lei 4.320/1964, art. 41, I." },
];

export const CONTABILIDADE: Quiz[] = [
  { q: "Contas do Ativo têm natureza:", ok: "Devedora: aumentam por débito", bad: ["Credora: aumentam por crédito", "Mista: aumentam por débito ou crédito indistintamente", "Credora: diminuem por débito"], rule: "Ativo e despesas: natureza devedora. Passivo, patrimônio líquido e receitas: natureza credora." },
  { q: "A conta \"Fornecedores\" é classificada no:", ok: "Passivo", bad: ["Ativo", "Patrimônio líquido", "Resultado (receita)"], rule: "Fornecedores é uma obrigação a pagar: passivo." },
  { q: "A conta \"Capital Social\" é classificada no:", ok: "Patrimônio líquido", bad: ["Passivo circulante", "Ativo", "Resultado (despesa)"], rule: "Capital social são os recursos dos sócios: patrimônio líquido." },
  { q: "A conta \"Duplicatas a Receber\" é classificada no:", ok: "Ativo", bad: ["Passivo", "Patrimônio líquido", "Resultado (receita)"], rule: "Direito a receber: ativo." },
  { q: "A \"Depreciação Acumulada\" é conta:", ok: "Retificadora do ativo, de saldo credor", bad: ["Do passivo, de saldo credor", "Do ativo, de saldo devedor", "De despesa do patrimônio líquido"], rule: "Depreciação acumulada reduz o valor do imobilizado: retificadora do ativo." },
  { q: "Receitas têm natureza:", ok: "Credora", bad: ["Devedora", "Retificadora do passivo", "Sem natureza definida"], rule: "Receitas aumentam o patrimônio líquido: natureza credora." },
];

const brl = (x: number) => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const EQUACAO: ExerciseKind = {
  id: "contab-equacao",
  title: "Equação patrimonial",
  match: /patrimonio|equacao patrimonial|situacao liquida|balanco patrimonial|^contabilidade/,
  subject: CONTAB,
  method: "Ativo = Passivo exigível + Patrimônio Líquido. PL = Ativo − Passivo. PL positivo: situação líquida ativa; negativo: passivo a descoberto; zero: situação nula.",
  make: (r) => {
    const a = (10 + Math.floor(r() * 90)) * 1000;
    let p = (5 + Math.floor(r() * 120)) * 1000;
    if (p === a) p += 1000;
    const pl = a - p;
    return {
      stem: `Uma empresa tem Ativo de ${brl(a)} e Passivo exigível de ${brl(p)}. Qual o seu Patrimônio Líquido e a situação líquida?`,
      answer: `${brl(pl)} — ${pl > 0 ? "situação líquida ativa" : "passivo a descoberto"}`,
      wrong: [
        `${brl(a + p)} — situação líquida ativa`,
        `${brl(p - a)} — ${pl > 0 ? "passivo a descoberto" : "situação líquida ativa"}`,
        `${brl(pl)} — ${pl > 0 ? "passivo a descoberto" : "situação líquida ativa"}`,
        `${brl(a)} — situação líquida ativa`,
      ],
      steps: `PL = Ativo − Passivo = ${brl(a)} − ${brl(p)} = ${brl(pl)}. ${pl > 0 ? "Positivo: situação líquida ativa." : "Negativo: passivo a descoberto (as dívidas superam os bens e direitos)."}`,
      concept: "equação patrimonial",
      difficulty: 2,
    };
  },
};

export const GESTAO: ExerciseKind[] = [
  quizKind("adm-funcoes", "Funções administrativas e planejamento", /funcoes (administrativas|da administracao|gerenciais|do administrador)|\bpodc\b|fayol|planejamento (estrategico|tatico|operacional|organizacional)|^planejamento$|niveis de planejamento|swot|processo administrativo e suas funcoes/, "PODC: planejar (objetivos e meios), organizar (estrutura e recursos), dirigir (liderar e motivar), controlar (comparar e corrigir). Níveis: estratégico (longo prazo, toda a organização), tático (médio, departamentos), operacional (curto, tarefas). SWOT: forças/fraquezas internas; oportunidades/ameaças externas.", "funções administrativas", ADM_FUNCOES, ADMIN),
  quizKind("adm-motivacao", "Motivação e liderança", /motivacao|maslow|herzberg|lideranca|comportamento organizacional/, "Maslow: fisiológicas, segurança, sociais, estima, autorrealização. Herzberg: fatores higiênicos (contexto, evitam insatisfação) e motivacionais (conteúdo do trabalho, geram satisfação).", "motivação", ADM_MOTIVACAO, ADMIN),
  quizKind("adm-modelos", "Modelos de administração pública", /patrimonialis|burocraci|gerencial|modelos (teoricos )?de (gestao|administracao)|weber|reforma do (estado|aparelho)|nova gestao publica/, "Patrimonialista (público e privado confundidos) → burocrático (Weber: impessoalidade, formalismo, controle de processos) → gerencial (resultados, cidadão, controle a posteriori).", "modelos de administração pública", ADM_PUBLICA_MODELOS),
  quizKind("redacao-oficial", "Redação oficial", /redacao oficial|manual de redacao|correspondencias? oficia|comunicacoes oficiais|pronomes de tratamento/, "Manual de Redação da Presidência (3ª ed., 2018): fechos Respeitosamente (superior) e Atenciosamente (mesma hierarquia ou inferior); \"Excelentíssimo Senhor\" só para Chefes de Poder; pronomes de tratamento com verbo na 3ª pessoa; Vossa (falar com) × Sua (falar sobre); aviso e memorando unificados no ofício.", "redação oficial", REDACAO_OFICIAL),
  quizKind("afo-instrumentos", "Orçamento público: PPA, LDO, LOA e princípios", /\bppa\b|\bldo\b|\bloa\b|plano plurianual|diretrizes orcamentarias|lei orcamentaria|orcamento publico|ciclo orcamentario|principios orcamentarios/, "CF, art. 165: PPA (4 anos), LDO (metas e prioridades, orienta a LOA), LOA (orçamento anual). Princípios: anualidade, unidade, universalidade, exclusividade, especificação, não afetação da receita de impostos.", "instrumentos de planejamento orçamentário", AFO_INSTRUMENTOS),
  quizKind("afo-execucao", "Despesa e créditos adicionais", /despesas? publicas?|receitas? publicas?|estagios da (despesa|receita)|empenho|creditos adicionais/, "Despesa (Lei 4.320/1964): empenho, liquidação, pagamento. Créditos adicionais: suplementares (reforço), especiais (sem dotação específica), extraordinários (urgentes e imprevisíveis).", "execução orçamentária", AFO_EXECUCAO),
  quizKind("contab-contas", "Contas e natureza", /patrimonio|plano de contas|contas patrimoniais|natureza das contas|escrituracao|debito e credito|partidas dobradas|^contabilidade/, "Ativo (bens e direitos) e despesas: natureza devedora. Passivo (obrigações), patrimônio líquido e receitas: natureza credora. Contas retificadoras (ex.: depreciação acumulada) têm saldo contrário ao do grupo.", "contas contábeis", CONTABILIDADE, CONTAB),
  EQUACAO,
];
