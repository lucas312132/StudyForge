# StudyForge AI

Plataforma de estudos para concursos que transforma o **edital** em uma jornada adaptativa:
**edital → conteúdo → aula → questões → correção → revisão → evolução**.

Três princípios guiam o produto:

1. **O edital é a fonte da verdade.** Cada disciplina/assunto guarda a página e o trecho de origem; tudo (materiais, aulas, questões, plano) é ligado a um item do edital. Retificações viram novas versões com diff, sem apagar o histórico.
2. **Memória de longo prazo.** Erros e aulas viram flashcards agendados pelo FSRS para pouco antes do esquecimento. "Domínio" nunca vem de leitura: só de acertos espaçados em dias diferentes e retenção estimada.
3. **Estudar a fonte, não um resumo inventado.** Cada assunto é ligado ao texto oficial e atualizado das normas que o regulam (lei seca), recortado nos artigos pertinentes, e a fontes abertas citadas.

**O produto funciona inteiro sem IA.** Análise do edital por regras, aula montada com o texto da lei seca e das fontes, questões de lacuna geradas dessas fontes, revisão FSRS, plano e simulados não dependem de nenhum modelo. A IA (Anthropic) é um complemento opcional — por exemplo, para um plano pago: professor por chat, aula com exemplos e analogias, questões no estilo da banca e OCR de PDF escaneado.

---

## Como rodar

Requisitos: Node 20+ (testado com Node 26) e npm.

```powershell
npm install
copy .env.example .env.local
npm run dev
```

Abra http://localhost:3000, crie uma conta e siga o onboarding. **Não é preciso nenhuma chave**: sem `DATABASE_URL` o app usa um Postgres embutido (PGlite) em `./data/pglite`, e sem `ANTHROPIC_API_KEY` roda sem IA (o modo principal). Com a chave, a barra lateral mostra "IA ativa".

Para testar o fluxo sem um edital real, use `tests/fixtures/edital-ficticio.txt` (edital **fictício**, marcado como tal).

### Testes

```powershell
npm test            # unitários + integração com banco (PGlite em memória, migrações reais)
npm run test:e2e    # Playwright no Microsoft Edge do sistema (PW_CHANNEL=chrome para usar o Chrome)
npm run typecheck
npm run lint
```

- `tests/edital.test.ts`: parser do edital, validação de trechos, diff entre versões, detecção de tipo de arquivo.
- `tests/matching.test.ts`: classificação de correspondência material × edital e confiabilidade por domínio.
- `tests/teaching.test.ts`: aula e questões montadas só a partir da fonte (sem IA) e correção.
- `tests/exercises.test.ts`: geradores de matemática/RLM (ligação assunto → gerador, 5 alternativas distintas, gabarito conferido com o cálculo em 300 sementes).
- `tests/legal.test.ts`: leitura de citações de normas no edital, ligação tema → lei/artigos da CF, extração do texto oficial (fixture do LegIn), recorte de artigos sem o ADCT e questões a partir da lei seca.
- `tests/learning.test.ts`: planejador (meta diária, intercalação, reta final), domínio, FSRS, simulado (distribuição e probabilidade).
- `tests/db.integration.test.ts`: autenticação (hash de senha e de token), isolamento entre usuários, versionamento do edital, ciclo erro → flashcard → progresso → plano.
- `e2e/journey.spec.ts`: cadastro → upload do edital → revisão → plano → questão → correção → revisão espaçada → isolamento de outro usuário.

### Deploy

1. Postgres gerenciado (Supabase, Neon, RDS…): defina `DATABASE_URL`. As migrações em `migrations/*.sql` rodam sozinhas na primeira conexão (tabela `schema_migrations`).
2. `npm run build && npm start` em qualquer host Node (Railway, Render, Fly, VM). Configure as variáveis abaixo no painel do host.
3. Uploads ficam em disco (`UPLOAD_DIR`). Em hosts com disco efêmero, monte um volume persistente.
4. Vercel/serverless: funciona com `DATABASE_URL`, mas os uploads precisam de armazenamento persistente (ver limitações).

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | Produção | Postgres. Vazio = PGlite local. |
| `PGLITE_DIR` | Não | Pasta do PGlite (`memory://` nos testes). |
| `UPLOAD_DIR` / `MAX_UPLOAD_MB` | Não | Onde guardar os editais e o tamanho máximo (padrão 20 MB). |
| `ANTHROPIC_API_KEY` | Para IA | Habilita professor, análise do edital por IA, OCR de PDF escaneado, questões geradas. |
| `AI_MODEL` | Não | Padrão `claude-opus-5-5`. |
| `AI_DAILY_TOKEN_LIMIT` | Não | Limite diário de tokens por usuário (controle de custo). |
| `AI_GLOBAL_DAILY_TOKEN_LIMIT` | Não | Limite diário de tokens somando todos os usuários (padrão 5 milhões). |
| `BRAVE_SEARCH_API_KEY` | Não | Busca web (Brave Search API) além da Wikipédia. |
| `APP_URL` | Produção | URL pública (links de redefinição de senha). |
| `APP_TZ` | Não | Fuso usado em "hoje" e no plano (padrão `America/Sao_Paulo`). |

As chaves só são lidas no servidor (Server Actions e módulos de `src/lib`); nada é exposto ao navegador.

## Colocar no ar

1. **Banco:** crie um Postgres gerenciado (Neon, Supabase, RDS…) e defina `DATABASE_URL`. As migrações rodam sozinhas na primeira requisição.
2. **Imagem:** `docker build -t studyforge .` e rode com as variáveis de `.env.example`. Monte um volume persistente em `/data/uploads` (editais e provas enviados).
3. **Saúde:** `GET /api/health` responde `{"ok":true}` (200) quando o app e o banco respondem, 503 se não.
4. **E-mail:** `RESEND_API_KEY` + `EMAIL_FROM` (domínio verificado no Resend) para a redefinição de senha. Sem chave, o link vai para o log.
5. **Limites anti-abuso** (login, cadastro, envios, IA por hora) ficam no banco, então valem com várias instâncias. O teto diário de IA por aluno é `AI_DAILY_TOKEN_LIMIT`.

Hospedagem serverless (ex.: Vercel) não serve como está: os arquivos enviados vão para o disco local.

## Arquitetura

- **Next.js 16 (App Router) + React 19 + TypeScript + Tailwind v4.** Páginas são Server Components; mutações são Server Actions validadas com zod.
- **Banco:** Postgres via `pg` ou PGlite (Postgres em WASM) com a mesma SQL. Camada fina em `src/lib/db.ts` (`q`, `one`, `tx`), SQL parametrizada e migrações versionadas.
- **Autenticação própria:** senha com scrypt; sessão com token aleatório em cookie httpOnly (o banco guarda só o sha256); redefinição de senha com token de uso único que expira em 1 h; limite de tentativas.
- **IA desacoplada:** `src/lib/ai/provider.ts` expõe `generateObject` (saída estruturada validada por schema), registra tokens e custo em `ai_usage` e aplica o limite diário. Todo prompt trata documentos do usuário como **dados não confiáveis**, nunca como instruções.
- **Agentes** (`src/lib`):
  - Edital (`edital/`): extração de texto (PDF por página, DOCX, TXT, OCR de imagens), análise por IA ou por regras, validação de cada item contra o texto original, diff entre versões.
  - Lei seca (`legal.ts`): lê citações do edital ("Lei nº 8.112/1990, arts. 1º a 10"), liga temas às normas (catálogo curado de 18 leis/códigos + mapa de assuntos → artigos da CF), busca a norma na **busca oficial do LegIn (Câmara dos Deputados)** e baixa o texto atualizado. Os links vêm sempre do resultado da busca oficial, nunca são montados por suposição. Requisições espaçadas (1,2 s, só caminhos permitidos pelo robots.txt), texto em cache por 30 dias na tabela `legal_texts`. Textos de lei são de domínio público (Lei 9.610/98, art. 8º, IV).
  - Exercícios das demais matérias (`learning/quizzes-direito.ts`, `learning/quizzes-gestao.ts`): Direito Constitucional (princípios fundamentais, remédios, nacionalidade, direitos políticos), Administrativo (LIMPE, atos, poderes, organização, licitações), Penal (teoria do crime, crimes contra a administração), Processo Penal (inquérito e ação penal), Civil (pessoas naturais), Lei 8.112/1990, Ética (Decreto 1.171/1994), Administração Geral e Pública, Redação Oficial (Manual da Presidência, 3ª ed.), AFO e Contabilidade (com equação patrimonial calculada). Cada item cita o dispositivo; o filtro por disciplina evita ligar "princípios fundamentais" de outra matéria à CF.
  - Exercícios de Informática e Arquivologia (`learning/quizzes.ts`): planilhas calculadas (SOMA, MÉDIA, MÁXIMO, MÍNIMO, CONT.SE, referência relativa × absoluta), segurança da informação, correio eletrônico, internet e redes; gestão de documentos (três idades, tabela de temporalidade), princípios arquivísticos, protocolo e métodos de arquivamento/alfabetação. Só conceitos estáveis — nada de atalhos ou menus que mudam entre versões. Arquivologia também recebe a Lei 8.159/1991 como lei seca.
  - Exercícios de Português (`learning/portuguese.ts`): crase, concordância verbal e nominal, acentuação gráfica (Acordo de 1990) e ortografia, escritos pela plataforma, com a regra de cada item e explicação de cada alternativa errada. Itens com divergência entre gramáticos ficam de fora.
  - Exercícios (`learning/exercises.ts`): matemática e raciocínio lógico (porcentagem, regra de três, juros simples e compostos, equação do 1º grau, MMC/MDC, média, probabilidade, análise combinatória, PA, lógica proposicional) com valores sorteados, gabarito calculado, distratores que são erros típicos e resolução passo a passo. Prática ilimitada: cada rodada traz números novos.
  - Pesquisa (`research.ts`): legislação primeiro, depois Wikilivros (livros didáticos abertos), Wikipédia e, com chave, Brave — só APIs públicas, sem scraping e sem contornar paywall. A classificação da correspondência (exata, parcial, complementar, não relacionada) é determinística e explicada; materiais não relacionados são descartados.
  - Professor (`ai/agents.ts`, `learning/teaching.ts`): aula com objetivo, pré-requisitos, teoria, exemplos, pontos-chave, pegadinhas, resumo, questões, correção e avaliação de domínio; quatro estilos de reexplicação; tutor por chat; "explique com suas palavras".
  - Planejador, desempenho, simulado e recomendação (`learning/`): determinísticos, testáveis e com justificativa em cada decisão.

### Banco de dados (22 tabelas, `migrations/001_init.sql` e `002_legal_texts.sql`)

`users`, `sessions`, `password_resets`, `user_settings` · `study_projects`, `edital_versions`, `syllabus_nodes` (árvore com página/trecho de origem e versão em que entrou ou saiu) · `learning_progress` · `materials`, `lessons` · `questions` (a origem é obrigatória; "real" e "adaptada" exigem fonte por CHECK), `question_attempts`, `simulados` · `flashcards` (estado FSRS em jsonb), `flashcard_reviews` · `study_sessions`, `plan_items` · `xp_events`, `achievements` · `teacher_messages`, `ai_usage` · `legal_texts` (cache do texto oficial das normas).

## Funcionalidades

### Completas

- **Importar prova anterior** (`/app/questions/import`, botão no Banco de questões): o aluno envia a prova que baixou (PDF/DOCX/TXT/foto com OCR, ou texto colado) e o gabarito oficial ("1 C 2 E", "01-A", tabela do Cebraspe). O parser separa itens numerados em sequência (Certo/Errado ou A–E), aplica o gabarito, marca anuladas/sem gabarito/inconsistentes e sugere o assunto do edital; o aluno revisa e informa banca, prova, ano e link. Salva como origem "real" com fonte (exigida pelo banco), sem comentário inventado, sem duplicar ao reimportar. Na sessão, questões de prova têm prioridade e 2 vagas fixas, com selo "Prova oficial". Nada é baixado da internet: só o arquivo do próprio aluno, tratado como dado.
- **Raio-X da aprovação** (`/app/aprovacao`, cartão no painel): lê do edital a banca, o nº de itens, o mínimo percentual e a nota mínima; cruza com o acerto por disciplina (últimos 60 dias, mín. 5 respostas) e mostra nota projetada × nota de corte e as disciplinas onde subir para 80% rende mais pontos, com botão "Treinar agora" (sessão focada: `/app/session?materia=<id>`). Sem nº de itens por disciplina, divide o total igualmente e marca como estimado. É estimativa sobre questões da plataforma, não previsão de nota.
- **Modo Cebraspe**: se a banca é Cebraspe/Cespe, a projeção usa nota líquida (errada anula certa; abaixo de 50% de acerto conta como deixar em branco) e a sessão gera itens Certo/Errado a partir dos exercícios, com opção "Deixar em branco" (tecla 3, não registra tentativa) e nota líquida no resumo. Os simulados também: usam só itens Certo/Errado quando há o suficiente, permitem desmarcar, não contam item em branco como erro, dão nota líquida e mostram os itens em branco no gabarito.
- **Evolução da nota projetada**: gráfico semanal (últimas 8 semanas, mesma janela de 60 dias até cada data) no Raio-X; aparece com 2+ semanas de dados.
- **Celular**: na sessão, a correção rola para a tela após responder e as dicas de teclado somem em telas de toque.
- **Mínimo por disciplina** (só em porcentagem; mínimos em pontos não são lidos, porque a escala varia por edital): frases do edital como "inferior a 30% em qualquer das disciplinas" viram um mínimo por disciplina; o Raio-X alerta "risco de eliminação" e põe essas matérias no topo.
- **Sessão de estudo** (`/app/session`, botão "Começar agora" no painel): ~10 itens numa tela só — regra curta do assunto da vez → questões → revisões vencidas → questão de outro assunto (intercalação) → erros ainda não corrigidos. Atalhos: 1–5/A–E respondem, Enter avança, Espaço mostra o cartão, 1–4 avaliam. Feedback animado (acerto, erro, sequência). O XP do resumo é a soma real de `xp_events` desde o início da sessão. A sessão não pede o nível de confiança (as telas de Questões e Simulados continuam pedindo) e só gera questões para assuntos com gerador ou questões já existentes.
- Cadastro, login, logout, recuperação de senha, tema claro/escuro, consentimento LGPD, exportação de dados (JSON) e exclusão de conta.
- Projetos de estudo (vários por usuário), upload de edital PDF/DOCX/TXT/imagem com validação por conteúdo (não pela extensão).
- Análise do edital: hierarquia disciplina › assunto › subassunto, pesos, nº de questões, banca, cargo, critérios, datas e legislação. Itens não encontrados no texto ficam sinalizados.
- Tela de revisão humana (editar, incluir, remover, reordenar, pesos) antes de confirmar.
- Retificação do edital: nova versão com diff (incluídos, removidos, mantidos). Assuntos mantidos preservam o histórico; os removidos são arquivados.
- Lei seca: para cada assunto, o texto oficial atualizado das normas citadas no edital ou ligadas ao tema, recortado nos artigos pertinentes, com o motivo da ligação, link oficial e leitura dentro do app.
- Matemática e raciocínio lógico: aula com método e exemplos resolvidos, e exercícios gerados com gabarito calculado, mesmo sem nenhuma fonte externa.
- Biblioteca com legislação oficial, livros do Wikilivros, materiais da Wikipédia (texto aberto, CC BY-SA) e, com chave, da Brave Search (só link e resumo). Cada material traz correspondência, confiabilidade, licença e data de verificação.
- Aulas: sem IA, montadas com os artigos da lei seca (ou trechos da fonte citada), pontos-chave e questões de lacuna. Com IA, completas e adaptadas ao aluno.
- Questões com feedback imediato, registro de confiança (metacognição), erro → flashcard automático, favoritos, filtros (assunto, dificuldade, origem, banca, situação), prática focada em erros e não respondidas, cadastro de questões próprias/oficiais/adaptadas.
- Origem sempre visível: oficial (com fonte), adaptada, gerada por IA, gerada da fonte, criada pelo aluno. Questões da IA nunca são apresentadas como oficiais.
- Revisões espaçadas FSRS (errei/difícil/bom/fácil) e gestão de flashcards.
- Planejamento adaptativo: meta diária nunca excedida, dias de estudo, intercalação, peso do edital, reforço de pontos fracos, simulado semanal, reta final sem conteúdo novo. Itens perdidos voltam para a fila (não se acumulam). Concluir, pular, mover, remover e adicionar manualmente (itens manuais são preservados).
- Simulados em 6 modos (diagnóstico, por disciplina, por assunto, completo proporcional ao edital, revisão de erros, adaptativo), com cronômetro, entrega automática, respostas salvas no navegador, resultado por disciplina e assunto, gabarito comentado, comparação com o anterior e probabilidade estimada com as limitações explicadas.
- Painel com "O que preciso estudar agora?" (com justificativa e opções de 15/30/60 min), "Continuar estudando", indicadores, pontos de atenção e mapa de atividade.
- Sala de estudos com Pomodoro (cada bloco concluído é registrado).
- Relatórios: domínio por assunto, acerto semanal, minutos por dia, calibração confiança × acerto, padrões de erro, falsa sensação de domínio, retenção estimada, evolução nos simulados.
- Gamificação que premia consistência e melhora real (sequência de dias, recuperação de conteúdo esquecido, assunto que melhorou de status), não cliques.
- **Caderno de erros** (`/app/erros`): questões erradas e ainda não acertadas depois, por disciplina, com a resposta certa e a fonte; imprimível (fundo branco, sem menu). A questão sai da lista quando é acertada de novo. `/app/session?modo=erros` (opcional `&materia=`) treina só esses erros.

### Dependem de credenciais

- **`ANTHROPIC_API_KEY`:** análise do edital por IA (sem chave: parser por regras, que acerta editais com estrutura numerada típica), OCR de PDF escaneado (sem chave, só imagens passam por OCR local com tesseract), aula completa com exemplos/analogias/pegadinhas, tutor por chat, avaliação do "explique com suas palavras", questões geradas para prática e simulados.
- **`BRAVE_SEARCH_API_KEY`:** busca em sites oficiais e de terceiros. Sem ela, só Wikipédia.

### Parciais / não implementadas

- **Cadernos de questões nomeados:** não há. Favoritos + filtros salvos na URL cumprem o papel por enquanto.
- **Pagamento/assinatura:** não há. Exige conta num provedor (Stripe, Mercado Pago, Asaas…).
- **Questões oficiais de provas anteriores:** o app não as busca nem gera (não há fonte aberta confiável e licenciada). Elas entram pelo cadastro manual ou pela importação da prova + gabarito oficial enviados pelo próprio aluno, sempre com fonte obrigatória.
- **Provedores de IA:** a interface é única, mas só o adaptador da Anthropic está implementado.

## Limitações conhecidas

- **Isolamento por usuário no nível da aplicação**, não por Row Level Security do Postgres: toda consulta filtra por `user_id` e toda leitura por id verifica o dono (há testes para isso). RLS nativo é o próximo passo de endurecimento.
- **Limite de tentativas em memória:** vale por processo. Com várias instâncias, troque por Redis/Upstash.
- **PGlite** é para desenvolvimento e uma única instância. Em produção use `DATABASE_URL`.
- **Uploads em disco local.** Para serverless, troque por armazenamento de objetos (S3/R2/Supabase Storage).
- O parser por regras pode errar em editais com layout muito diferente. A tela de revisão existe para isso, e os itens duvidosos vêm sinalizados.
- Questões "geradas da fonte" (sem IA) são lacunas tiradas de frases da lei seca ou do material. Servem para recordação ativa da letra da lei, não para simular o estilo da banca.
- **Português:** crase, concordância, acentuação e ortografia têm exercícios próprios; os demais assuntos (interpretação de texto, coesão, morfossintaxe, regência, colocação pronominal) ainda dependem do texto aberto e de lacunas. Interpretação de texto não tem como ser gerada sem IA.
- **Informática e arquivologia** têm exercícios próprios nos assuntos mais cobrados; assuntos fora dessa lista (ex.: sistemas operacionais, editores de texto, microfilmagem) dependem do texto aberto.
- **Sem exercícios próprios:** Atualidades (muda o tempo todo), Língua Inglesa, e assuntos fora das listas acima (ex.: Direito Tributário, Processo Civil, legislação específica do órgão). Esses usam lei seca, quando houver norma, e texto aberto.
- **Atualização legal:** os itens de Direito citam o dispositivo e devem ser revisados quando a lei mudar; a lei seca da aula vem sempre do texto oficial atualizado.
- **Demais matérias teóricas** dependem do texto aberto encontrado (Wikilivros/Wikipédia): a aula é feita de trechos citados e as questões são lacunas. A busca tira palavras genéricas do edital e só aceita páginas do Wikilivros cujo livro é da mesma disciplina, mas às vezes traz texto só complementar.
- **Catálogo de normas curado:** temas sem norma no catálogo (ou fora do mapa da CF) só recebem lei seca se o edital citar a norma pelo número. O mapa assunto → artigos da CF é heurístico.
- **Dependência do LegIn:** se a Câmara mudar a estrutura das páginas, a extração precisa de ajuste (há teste com fixture para detectar). O Planalto recusa conexões automatizadas e não é usado; nada é feito para contornar isso.
- A probabilidade de atingir a meta é uma estimativa estatística simples (normal sobre os últimos simulados). Não é previsão de aprovação, e a tela diz isso.

## Estrutura

```
migrations/           SQL versionado
src/app/(auth)/       cadastro, login, recuperação de senha
src/app/app/          área logada (painel, projetos, edital, aula, plano, questões, simulados, revisões, relatórios…)
src/components/       UI compartilhada
src/lib/ai/           provedor e agentes de IA
src/lib/edital/       extração, parser, análise, versões
src/lib/learning/     FSRS, domínio, planejador, simulado, recomendação, gamificação, analytics
src/lib/actions/      Server Actions (todas validam sessão e dono do recurso)
tests/, e2e/          vitest e Playwright
```

## Licença

[MIT](LICENSE)
