import { LegalDocumentScreen } from "../src/components/legal/LegalDocumentScreen";
import { markRender } from "../src/observability/perf";

// perf-check: ignore-measure -- static legal content performs no asynchronous loading.

export default function PrivacyPolicyScreen() {
  markRender("screen.privacy.render.root");
  return (
    <LegalDocumentScreen
      title="Política de Privacidade"
      updatedOn="27 de novembro de 2026"
      summary="O Go Atleta trata dados de atletas, responsáveis e profissionais somente para operar a plataforma esportiva, proteger as contas e prestar os serviços solicitados."
      sections={[
        {
          title: "Responsável pelo tratamento",
          paragraphs: [
            "Gustavo Ribeiro dos Santos, CNPJ 64.773.775/0001-82, opera o Go Atleta. Para assuntos de privacidade, escreva para uniquexperieence@gmail.com.",
          ],
        },
        {
          title: "Dados tratados",
          paragraphs: ["Os dados tratados dependem do seu perfil, da sua relação com a organização esportiva e dos recursos utilizados."],
          bullets: [
            "O cadastro pode incluir nome, e-mail, identificador de conta, telefone, endereço, data de nascimento e CPF. Para vincular um responsável, a organização pode registrar nome, parentesco e contato.",
            "Professores e organizações registram matrículas, presenças, treinos, observações e evolução esportiva. Para continuar uma chamada sem internet, o aplicativo guarda dados da turma e marcações no aparelho e sincroniza as alterações quando a conexão volta.",
            "A ficha de saúde permite informar condições de saúde, medicamentos em uso e restrições relevantes à atividade física. Esses dados ajudam o profissional responsável a adaptar a participação nos treinos.",
            "Se a organização gerencia mensalidades no Go Atleta, o app trata valores, vencimentos, cobranças e registros de recebimento. Quando a organização conecta o Asaas, o app pode consultar os dados de clientes e cobranças nesse provedor. O link de pagamento, quando disponível, abre a página do provedor.",
            "Ao adicionar uma foto de perfil ou anexar um arquivo a um evento, você envia esse conteúdo para armazenamento e consulta por quem tem acesso ao perfil ou evento.",
          ],
        },
        {
          title: "Finalidades e bases legais",
          paragraphs: [
            "Os dados são usados para executar o serviço contratado ou solicitado, cumprir obrigações legais, proteger contas e atender interesses legítimos compatíveis com a operação esportiva. Quando necessário, solicitamos consentimento específico.",
          ],
        },
        {
          title: "Serviços que recebem dados",
          paragraphs: [
            "Ao buscar o local de uma unidade, o texto digitado é enviado ao Google Maps ou, quando a busca do Google não está configurada, à Geoapify. O Go Atleta guarda a referência que a coordenação confirmar: o identificador do Google Maps, as coordenadas de um resultado da Geoapify ou o link informado pela coordenação. O identificador também é usado para consultar o endereço ao abrir uma ficha vinculada que ainda não tem endereço próprio. A opção de abrir no Google Maps envia a referência do local ao Google.",
            "Na unidade com prévia automática da foto habilitada, o identificador vinculado é enviado ao Google ao confirmar o local na busca. A foto consultada aparece temporariamente com os créditos do Google. A capa própria enviada e os contatos cadastrados pela coordenação são salvos no perfil da unidade.",
            "Ao confirmar a abertura do Google Maps na ficha da busca, o endereço publicado da unidade ou da instituição é enviado ao Google para localizar o lugar.",
            "O Go Atleta usa o Supabase para autenticar contas, guardar registros e armazenar arquivos. Fornecedores de hospedagem, segurança e monitoramento apoiam a operação do serviço.",
            "Se você usar o ditado, o servidor envia o áudio à OpenAI para transcrição. Quando um pedido ao assistente usa um modelo da OpenAI, o serviço envia o texto do pedido e o contexto selecionado para produzir a resposta.",
            "Quando a organização habilita mensagens pelo WhatsApp, a Meta pode receber o telefone e o conteúdo necessário à entrega. Se você habilitar notificações, um identificador da instalação permite ao serviço Expo encaminhar os avisos ao seu aparelho.",
            "Registros de acesso, eventos de auditoria e informações do dispositivo ajudam a proteger as contas. Quando o diagnóstico de falhas estiver habilitado, o Sentry pode receber registros técnicos, a versão do aplicativo e o identificador do usuário para investigar erros.",
          ],
          links: [
            { label: "Política de Privacidade da Geoapify", href: "https://www.geoapify.com/privacy-policy/" },
            { label: "Política de Privacidade do Google", href: "https://policies.google.com/privacy" },
          ],
        },
        {
          title: "Compartilhamento e retenção",
          paragraphs: [
            "A instituição pode publicar endereço, foto e telefone próprios e das unidades que escolher exibir na busca. Qualquer pessoa com uma conta conectada pode ver os campos publicados antes de pedir vínculo. Quando a foto está hospedada fora do Go Atleta, o dispositivo a carrega diretamente do endereço fornecido pela instituição.",
            "A administração da instituição também pode publicar uma foto e uma capa no perfil. Essas imagens aparecem na busca para contas conectadas e ficam armazenadas no Go Atleta.",
            "Não vendemos dados pessoais. O acesso é limitado à organização responsável, usuários autorizados e fornecedores indispensáveis. Mantemos os dados pelo tempo necessário à prestação do serviço, a obrigações legais e à proteção de direitos, eliminando ou anonimizando quando aplicável.",
          ],
        },
        {
          title: "Direitos do titular",
          paragraphs: [
            "O titular pode solicitar confirmação, acesso, correção, portabilidade, informação sobre compartilhamento, revisão, oposição ou eliminação, conforme a LGPD. Solicitações podem ser enviadas ao contato de privacidade acima.",
            "Você pode solicitar a exclusão da conta pelo perfil no aplicativo ou pelo canal externo indicado abaixo. A página explica como confirmar sua identidade e como são tratados os registros que a instituição esportiva administra.",
          ],
          contact: {},
          links: [{ label: "Como pedir a exclusão de dados", href: "/data-deletion" }],
        },
      ]}
    />
  );
}
