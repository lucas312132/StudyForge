import type { ExerciseKind } from "./exercises";

/**
 * Exercícios de Noções de Informática e de Arquivologia escritos pela plataforma (conteúdo original).
 * Só entram conceitos estáveis e consensuais: nada de atalhos ou menus que mudam entre versões de programa.
 * Planilhas são calculadas: valores sorteados, resultado conferido pela própria conta.
 */
type Rng = () => number;
export type Quiz = { q: string; ok: string; bad: string[]; rule: string };

export function quizKind(id: string, title: string, match: RegExp, method: string, concept: string, items: Quiz[], subject?: RegExp): ExerciseKind {
  return {
    id,
    title,
    match,
    subject,
    method,
    make: (r) => {
      const it = items[Math.floor(r() * items.length)];
      return {
        stem: it.q,
        answer: it.ok,
        wrong: it.bad,
        steps: it.rule,
        concept,
        difficulty: 2,
        note: (o: string) => (o === it.ok ? it.rule : "Não corresponde ao conceito pedido."),
      };
    },
  };
}

// ---------------- Informática ----------------

const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const fmt = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

const PLANILHAS: ExerciseKind = {
  id: "planilhas",
  title: "Planilhas eletrônicas",
  match: /planilha|excel|\bcalc\b/,
  method:
    "Fórmulas começam com =. Em português, os argumentos são separados por ponto e vírgula e o intervalo por dois-pontos (A1:A4 = de A1 até A4). SOMA soma, MÉDIA divide a soma pela quantidade de números, MÁXIMO e MÍNIMO pegam o maior e o menor, CONT.SE conta as células que atendem ao critério. Ao copiar uma fórmula, referências relativas (A1) se ajustam; referências com $ ($A$1) ficam fixas.",
  make: (r) => {
    const v = [int(r, 1, 20), int(r, 1, 20), int(r, 1, 20), int(r, 1, 20)];
    const sum = v.reduce((a, b) => a + b, 0);
    const res: Record<string, number> = { SOMA: sum, MÉDIA: sum / 4, MÁXIMO: Math.max(...v), MÍNIMO: Math.min(...v) };
    const lim = int(r, 5, 15);
    res["CONT.SE"] = v.filter((x) => x > lim).length;
    const kind = Math.floor(r() * 6);
    const cells = v.map((x, i) => `A${i + 1} = ${x}`).join(", ");
    if (kind === 5) {
      // Cópia de fórmula: referência relativa × absoluta.
      const fixed = r() < 0.5;
      const f = fixed ? "=$A$1*2" : "=A1*2";
      const ok = fixed ? "=$A$1*2" : "=A3*2";
      return {
        stem: `A célula B1 contém a fórmula ${f}. Ela é copiada e colada em B3. Que fórmula fica em B3?`,
        answer: ok,
        wrong: fixed ? ["=$A$3*2", "=A3*2", "=$A$1*4", "=B3*2"] : ["=A1*2", "=$A$3*2", "=B3*2", "=A3*4"],
        steps: fixed
          ? "Com $ antes da coluna e da linha, a referência é absoluta: não muda ao copiar. Continua =$A$1*2."
          : "A referência A1 é relativa: descendo 2 linhas (B1 → B3), ela vira A3. Fica =A3*2.",
        concept: "referência relativa e absoluta",
        difficulty: 2,
      };
    }
    const fn = ["SOMA", "MÉDIA", "MÁXIMO", "MÍNIMO", "CONT.SE"][kind];
    const formula = fn === "CONT.SE" ? `=CONT.SE(A1:A4;">${lim}")` : `=${fn}(A1:A4)`;
    const ok = fmt(res[fn]);
    const others = Object.entries(res)
      .filter(([k]) => k !== fn)
      .map(([, x]) => fmt(x));
    return {
      stem: `Numa planilha, ${cells}. Qual o resultado de ${formula}?`,
      answer: ok,
      wrong: [...others, fmt(res[fn] + 1), fmt(sum + 1)],
      steps:
        fn === "CONT.SE"
          ? `CONT.SE conta as células maiores que ${lim}: ${v.filter((x) => x > lim).join(", ") || "nenhuma"} → ${ok}.`
          : fn === "MÉDIA"
            ? `MÉDIA = (${v.join(" + ")}) ÷ 4 = ${sum} ÷ 4 = ${ok}.`
            : fn === "SOMA"
              ? `SOMA = ${v.join(" + ")} = ${ok}.`
              : `${fn} de ${v.join(", ")} = ${ok}.`,
      concept: `função ${fn}`,
      difficulty: 1,
    };
  },
};

export const SEGURANCA: Quiz[] = [
  { q: "Qual praga digital criptografa os arquivos da vítima e exige pagamento para liberá-los?", ok: "Ransomware", bad: ["Spyware", "Worm", "Adware"], rule: "Ransomware sequestra dados (normalmente por criptografia) e cobra resgate." },
  { q: "Qual programa malicioso se propaga sozinho pela rede, explorando vulnerabilidades, sem precisar de um arquivo hospedeiro?", ok: "Worm", bad: ["Vírus", "Cavalo de Troia", "Keylogger"], rule: "O worm (verme) se replica e se espalha automaticamente; o vírus precisa infectar um arquivo ou programa hospedeiro." },
  { q: "Qual praga precisa de um arquivo ou programa hospedeiro e depende da execução dele para se propagar?", ok: "Vírus", bad: ["Worm", "Bot", "Rootkit"], rule: "O vírus se anexa a arquivos/programas e se propaga quando eles são executados." },
  { q: "Que programa malicioso se apresenta como algo útil (jogo, utilitário) e, ao ser executado, realiza ações ocultas?", ok: "Cavalo de Troia (trojan)", bad: ["Worm", "Ransomware", "Adware"], rule: "O cavalo de Troia engana o usuário ao parecer legítimo e executa funções maliciosas escondidas." },
  { q: "Que tipo de spyware registra as teclas digitadas pelo usuário?", ok: "Keylogger", bad: ["Screenlogger", "Adware", "Worm"], rule: "Keylogger captura o teclado; screenlogger captura a tela e a posição do mouse." },
  { q: "Golpe em que uma mensagem falsa, imitando banco ou órgão público, leva a vítima a informar dados pessoais ou senhas:", ok: "Phishing", bad: ["Ransomware", "Backdoor", "Spam"], rule: "Phishing é a \"pescaria\" de dados por meio de mensagens e páginas falsas." },
  { q: "O princípio da segurança da informação que garante que a informação só seja acessada por pessoas autorizadas é a:", ok: "Confidencialidade", bad: ["Integridade", "Disponibilidade", "Autenticidade"], rule: "Confidencialidade = sigilo; integridade = não alteração indevida; disponibilidade = acesso quando necessário." },
  { q: "O princípio que garante que a informação não foi alterada de forma indevida é a:", ok: "Integridade", bad: ["Confidencialidade", "Disponibilidade", "Irretratabilidade"], rule: "Integridade protege contra modificação não autorizada." },
  { q: "O princípio que garante que a informação esteja acessível quando o usuário autorizado precisar é a:", ok: "Disponibilidade", bad: ["Integridade", "Confidencialidade", "Autenticidade"], rule: "Disponibilidade é ter acesso à informação e aos sistemas sempre que necessário." },
  { q: "O tipo de backup que copia todos os arquivos selecionados, independentemente de terem sido alterados, é o:", ok: "Completo (normal)", bad: ["Incremental", "Diferencial", "Cópia de segurança parcial"], rule: "O backup completo copia tudo; incremental copia o que mudou desde o último backup de qualquer tipo; diferencial, desde o último completo." },
  { q: "O backup que copia apenas o que mudou desde o último backup completo, acumulando as alterações até o próximo completo, é o:", ok: "Diferencial", bad: ["Incremental", "Completo", "Espelhado"], rule: "O diferencial sempre compara com o último backup completo; por isso cresce a cada dia." },
  { q: "O que diferencia o HTTPS do HTTP?", ok: "Comunicação criptografada (TLS)", bad: ["Maior velocidade de download", "Uso exclusivo em intranets", "Envio de e-mails"], rule: "HTTPS é o HTTP sobre TLS: os dados trafegam criptografados e o site é autenticado por certificado digital." },
  { q: "Qual recurso filtra o tráfego de rede, bloqueando ou permitindo conexões conforme regras?", ok: "Firewall", bad: ["Antivírus", "Backup", "Proxy reverso de e-mail"], rule: "O firewall controla o que entra e sai da rede/computador segundo regras." },
];

export const EMAIL: Quiz[] = [
  { q: "Que protocolo é usado para ENVIAR e-mails?", ok: "SMTP", bad: ["POP3", "IMAP", "FTP"], rule: "SMTP envia; POP3 e IMAP recebem/acessam mensagens." },
  { q: "Que protocolo de recebimento mantém as mensagens sincronizadas no servidor, permitindo acessá-las de vários dispositivos?", ok: "IMAP", bad: ["POP3", "SMTP", "HTTP"], rule: "O IMAP trabalha com as mensagens no servidor; o POP3, em geral, baixa as mensagens para o dispositivo." },
  { q: "Que protocolo, em sua configuração típica, baixa as mensagens do servidor para o computador do usuário?", ok: "POP3", bad: ["IMAP", "SMTP", "DNS"], rule: "POP3 transfere as mensagens para o cliente de e-mail local." },
  { q: "Em um e-mail, o campo que envia cópia a um destinatário sem que os demais saibam disso é o:", ok: "CCO (Cco)", bad: ["CC", "Para", "Assunto"], rule: "CCO = cópia carbono oculta: os outros destinatários não veem quem recebeu em CCO." },
  { q: "Ao usar \"Responder a todos\", a resposta vai para:", ok: "O remetente e os destinatários dos campos Para e CC", bad: ["Somente o remetente", "Também os destinatários em CCO", "Todos os contatos da agenda"], rule: "Quem estava em CCO não é visível para os outros, portanto não recebe o \"responder a todos\" de um destinatário." },
  { q: "Ao encaminhar (\"Encaminhar\") uma mensagem que tem anexos, por padrão os anexos:", ok: "Vão junto com a mensagem encaminhada", bad: ["São removidos", "Viram links para o remetente original", "Só vão se o remetente autorizar"], rule: "Encaminhar repassa a mensagem com os anexos; responder, em geral, não inclui os anexos originais." },
];

export const INTERNET: Quiz[] = [
  { q: "Qual serviço traduz nomes de domínio (como www.exemplo.gov.br) em endereços IP?", ok: "DNS", bad: ["DHCP", "HTTP", "FTP"], rule: "O DNS é a \"lista telefônica\" da internet: converte nomes em endereços IP." },
  { q: "Qual protocolo atribui automaticamente endereço IP aos computadores de uma rede?", ok: "DHCP", bad: ["DNS", "SMTP", "HTTPS"], rule: "DHCP distribui configurações de rede (IP, máscara, gateway, DNS) automaticamente." },
  { q: "Que protocolo é próprio para transferência de arquivos entre computadores?", ok: "FTP", bad: ["SMTP", "DNS", "POP3"], rule: "FTP = File Transfer Protocol." },
  { q: "Rede privada de uma organização, que usa as mesmas tecnologias da internet e é acessível só aos seus membros:", ok: "Intranet", bad: ["Extranet", "Internet", "VPN pública"], rule: "Intranet é interna; extranet é a parte da intranet aberta a parceiros externos autorizados." },
  { q: "Parte da rede da organização liberada, com controle de acesso, a parceiros externos (fornecedores, clientes):", ok: "Extranet", bad: ["Intranet", "Internet", "LAN doméstica"], rule: "Extranet estende a intranet a usuários externos autorizados." },
  { q: "Tecnologia que cria um \"túnel\" criptografado para acessar a rede da organização pela internet:", ok: "VPN", bad: ["DNS", "Cookie", "Proxy de cache"], rule: "VPN (rede privada virtual) protege a conexão com criptografia sobre a internet." },
  { q: "Pequenos arquivos que os sites gravam no navegador para lembrar preferências e sessões são os:", ok: "Cookies", bad: ["Plug-ins", "Favoritos", "Certificados"], rule: "Cookies guardam dados de navegação (login, carrinho, preferências)." },
];

// ---------------- Arquivologia ----------------

export const GESTAO_DOC: Quiz[] = [
  { q: "Pela teoria das três idades, o arquivo que guarda documentos em uso frequente pela administração é o:", ok: "Corrente", bad: ["Intermediário", "Permanente", "Histórico"], rule: "Corrente (1ª idade): uso frequente; intermediário (2ª): uso eventual, aguarda destinação; permanente (3ª): valor histórico, probatório ou informativo." },
  { q: "Documentos de uso eventual, que aguardam o prazo de guarda para eliminação ou recolhimento, ficam no arquivo:", ok: "Intermediário", bad: ["Corrente", "Permanente", "Setorial ativo"], rule: "O arquivo intermediário guarda documentos por razões administrativas/legais até a destinação final." },
  { q: "Documentos de valor histórico, probatório e informativo, que devem ser preservados definitivamente, ficam no arquivo:", ok: "Permanente", bad: ["Intermediário", "Corrente", "Temporário"], rule: "Documentos permanentes são inalienáveis e imprescritíveis (Lei 8.159/1991)." },
  { q: "O instrumento que define prazos de guarda e a destinação final (eliminação ou guarda permanente) dos documentos é a:", ok: "Tabela de temporalidade", bad: ["Plano de classificação", "Guia de recolhimento", "Inventário"], rule: "A tabela de temporalidade resulta da avaliação e fixa prazos nas fases corrente e intermediária e a destinação final." },
  { q: "A passagem de documentos do arquivo corrente para o intermediário chama-se:", ok: "Transferência", bad: ["Recolhimento", "Eliminação", "Expedição"], rule: "Transferência: corrente → intermediário. Recolhimento: para o arquivo permanente." },
  { q: "A entrada de documentos no arquivo permanente chama-se:", ok: "Recolhimento", bad: ["Transferência", "Arquivamento corrente", "Autuação"], rule: "Recolhimento é a passagem para o arquivo permanente." },
  { q: "O valor do documento ligado à razão pela qual foi criado (administrativo, legal, fiscal) é o valor:", ok: "Primário", bad: ["Secundário", "Histórico", "Informativo"], rule: "Valor primário: uso para o que motivou a criação. Valor secundário: uso para outros fins (histórico, probatório, informativo)." },
];

export const PRINCIPIOS: Quiz[] = [
  { q: "O princípio que determina que os arquivos de uma entidade não devem ser misturados com os de outras entidades é o da:", ok: "Proveniência (respeito aos fundos)", bad: ["Organicidade", "Unicidade", "Cumulatividade"], rule: "Proveniência: os documentos são mantidos agrupados conforme a entidade que os produziu." },
  { q: "O princípio segundo o qual os documentos refletem a estrutura, as funções e as atividades da entidade produtora é o da:", ok: "Organicidade", bad: ["Proveniência", "Indivisibilidade", "Unicidade"], rule: "Organicidade: o arquivo espelha a organização e suas relações internas e externas." },
  { q: "O princípio de que cada documento de arquivo conserva caráter único no contexto em que foi produzido é o da:", ok: "Unicidade", bad: ["Organicidade", "Cumulatividade", "Proveniência"], rule: "Unicidade: mesmo havendo cópias, o documento é único em seu contexto de produção." },
  { q: "O princípio de que o fundo deve ser preservado sem dispersão, mutilação ou acréscimo indevido é o da:", ok: "Indivisibilidade (integridade arquivística)", bad: ["Unicidade", "Cumulatividade", "Organicidade"], rule: "Indivisibilidade/integridade: o fundo não deve ser desmembrado nem receber documentos alheios." },
];

export const PROTOCOLO: Quiz[] = [
  { q: "Nas atividades de protocolo, a etapa em que se anotam em sistema os dados do documento recebido (número, data, assunto, interessado) é o:", ok: "Registro", bad: ["Autuação", "Expedição", "Arquivamento"], rule: "Recebimento → classificação → registro → autuação (se virar processo) → distribuição/tramitação → expedição." },
  { q: "A formação de um processo, reunindo documentos em capa com numeração própria, chama-se:", ok: "Autuação", bad: ["Registro", "Juntada", "Desentranhamento"], rule: "Autuação é a abertura do processo (montagem e numeração)." },
  { q: "A união definitiva de um processo a outro, passando a tramitar como um só, chama-se:", ok: "Juntada por anexação", bad: ["Juntada por apensação", "Desapensação", "Desmembramento"], rule: "Anexação é definitiva (vira um processo só); apensação é temporária e cada processo mantém sua identidade." },
  { q: "A união temporária de processos para estudo conjunto, mantendo cada um sua identidade, chama-se:", ok: "Juntada por apensação", bad: ["Juntada por anexação", "Autuação", "Desentranhamento"], rule: "Na apensação os processos ficam juntos só durante a análise e depois podem ser separados (desapensação)." },
  { q: "A movimentação do processo entre unidades, registrada para controle de onde ele está, chama-se:", ok: "Tramitação", bad: ["Autuação", "Registro", "Eliminação"], rule: "Tramitação (ou movimentação) é o curso do documento/processo entre setores." },
  { q: "A retirada de folhas de um processo, por exemplo por terem sido juntadas por engano, chama-se:", ok: "Desentranhamento", bad: ["Desapensação", "Desmembramento", "Anexação"], rule: "Desentranhamento retira peças; desmembramento separa parte do processo para formar outro." },
];

export const ARQUIVAMENTO: Quiz[] = [
  { q: "O método de arquivamento que organiza os documentos por assunto é o:", ok: "Ideográfico", bad: ["Geográfico", "Numérico simples", "Alfabético"], rule: "Ideográfico = por assunto (em ordem alfabética ou numérica dos assuntos)." },
  { q: "O método de arquivamento que organiza os documentos por local (estado, cidade, país) é o:", ok: "Geográfico", bad: ["Ideográfico", "Cronológico", "Dígito-terminal"], rule: "O método geográfico usa o local como elemento principal." },
  { q: "O método que lê o número em grupos a partir do final (ex.: 82 34 51 → arquivado pelo grupo 51) para distribuir melhor os documentos é o:", ok: "Dígito-terminal", bad: ["Numérico cronológico", "Alfanumérico", "Ideográfico"], rule: "No dígito-terminal o número é dividido em pares e lido da direita para a esquerda." },
  { q: "Nas regras de alfabetação de nomes de pessoas, o nome \"Carlos Henrique Mendes\" é arquivado como:", ok: "Mendes, Carlos Henrique", bad: ["Carlos Henrique Mendes", "Henrique Mendes, Carlos", "Carlos, Henrique Mendes"], rule: "Regra geral: arquiva-se pelo último sobrenome, seguido do prenome." },
  { q: "Pelas regras de alfabetação, \"Antônio Castelo Branco\" (sobrenome composto de substantivo + adjetivo) é arquivado como:", ok: "Castelo Branco, Antônio", bad: ["Branco, Antônio Castelo", "Antônio Castelo Branco", "Castelo, Antônio Branco"], rule: "Sobrenomes compostos de substantivo + adjetivo não se separam: Castelo Branco." },
  { q: "Pelas regras de alfabetação, \"José Ribeiro Filho\" é arquivado como:", ok: "Ribeiro Filho, José", bad: ["Filho, José Ribeiro", "José Ribeiro Filho", "Ribeiro, José Filho"], rule: "Filho, Júnior, Neto e Sobrinho fazem parte do último sobrenome e não são considerados sozinhos." },
];

export const QUIZZES: ExerciseKind[] = [
  PLANILHAS,
  quizKind("seguranca", "Segurança da informação", /seguranca da informacao|malware|\bvirus|pragas? virtua|\bbackup|phishing|codigos? maliciosos/, "Pragas: vírus (precisa de hospedeiro), worm (se espalha sozinho), cavalo de Troia (finge ser útil), ransomware (sequestra dados), spyware/keylogger (espionam). Princípios: confidencialidade, integridade, disponibilidade e autenticidade. Backup: completo (tudo), incremental (desde o último backup), diferencial (desde o último completo).", "segurança da informação", SEGURANCA),
  quizKind("email", "Correio eletrônico", /correio eletronico|\be mail|\bemail|webmail/, "SMTP envia; POP3 baixa as mensagens; IMAP mantém no servidor e sincroniza. CC é cópia visível; CCO é cópia oculta. Responder a todos não alcança quem estava em CCO; encaminhar leva os anexos.", "correio eletrônico", EMAIL),
  quizKind("internet", "Internet e redes", /internet|intranet|extranet|redes de computadores|navegador|navegacao|protocolos de comunicacao/, "DNS traduz nomes em IP; DHCP distribui IP; HTTP/HTTPS servem páginas (HTTPS criptografado); FTP transfere arquivos. Intranet é interna; extranet é aberta a parceiros; VPN cria túnel criptografado pela internet.", "internet e redes", INTERNET),
  quizKind("gestao-doc", "Gestão de documentos", /gestao de documentos|ciclo vital|tres idades|tabela de temporalidade|avaliacao de documentos|arquivistic|arquivolog|fases d[oe]s? arquivo|arquivos? (corrente|intermediario|permanente)/, "Três idades: corrente (uso frequente), intermediário (uso eventual, aguarda destinação), permanente (guarda definitiva). Transferência: corrente → intermediário; recolhimento: → permanente. A tabela de temporalidade fixa prazos e destinação. Valor primário (motivo da criação) e secundário (histórico, probatório, informativo).", "gestão de documentos", GESTAO_DOC),
  quizKind("principios-arq", "Princípios arquivísticos", /principios arquivisticos|proveniencia|organicidade|arquivistic|arquivolog/, "Proveniência (não misturar fundos), organicidade (o arquivo reflete a estrutura da entidade), unicidade (cada documento é único em seu contexto), indivisibilidade (o fundo não se desmembra) e cumulatividade (o arquivo se forma de modo natural e progressivo).", "princípios arquivísticos", PRINCIPIOS),
  quizKind("protocolo", "Protocolo", /\bprotocolo\b|tramitacao|autuacao/, "Rotina de protocolo: recebimento, classificação, registro, autuação (abertura de processo), distribuição/tramitação e expedição. Juntada por anexação é definitiva; por apensação, temporária. Desentranhamento retira folhas; desmembramento separa parte para formar outro processo.", "protocolo", PROTOCOLO),
  quizKind("arquivamento", "Métodos de arquivamento", /arquivamento|ordenacao|alfabetacao|arquivolog/, "Métodos: alfabético, geográfico (por local), numérico (simples, cronológico, dígito-terminal) e ideográfico (por assunto). Alfabetação de nomes: último sobrenome, depois o prenome; sobrenomes compostos (Castelo Branco) não se separam; Filho, Júnior, Neto e Sobrinho fazem parte do sobrenome.", "métodos de arquivamento", ARQUIVAMENTO),
];
