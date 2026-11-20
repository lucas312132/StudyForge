# O que foi feito durante a noite

Registro das melhorias feitas sem supervisão, na ordem. Cada item foi testado (testes automáticos e/ou navegador) antes de passar ao próximo.

1. **Importar prova anterior** (`/app/questions/import`): prova + gabarito oficial do próprio aluno → revisão item a item → questões "Prova oficial" com fonte. Não duplica ao reimportar; o formulário não perde o texto colado se der erro.
2. **Excluir questão** no Banco de questões (com confirmação), para corrigir importações erradas. As tentativas da questão saem junto e o domínio do assunto é recalculado; simulados em andamento ignoram questões excluídas.
3. **Refazer prova anterior** (Simulados): as provas importadas aparecem agrupadas por "Banca · Prova · Ano"; um clique monta o simulado com as mesmas questões, na ordem original e com tempo sugerido (1,5 min por item Certo/Errado, 3 min por múltipla escolha, editável).
4. **Raio-X: prova real × plataforma**: com amostra mínima (10 respostas de cada lado), compara o seu acerto nas questões de provas anteriores com o das questões da plataforma e avisa quando a prova real está mais difícil (10+ pontos abaixo). Sem prova importada, convida a importar.
5. **Importador: texto-base do Cebraspe**: blocos como "Texto 1A1-I … julgue os itens a seguir." são separados do item anterior (antes ficavam colados nele) e anexados a cada item do grupo, até o próximo texto. Linhas quebradas no meio de frase pelo PDF não são confundidas com título. Na revisão, o texto aparece em "Texto-base anexado ao item"; o assunto é sugerido só pelo enunciado do item. Gabarito em tabela com rótulos ("Item 1 2 3 / Gabarito C E C") também é lido.
6. **Revisão no celular** das telas novas (importar, Raio-X, Banco de questões, Simulados): sem rolagem lateral a 375 px.
7. **Reta final**: quando a data da prova está a 14 dias ou menos, a sessão não abre assunto novo e dá mais espaço a erros, revisões e questões de provas anteriores (aviso "Reta final" no início). Só testado por teste automático: o projeto de teste não tem data de prova.
8. **Tamanho da sessão**: `?tamanho=5|10|20` (links "rápida / normal / longa" no fim da sessão); as cotas de cada tipo de item escalam junto.
9. **Acessibilidade**: a correção de cada questão na sessão é anunciada a leitores de tela (`role="status"`).
10. **Caderno de erros** (`/app/erros`, no menu e no Raio-X): toda questão que você errou e ainda não acertou depois, agrupada por disciplina, com a sua resposta, a certa, a explicação e a fonte. Ao acertar a questão de novo, ela sai da lista. Botão "Imprimir / salvar PDF" para ler antes da prova.
11. **Refazer só os erros**: no Caderno de erros, "Refazer só os erros" monta uma sessão só com os erros pendentes (ou só os de uma disciplina, pelo link "refazer" ao lado dela). O gabarito e a explicação só vão para o navegador depois da resposta.
12. **Impressão**: ao imprimir qualquer página do app, o menu some e o fundo fica branco com texto preto, mesmo no tema escuro.

## Verificação final

`tsc`, `eslint`, 86 testes automáticos, `next build` e os 2 testes de ponta a ponta (Playwright) passaram depois da última mudança.

## Não verificado

- Reta final e gráfico de evolução do Raio-X: só por teste automático (o projeto local não tem data de prova nem semanas suficientes de respostas).
- Importação com PDFs reais de bancas: testada com provas fictícias em texto; layouts de PDF muito diferentes podem precisar de ajuste na revisão.
- Impressão: confirmei que a regra está no CSS do build, mas não imprimi de fato.
