# Atletas, equipe e famílias

O perfil institucional reúne turmas de treino e participações esportivas. Cada participação identifica uma modalidade e, quando houver, sua equipe ou categoria. A coordenação pode ajustar uma ficha ou configurar quais participações um plano da Rede atribui aos atletas vinculados a ele. [Fluxo de conferência dos planos](../../operations/importacao-documentos-atletas.md).

Leitura do código em 05/10/2026, base `d5120cff`. Descreve implementação local;
evidência de publicação em documentos antigos não foi revalidada neste trabalho.

## Responsabilidades e entradas

**Interesses esportivos** reúne preferências pessoais selecionadas no perfil do atleta. As modalidades do plano ou de turmas ativas aparecem primeiro. Salvar um interesse atualiza apenas as preferências dessa ficha na organização.

Na importação de planos da Rede, a coordenação pode configurar as turmas de um plano após salvar suas atividades. A seleção explícita identifica a equipe e a agenda. A prévia inclui a matrícula somente quando a regra indica uma única turma compatível com horário cadastrado. Mais de uma opção ou um vínculo encerrado exige conferência. Configurar a regra vale para novos vínculos de plano e preserva as matrículas existentes.

Na aba **Esporte**, as participações aparecem dentro dos respectivos planos. As avulsas têm uma seção própria. A agenda usa turmas ativas da organização compatíveis com a modalidade e a categoria da participação. Quando o vínculo não permite identificar a turma, a ficha mostra **Horário a definir**. Os menus do plano e da participação oferecem as respectivas ações de desvínculo e retirada.

No elenco da turma, o nome abre diretamente o perfil institucional do atleta no contexto do professor ou da coordenação. A edição por abas usa a ficha completa e preserva o rascunho ao navegar entre seções. [Padrão do formulário](../../ui/FORM_SETTINGS_PATTERNS.md#edição-do-aluno-pelo-elenco). Na aba Matrícula, o resumo financeiro aparece ao lado dos dados do vínculo em telas largas e abaixo em telas compactas. A consulta de planos usa a permissão financeira da organização e apresenta apenas os acordos ativos ou pausados do aluno em edição.

Manter o cadastro institucional do atleta, matrícula, perfil e acesso de login;
apresentar perfis da equipe; administrar convites e relações familiares com capacidades
explícitas. Leia ao alterar cadastro/importação, ficha da pessoa, vínculos ou troca de filho.

Na Home, a lupa do aluno oferece atalhos do próprio perfil e aulas da semana
já carregadas na tela. Na família, Agenda
e Pagamentos dependem das capacidades do vínculo selecionado. A Home familiar usa o calendário semanal e o cartão da Home do atleta com a agenda publicada na projeção do vínculo. O seletor mantém atleta e instituição ativos. A frequência e os atalhos respeitam as capacidades desse vínculo. A Agenda familiar reutiliza os controles de calendário da Agenda padrão com as atividades futuras publicadas para o vínculo. Meu perfil usa a identidade da própria sessão e separa os vínculos e as configurações da conta. A edição do nome usa a operação canônica da conta. O acesso a mensalidades continua sendo definido por vínculo.

| Arquivo principal | Responsabilidade atual |
| --- | --- |
| [students/index.tsx](../../../app/students/index.tsx), [screens/students](../../../src/screens/students/) | Lista, cadastro, edição, importação e ações operacionais. |
| [db/students.ts](../../../src/db/students.ts) | Persistência, projeções, matrícula, cache escopado e status operacional. |
| [StudentProfilePage.tsx](../../../src/screens/students/StudentProfilePage.tsx), [StaffProfilePage.tsx](../../../src/screens/coordination/StaffProfilePage.tsx) | Perfis de atleta/equipe compostos sobre [PersonProfilePage](../../../src/screens/profiles/PersonProfilePage.tsx). |
| [student-list-status.ts](../../../src/screens/students/application/student-list-status.ts), [student-login-access.ts](../../../src/screens/students/application/student-login-access.ts) | Estado do cadastro e indicador de acesso de login independentes. |
| [student-invite.ts](../../../src/api/student-invite.ts), [trainer-invite.ts](../../../src/api/trainer-invite.ts) | Transporte dos convites legados de atleta e equipe. |
| [student-relationship-invite.ts](../../../src/api/student-relationship-invite.ts) | Convites, recibos, relações, permissões, revogação e resumo familiar por atleta. |
| [family-access-request.ts](../../../src/api/family-access-request.ts), [family-invite](../../../app/family-invite/) | Solicitação familiar e consumo explícito de convite. |
| [family-access.ts](../../../src/api/family-access.ts), [useFamilyOverview.ts](../../../src/screens/family/useFamilyOverview.ts) | Projeções autorizadas, seleção por relação e descarte de respostas antigas. |
| [screens/family](../../../src/screens/family/), [student/profile/index.tsx](../../../app/student/profile/index.tsx) | Início, agenda, pagamentos e perfil do contexto selecionado; perfil próprio do atleta com edição na aba Configurações, mantendo rascunho entre abas. `/student/profile/settings` abre diretamente essa aba. |
| [student-photo-storage.ts](../../../src/api/student-photo-storage.ts), [student-self-photo.ts](../../../src/api/student-self-photo.ts) | Armazenamento/foto e RPC `set_my_student_photo`. |
| [family/athlete.tsx](../../../app/family/athlete.tsx), [FamilyAthleteEditor.tsx](../../../src/screens/family/FamilyAthleteEditor.tsx), [family-athlete-profile.ts](../../../src/api/family-athlete-profile.ts) | Perfil do atleta e operações de edição pelo responsável, sob o vínculo ativo. |

Em **Perfil → Vínculos**, o responsável toca no nome do atleta para abrir o perfil, quando o vínculo concede acesso.
**Vincular outro atleta → Quero me inscrever** mostra as ofertas publicadas para
inscrição na instituição escolhida. A fila da coordenação mostra o plano junto
ao pedido de vínculo.
**Configurações** reúne nome e telefone. A edição da foto começa no avatar.
A permissão **Dados de saúde** em Acessos familiares
libera também condições, medicamentos e observações. A edição usa permissões
do vínculo no servidor e só grava campos alterados, com controle de concorrência.
Veja o [contrato de edição familiar](../../operations/family-access-package.md#cadastro-do-atleta-e-planos-familiares).

## Responsáveis no cadastro

O CPF do responsável principal aparece mascarado em **Editar perfil → Responsáveis**. A coordenação pode revelar o número quando o cadastro tem uma cópia criptografada. A revelação exige autorização administrativa na organização da ficha e registra o acesso. O editor volta a mascarar o número ao sair da aba.

Em **Editar perfil → Responsáveis**, a coordenação pode acrescentar um familiar à ficha existente. Cada responsável adicional tem nome completo e identificação por CPF. A ficha exibe somente o final do documento. O cadastro do familiar é independente dos convites de acesso, das matrículas e das chamadas. Veja o [fluxo de documentos](../../operations/importacao-documentos-atletas.md).

## Histórico de turmas na ficha

Na aba **Turmas**, professor e coordenação consultam as matrículas do atleta por ID na organização ativa. A ficha agrupa as matrículas em atuais e anteriores. Uma matrícula encerrada prevalece sobre o campo legado de turma principal. O perfil próprio usa a função `get_my_student_class_history`, limitada ao cadastro vinculado à sessão. A lista mostra os nomes das turmas e a unidade, sem atribuir datas de transferência.

## Contratos a preservar

- Tocar no avatar próprio abre câmera e galeria quando ainda não há foto. Com foto,
  abre a visualização. O lápis dá acesso às mesmas opções com recorte ajustável
  antes de salvar. A lixeira pede confirmação para remover.
- Confirmar o celular atualiza o contato da conta e mantém o rascunho. O atleta
  grava CPF e gênero na própria ficha ao tocar em **Salvar**. O CPF volta
  mascarado. Outros campos da ficha seguem as permissões institucionais e
  continuam em edição quando o servidor recusa a gravação.
  A [migração da atualização do titular](../../../supabase/migrations/20261205015839_student_self_personal_profile.sql)
  foi aplicada ao Supabase de produção em 04/12/2026.
  [Padrão do editor](../../ui/FORM_SETTINGS_PATTERNS.md).
- Na edição institucional, os campos de saúde são comparados com a ficha carregada.
  Alterar o nome não reenvia campos de saúde que ficaram iguais.
- Em Gestão, o diálogo Convidar pessoa usa o gerenciamento de foco do ModalSheet.
  Ao fechar o formulário, o foco retorna ao botão que o abriu.
- Na lista de Atletas, Adicionar em Acessos familiares abre uma etapa dentro do painel.
  O foco vai ao e-mail e volta a Adicionar ao sair da etapa. Ao gerar o convite,
  o link fica disponível para copiar antes de retornar à lista.
- Em Meu perfil, o responsável pode gerar outro convite de atleta para o vínculo em uso.
  O servidor cancela o convite anterior de responsável para o mesmo cadastro e instituição ao criar o novo, mesmo com outro e-mail.

- Home e Agenda da Família oferecem nova tentativa no vínculo ativo. Somente
  falha transitória identificada permite manter um resumo do mesmo vínculo.
  [Revisão por abas](../../ui/REVISAO_POR_ABAS_LOTE_2_2026-11-13.md).

- Em 25/10, listas usam `StudentDirectoryRecord` (16 colunas de cadastro) e
  turmas/sinais usam `ClassStudentRecord` (5 colunas), com paginação integral de
  500, cache separado e sem substituir o leitor FULL de exportação/domínio.
  A ficha completa baixa ao abrir, opção escolhida pelo usuário; loading/erro
  não montam editor com dados parciais. Ficha já sincronizada permanece offline;
  primeira abertura exige conexão, salvo FULL legado disponível. Cache por ID
  sanitiza finanças; tombstone impede reviver ficha alterada do FULL legado,
  preservando as demais. Salvar relê a ficha canônica antes de fechar; seleção,
  foco, identidade e geração descartam respostas antigas. [Contrato e evidências](../../operations/performance-lists-memory-local-2026-10-25.md).
- URLs assinadas de fotos mantêm TTL de 50 minutos, limpeza de expiradas e LRU
  limitado a 512 entradas; acesso, fila compartilhada e grants continuam escopados.
- Em 24/10/2026, diretório e aniversários passaram a ler todas as páginas, sem
  gravar listas parciais no cache. A retomada usa cursor `(name,id)`, comparado pelo
  PostgreSQL, e índice aditivo por organização/nome/ID testado só no banco isolado.
  Organização explícita autorizada do aluno/família
  pode diferir da ativa; a guarda fixa a sessão e o workspace inicial contra mudanças.
  Fotos do diretório/turmas são solicitadas por página/visibilidade, com fila de seis
  e grants separados por contexto. [Medições e limites locais](../../operations/performance-stress-local-2026-10-24.md).

- Cadastro ativo/inativo, matrícula, vínculo de login e condição financeira são
  dimensões diferentes. Não deduzir acesso pela presença de telefone ou e-mail na ficha.
- Em Alunos da turma, o filtro Ativos/Inativos segue a matrícula. Em Mais filtros,
  Frequência utiliza a mesma [regra de acompanhamento por turma](aulas-presenca.md) da ficha individual.
- Na ficha da turma, **Reativar aluno** pede confirmação. A reativação da matrícula
  vale para todas as turmas vinculadas e usa a mesma operação da Gestão.
- Na lista da turma, a reativação em lote considera somente as matrículas inativas
  da seleção. A confirmação informa quantos alunos voltarão às chamadas.
- Leituras equivalentes pendentes de `getStudents` compartilham somente a tarefa
  base sanitizada, por sessão/token/geração/organização. Hidratação financeira é
  separada e exclusiva dos chamadores habilitados; cada consumidor recebe cópias.
  Escritas canônicas invalidam a tarefa e retomam a leitura, com orçamento finito;
  troca de identidade ou workspace rejeita o resultado. A tarefa sai do mapa ao
  concluir a base, sem acrescentar TTL ao diretório. [Segunda rodada local](../../operations/performance-global-startup-round2-local-2026-10-24.md).
- A gestão operacional usa inativação. Não reintroduzir exclusão permanente em
  Gestão/turma nem apagar atletas ao remover uma turma com vínculos.
- Dados financeiros são hidratados pela projeção autorizada; o cache geral guarda
  atletas sem esse estado sensível. Ausência de permissão não deve quebrar o cadastro.
  `getStudents({ includeFinancial: false })` permite à lista de turmas pular essa
  hidratação; o padrão continua habilitado. Campos, ordem, cache sanitizado e
  guardas de identidade/geração/organização permanecem iguais. A opção não atribui
  um estado financeiro calculado nem muda a autorização.
- Tipos `athlete`, `guardian`, `payer`, `viewer` têm capacidades explícitas.
  [relationship-presets.ts](../../../src/family/application/relationship-presets.ts) mantém saúde/consentimento
  desabilitados e exige leitura financeira quando `canPay` estiver ativo.
- Um vínculo familiar não adiciona cargo em `organization_members`; o vínculo do
  próprio atleta mantém a compatibilidade com `students.student_user_id`.
- Convites têm criação, validação e consumo separados. Preservar destinatário,
  expiração, revogação, idempotência e recibo; não transferir automaticamente outra conta.
- Preferência de filho/papel não cria permissão. A visão familiar deriva de
  `get_my_student_contexts_v1`, `get_my_family_overview_v1` e `get_my_family_finance_v1`.
- O hook de resumo familiar associa resultado a `relationshipId` e geração da requisição;
  trocar de filho não pode exibir o resultado atrasado do contexto anterior.

## Decisões atuais e limites

- Refino de composição de Aluno/Família em 30/10: cards e ações usam métricas
  operacionais sem alterar capacidades, consultas ou regras do vínculo. A
  [rodada local de composição](../../ui/CONSISTENCIA_ALUNO_FAMILIA_2026-10-30.md)
  separa implementação, 22 pares novos e conferência sobre Supabase real local
  com dados sintéticos, incluindo vínculo financeiro permitido/restrito.
  Não equivale a aceite global ou validação hospedada.

- Agenda do atleta reutiliza o calendário mensal de `app/calendar.tsx` em modo
  de leitura, alimentado exclusivamente pela turma vinculada via `classId` e
  organização do atleta em `app/agenda/index.tsx`. Mudança de vínculo descarta
  dados e estado anteriores. Sem consultas gerais de turmas, planos, eventos ou
  pausas de gestão nesse modo; parâmetros `openApply` não abrem ações de equipe.
  Treinos abrem `/student-plan` e a exportação ICS do vínculo foi preservada.
  Em 26/10/2026, mês, dia com treino e abertura/retorno conferidos no localhost;
  10 testes de leitura, navegação, erro e seleção passaram, assim como tipos e
  org-scope. Exportação acompanha o mês exibido. Prints privados em
  `.tmp/coord-shortcuts/atleta/`. Sem publicação.
- Responsável sem convite foi exercitado com cadastro, OTP, solicitação,
  conferência e aprovação reais no Supabase/Mailpit locais em 25/10/2026.
  Vínculo familiar preservou o login próprio da atleta e não criou papel de equipe;
  [20 capturas, escopo e limites](../../operations/entry-guardian-local-2026-10-25.md).
- O perfil compartilhado é composição visual; autorização permanece nas APIs/RPCs e
  capacidades de cada consumidor. A aba financeira do atleta exige `canViewFinance`.
- Aluno, professor e coordenação editam o próprio perfil na aba Configurações,
  abaixo da mesma capa. Links de configurações por papel continuam compatíveis;
  perfis de outras pessoas permanecem separados dos controles da própria conta.
- Reconciliação automática é restrita à identidade verificada e recarrega sob RLS;
  ver [acesso e organizações](acesso-organizacoes.md).
- A fundação familiar distingue RPC ausente de falhas de acesso/transporte.
  Não transformar indisponibilidade em uma lista vazia que pareça autorizada.
- Fotos, importação e exportação precisam preservar organização, privacidade e o
  vínculo existente. Não tratar a importação como autorização de acesso ao aplicativo.
- A [importação de documentos](../../operations/importacao-documentos-atletas.md) distingue CPF e RG do atleta e CPF do responsável. A central permite buscar e filtrar, conferir a mudança mascarada por ficha, consultar pendências por motivo e baixar o resultado após a confirmação.

## Documentação existente e precedência

- [Pacote familiar](../../operations/family-access-package.md): desenho implementado,
  fixtures e evidências de setembro; lista também gates pendentes e tentativas antigas.
  Suas frases de autorização/publicação não autorizam executar ações agora.
- [Reconciliação do atleta](../../qa/student-access-reconciliation.md): contrato e
  validações registradas; contagens, versão de Edge e produção são histórico datado.
- [Contato de segurança](../../operations/security-contact-verification.md): separa
  e-mail alternativo confirmado do login/recuperação; evidência remota é datada.
- [Mockup de equipe](../../ui/mockups/equipe-profile.md): referência de design;
  implementação atual é `StaffProfilePage`/`PersonProfilePage`, não o HTML do mockup.

## Validação relevante

Nesta organização documental: inspeção estática, sem executar testes do app ou SQL.

- [Testes de estudantes](../../../src/screens/students/application/__tests__/): estado,
  duplicidades, exclusão operacional, perfil e indicadores; [testes de banco](../../../src/db/__tests__/)
  incluem matrícula, privacidade financeira e preservação ao excluir turma.
- [Testes familiares](../../../src/screens/family/__tests__/), [testes de API](../../../src/api/__tests__/)
  e [family_access_requests.sql](../../../supabase/tests/family_access_requests.sql) cobrem contratos de vínculo.
- Para mudanças de vínculo, usar nível de dados/segurança da [escada](../../operations/validation-ladder.md)
  e testar aceitação autenticada, conta incorreta, revogação e troca de contexto.

## Continuidade local do inventário · 13/11/2026

Diretório distingue erro de leitura de lista vazia, oferece repetição e só apresenta dados do escopo vigente. Seletor familiar usa diálogo com retorno de foco após a saída. O shell mantém o controle de atualização montado e o desabilita sem handler do vínculo, evitando remontar o seletor ao trocar permissões. Perfil próprio pode fornecer uma ação no cabeçalho sem mudar o perfil de terceiros.
[Escopo, evidências e limites](../../ui/REVISAO_INVENTARIO_RESTANTE_2026-11-13.md).

Em 14/11/2026, Agenda do Aluno oferece nova tentativa na leitura da turma
vinculada. Mantém mês, dia e busca, sem remontar o calendário; o escopo e a
guarda de resposta obsoleta permanecem. Falha não equivale a treino inexistente.
Na seleção de alunos da turma, Escape fecha Mover preservando IDs e só encerra
a seleção fora de diálogos/menus. [Provas locais](../../ui/REVISAO_TELAS_ATUAIS_2026-11-14.md).

A continuação de 14/11 confere nome repetido na lista interna atual: Revisar
abre o editor; Manter conserva o recibo local existente, sem fundir cadastros.
Papéis/rótulos permitem teclado mantendo a composição. Utilidades de importar
e exportar pertencem ao diretório geral; não foi encontrada uma entrada atual
delas na lista interna. [Evidência e limites](../../ui/PENDENCIAS_ATUAIS_2026-11-14.md).
