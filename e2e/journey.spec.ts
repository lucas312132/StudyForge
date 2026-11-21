import { expect, test, type Page } from "@playwright/test";

// Jornada principal no modo sem IA: cadastro → edital → revisão → plano → questão → correção → revisão espaçada.
const stamp = Date.now();
const email = `e2e-${stamp}@studyforge.test`;
const password = "senha-e2e-123";

async function signup(page: Page, mail: string) {
  await page.goto("/signup");
  await page.getByLabel("Nome").fill("Pessoa E2E");
  await page.getByLabel("E-mail").fill(mail);
  await page.getByLabel("Senha").fill(password);
  await page.locator('input[name="consent"]').check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await page.waitForURL("**/app/onboarding");
}

test("ciclo completo edital → plano → questões → correção → revisão", async ({ page }) => {
  await signup(page, email);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.waitForURL("**/app/projects");

  await page.getByLabel("Nome").fill("Projeto E2E");
  await page.getByRole("button", { name: "Criar e enviar edital" }).click();
  await page.waitForURL(/\/app\/projects\/[0-9a-f-]+\/import/);
  const projectUrl = page.url().replace(/\/import$/, "");

  await page.locator('input[type="file"]').setInputFiles("tests/fixtures/edital-ficticio.txt");
  await page.getByRole("button", { name: "Enviar e analisar" }).click();
  await page.waitForURL(/\/review\//);
  const confirm = page.getByRole("button", { name: "Confirmar estrutura e gerar plano" });
  await expect(confirm).toBeVisible({ timeout: 30_000 });
  await confirm.click();
  await page.waitForURL(projectUrl);
  await expect(page.getByText("Língua Portuguesa").first()).toBeVisible();

  // Painel com recomendação justificada
  await page.goto("/app");
  await expect(page.getByText("Próximo passo")).toBeVisible();

  // Plano respeita a meta diária (120 min padrão)
  await page.goto("/app/plan");
  const totals = await page.locator("text=/\\d+ \\/ 120 min/").allInnerTexts();
  expect(totals.length).toBeGreaterThan(0);
  for (const t of totals) expect(Number(t.split(" ")[0])).toBeLessThanOrEqual(120);

  // Cadastra uma questão certo/errado e responde errado
  await page.goto("/app/questions");
  await page.getByText("Cadastrar questão").click();
  await page.locator('select[name="nodeId"]').last().selectOption({ index: 1 });
  await page.locator('select[name="kind"]').selectOption("tf");
  await page.locator('textarea[name="stem"]').fill("Afirmação de teste criada no E2E para correção.");
  await page.locator('input[name="answer"]').fill("C");
  await page.locator('textarea[name="explanation"]').fill("A afirmação está correta por definição.");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText("Questão cadastrada.")).toBeVisible();

  await page.goto("/app/questions?mode=practice");
  await page.getByRole("radio", { name: "Errado" }).click();
  await page.getByRole("button", { name: "Responder" }).click();
  await expect(page.getByText("Incorreto")).toBeVisible();
  await expect(page.getByText("A afirmação está correta por definição.")).toBeVisible();

  // O erro virou flashcard para revisão espaçada
  await page.goto("/app/reviews");
  await expect(page.getByText("Afirmação de teste criada no E2E")).toBeVisible();
  await page.getByRole("button", { name: "Mostrar resposta" }).click();
  await page.getByRole("button", { name: /^Bom/ }).click();
  await expect(page.getByText(/Próxima revisão deste cartão/)).toBeVisible();

  // Isolamento: outro usuário não vê o projeto
  await page.getByRole("button", { name: "Conta" }).click();
  await page.getByRole("button", { name: "Sair" }).click();
  await page.waitForURL(/\/login|\/$/);
  await signup(page, `e2e-outro-${stamp}@studyforge.test`);
  // Com loading.tsx o streaming já começou com 200 quando o notFound() acontece: vale o conteúdo, não o status.
  await page.goto(projectUrl);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByText("Projeto E2E")).toHaveCount(0);
});

test("rotas protegidas exigem login", async ({ page }) => {
  await page.goto("/app/plan");
  await expect(page).toHaveURL(/\/login/);
});
