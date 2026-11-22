/** Erro com mensagem escrita para o usuário. Qualquer outro erro vira mensagem genérica (o texto técnico vai só para o log). */
export class UserError extends Error {}

export const userMessage = (e: unknown, fallback = "Ocorreu um erro inesperado. Tente novamente.") =>
  e instanceof UserError ? e.message : (console.error(e), fallback);
