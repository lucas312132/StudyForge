import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata = { title: "Política de privacidade" };

// Modelo inicial — deve ser revisado por assessoria jurídica antes de uso comercial.
export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 text-sm leading-relaxed">
      <Link href="/">
        <Logo />
      </Link>
      <h1 className="mt-8 text-2xl font-semibold">Política de privacidade</h1>
      <p className="mt-2 text-muted">Modelo inicial, sujeito a revisão jurídica.</p>
      <h2 className="mt-6 font-medium">Dados tratados</h2>
      <p className="text-muted">Nome, e-mail, senha (armazenada apenas como hash scrypt), documentos enviados (editais), histórico de estudo, respostas e preferências.</p>
      <h2 className="mt-6 font-medium">Finalidade (LGPD art. 7º, V)</h2>
      <p className="text-muted">Executar o serviço contratado: analisar o edital, montar o plano, ensinar, avaliar e acompanhar seu desempenho.</p>
      <h2 className="mt-6 font-medium">Compartilhamento</h2>
      <p className="text-muted">
        Quando a IA está habilitada, trechos do edital e do seu histórico de estudo são enviados ao provedor de IA configurado apenas para gerar a resposta solicitada. Buscas de materiais enviam apenas o nome do
        assunto às APIs de pesquisa. Nenhum dado é vendido.
      </p>
      {process.env.AI_PROVIDER === "gemini" && (
        <p className="mt-2 text-muted">
          A leitura do edital por IA usa o Gemini, do Google. Na camada gratuita, o Google pode usar o documento enviado para melhorar os produtos dele, e pessoas podem revisá-lo. Por isso, envie só o
          edital (documento público), nunca documentos com seus dados pessoais.
        </p>
      )}
      <h2 className="mt-6 font-medium">Seus direitos</h2>
      <p className="text-muted">
        Em Configurações você pode exportar todos os seus dados (portabilidade) e excluir sua conta com todos os dados associados (eliminação). Dúvidas: contate o controlador indicado pelo operador desta instância.
      </p>
      <h2 className="mt-6 font-medium">Segurança</h2>
      <p className="text-muted">Sessões com cookies httpOnly, isolamento de dados por usuário em todas as consultas, validação de arquivos por conteúdo e limites de uso.</p>
    </div>
  );
}
