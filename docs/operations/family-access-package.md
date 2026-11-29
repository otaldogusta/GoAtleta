# Acesso de atletas e responsáveis — pacote local

Atualizado em 14/09/2026. **Implementação local em validação, não liberada em produção.**

## O que foi implementado

- Entrada em `/pending` com intenção explícita atleta/responsável, nome do atleta e parentesco. `returnTo` não classifica o pedido. Sem pré-cadastro, plano comercial ou matrícula automática.
- Fila familiar separada da equipe. Revisão consulta somente cadastros da instituição do pedido, exige seleção explícita e explica aprovação bloqueada. Erros preservam seleção; tentativas incertas reutilizam a chave de idempotência.
- Correção explícita e auditada de pedidos antigos da equipe para atleta/responsável; não concede acesso. A pessoa também pode corrigir seu pedido na entrada.
- Responsável ativo pode criar link identificado para o atleta do próprio vínculo. Em Meu perfil, Gerar outro convite reabre o campo de e-mail. A RPC mantém um único convite pendente de responsável por cadastro e instituição, mesmo entre responsáveis distintos e e-mails diferentes. A revogação anterior e a criação do novo convite são atômicas. A migração local consolida pendentes antigos e prioriza o link mais recente que ainda pode ser usado. O destinatário passa pela confirmação de identidade existente.
- Aprovação familiar transacional, sem inclusão em `organization_members`, sem criação de atleta ou mudança de turma. Compatibilidade `student_user_id` somente para atleta.
- Convite não transfere cadastro vinculado. Vínculo do emissor revogado impede consumo; permissões existentes são preservadas. Conflito com outra conta gera notificação deduplicada para a coordenação, sem consumir o convite ou transferir acesso.
- Preferência de contexto após consumo de convite só muda depois de recibo confirmado. Troca de contexto familiar existente foi preservada.

## Arquivos centrais

- `supabase/migrations/20260914051017_family_access_requests.sql` — aditiva; não aplicada remotamente.
- `src/api/family-access-request.ts`, `organization-access-requests.ts`, `student-relationship-invite.ts`.
- `app/pending.tsx`, `app/family-invite/[token].tsx`.
- `src/screens/coordination/AthleteAccessRequestRow.tsx`, `useAthleteAccessReview.ts`, `CoordinationPeopleWorkspace.tsx`.
- `src/screens/family/FamilyAccessIntentFields.tsx`, `GuardianAthleteInvite.tsx`, `FamilyProfileScreen.tsx`, `FamilyInviteIdentitySummary.tsx`.
- Edge Functions `create-student-relationship-invite` e `claim-student-relationship-invite` — alterações em arquivos locais, sem publicação.

## Prints e alcance real da evidência

`http://localhost:8081/family-access-preview` reutiliza os componentes visuais com dados fictícios e callbacks sem gravação. Só renderiza em desenvolvimento web no loopback. Não é um fluxo autenticado nem prova de autorização.

1. Entrada: `artifacts/design-qa/family-access/entry-light-390x844.png`.
2. Coordenação: `artifacts/design-qa/family-access/coordination-dark-1440x1024.png`.
3. Responsável: `artifacts/design-qa/family-access/guardian-dark-390x844.png`. A troca de filhos nesta prévia é uma fixture; a aplicação mantém o seletor familiar existente.
4. Convite do atleta: `artifacts/design-qa/family-access/athlete-preview-window.png`. Resumo visual compartilhado com o convite real; **aceitação e navegação autenticada ainda pendentes**.

As primeiras três regiões têm 18 capturas: 390×844, 834×1194 e 1440×1024, claro/escuro, sem overflow horizontal detectado. A quarta foi capturada na janela padrão; a matriz responsiva completa dessa jornada permanece pendente. Arquivos `athlete-invite-detail`, `athlete-invite-preview` e `athlete-dark-390x844` são diagnósticos de escala da ferramenta, não evidências aprovadas.

## Verificações executadas

- 38 testes focados em cinco suítes de entrada, contratos e ações. Testes adicionais de hooks confirmam bloqueio de clique repetido, manutenção do rascunho e reutilização de chave após falha.
- `node scripts/validation/family-requests-sql.mjs`: PostgreSQL isolado via PGlite, migrações reais sobre schema mínimo de teste, transação com savepoints e rollback. Cobre irmãos, múltiplos responsáveis/instituições, destinatário incorreto, expiração, revogação, emissor revogado, replay, preservação de permissões e ausência de cargos de equipe.
- Typecheck, org-scope e perf-hygiene strict passaram.
- Build web passou; avisos de resolução de exports de expo-font/react-dom permanecem.
- Diff check passou, com avisos CRLF/LF em arquivos do worktree.

## Gates que impedem considerar o pacote completo

### Tentativa de publicação autorizada — 14/09

Atualização após upgrade: Auth remoto voltou a responder HTTP 200 e a coordenação autenticada carregou no localhost. O bloqueio de cota deixou de impedir a validação. Nenhuma configuração de gastos foi alterada pelo agente.

O modo `--browser` do harness prepara conta e convite fictícios e mantém os serviços isolados durante o teste. A inicialização do Expo separado na porta 8082 com configuração exclusiva de QA foi bloqueada pela ferramenta; não foi contornada. Portanto a aceitação pelo navegador e a troca de contexto ainda não foram exercitadas. Os cinco containers temporários desta tentativa foram parados; o localhost 8081 e seus dados/configuração foram preservados.

O script `family-access-local-api.cjs` agora também executa os dois entrypoints reais no Edge Runtime local, contra Auth/PostgREST e a cópia isolada. Passaram criação, destinatário incorreto, emissor sem autorização, expiração, revogação, aceitação e replay. O teste não equivale à aceitação pelo navegador nem valida o runtime remoto. Serviços temporários são parados ao finalizar. Corrigida a geração da credencial exclusivamente local de teste para o formato JWKS do PostgREST; nenhum segredo remoto é utilizado.

- Publicação completa autorizada pelo usuário. Não executada: a chamada autenticada de saúde de Auth respondeu HTTP 402 (`exceed_egress_quota`) no projeto Go Atleta. O status de gerenciamento `ACTIVE_HEALTHY` não representa disponibilidade da API.
- Build web e regressão SQL isolada passaram. A inspeção read-only do schema remoto revelou `classes.days` como JSONB; a projeção de horários e a fixture SQL foram corrigidas para esse tipo real.
- Nenhum commit, push, migração ou Edge Function foi publicado nesta tentativa. Retomar após restauração da API, cumprir os gates autenticados e revisar os arquivos do pacote no worktree misto antes do deploy.

1. Docker disponível. Banco original preservado (seis atletas). A cópia `family_access_qa_verified_20260914` contém o schema da aplicação, Auth, políticas, triggers e grants; exclui pg_cron/GraphQL, que não participam desta jornada. As 26 migrações posteriores a 01/09 passaram na cópia.
2. Regressão `supabase/tests/family_access_requests.sql` passou no PostgreSQL 17 com roles authenticated/service_role e rollback: revisão, convite, consumo/replay, isolamento, projeção familiar e ausência de permissões de equipe/saúde/finanças. Detectou referência inválida a `students.deleted_at`; a migração familiar agora corrige também as três funções legadas afetadas, usando o ciclo de vida existente. Não houve correção remota.
3. `node scripts/validation/family-access-local-api.cjs` passou com Auth e PostgREST reais isolados: signup/login, quatro solicitações concorrentes deduplicadas, quatro aprovações concorrentes (uma mutação), projeção familiar e negação de consulta por terceiro. Serviços de QA são parados ao terminar; fixtures fictícias permanecem exclusivamente na cópia. Ainda falta ponta a ponta pelo navegador/Edge Functions, contexto, rede lenta e resposta perdida na jornada completa.
4. Conferir as telas reais autenticadas nos três tamanhos e temas. A prévia visual não certifica o shell completo, os estados de erro nem todas as jornadas.
5. Validar a entrega da notificação de conflito na coordenação e a atualização do contexto após resolução manual. Nenhuma transferência automática é permitida.
6. Antes de publicação, revisar a migração com todas as mudanças locais anteriores, validar compatibilidade do consumidor legado e confirmar concessões de saúde/finanças no schema completo. Nenhuma publicação, segredo ou registro remoto foi alterado.

Manter local até autorização explícita para aplicar a migração e publicar as duas Edge Functions/frontend. Não há autorização para isso neste pacote.

## Retomada com Docker — 14/09

### Integração dos ajustes do modal

- A fila real de `CoordinationPeopleWorkspace` já utiliza `AthleteAccessRequestRow`, o mesmo componente validado visualmente na prévia. Não há cópia separada do modal para produção.
- Nome, turma e horários ficam agrupados, sem o título redundante. O contrato local de candidatos inclui dias e início da turma; dados ausentes não recebem horários fictícios. A migração ainda aguarda aplicação remota.
- A seleção manual permanece como rascunho até `Usar este cadastro`; fechar o modal não confirma uma nova escolha. A aprovação é uma operação posterior, confirmada pelo servidor.
- Os gates de navegador autenticado/Edge Functions descritos acima continuam pendentes; a prévia não os substitui.

- 14 testes focados de API/hooks passaram, incluindo três payloads de erro inválidos que agora não derrubam o feedback da interface.
- PGlite passou novamente após a correção do schema; typecheck, org-scope, perf-hygiene strict e diff check passaram.
- Os prints anteriores continuam sendo prévias visuais. Não foram promovidos a evidência de jornada autenticada por causa dos testes de API.
- Não foi alterada a conexão do app aberto em localhost nem o banco Supabase original.

## Cadastro do atleta e planos familiares

Em **Perfil → Vínculos**, ao clicar no nome do atleta, um responsável com acesso ao cadastro
abre o perfil do atleta da instituição selecionada. O botão **Editar perfil**
abre **Configurações**, com nome e telefone do cadastro esportivo. A troca de
foto começa no avatar. Para habilitar a seção **Saúde**, edite o vínculo em
**Atletas → Acessos familiares** e selecione **Dados de saúde**. A concessão é
individual. Consultas e alterações de saúde registram o ator e o vínculo no
histórico de acesso. O conteúdo clínico fica no cadastro.

O formulário envia os campos alterados com seus valores originais. Se outro
usuário grava um valor diferente no mesmo campo, o responsável pode recarregar
o cadastro. A foto é recortada no cliente e publicada no salvamento. O Storage
privado usa um objeto versionado e o cadastro referencia a versão atual.

Em **Pagamentos → Adicionar plano**, o responsável com acesso financeiro e
permissão para pagar pode solicitar uma oferta de matrícula ou mensalidade.
A instituição define as ofertas, seus valores e condições. A aprovação de
mensalidade registra um acordo institucional. A aprovação de matrícula registra
a solicitação atendida. Turma, cobrança e pagamento seguem os fluxos próprios.

Em **Vincular instituição → Quero me inscrever**, o mesmo catálogo mostra o
nome, o tipo, o valor, o vencimento e a descrição cadastrados pela instituição.
Em **Planos para famílias**, a coordenação precisa ativar **Mostrar na inscrição**
na oferta publicada. A inscrição guarda os valores escolhidos com a solicitação
de vínculo, que aparece na fila da coordenação e no histórico financeiro. O
envio usa uma chave idempotente e pede nova confirmação se o preço ou o
vencimento mudou antes da gravação. A migração da inscrição está ativa no
Supabase local de QA e pendente no ambiente compartilhado.

O Inventário Visual documenta os estados atuais com dados fictícios e identifica
o escopo de validação de cada captura.

Em 27/11/2026, o QA local conferiu os fluxos de Família no Chrome em 1386 × 867
e 390 × 844, em claro e escuro, com Auth, RPCs e Storage simulados. Os recortes
de Coordenação cobrem a concessão de saúde e a gestão de ofertas. As duas
suítes SQL rodaram juntas em PostgreSQL isolado com rollback. Passaram ainda
65 testes focados, a checagem de tipos e a de escopo organizacional.

As versões `20261127210000` e `20261127211000` foram aplicadas ao Supabase
compartilhado após um dry run que confirmou o escopo. A leitura do histórico e
dos grants conferiu a ativação. O build web passou. No Supabase local de QA,
a conta fictícia do Instituto Horizonte abriu o editor com saúde liberada e
consultou uma oferta de cada tipo pelo navegador, com sessão real de teste.

## Catálogo de planos de inscrição e Pagamentos

Em **Vincular instituição → Quero me inscrever**, a família vê as ofertas
publicadas para inscrição. A confirmação guarda a oferta, o valor e o
vencimento com o pedido de vínculo; a fila da coordenação e o histórico
financeiro exibem esse registro. O envio usa uma chave idempotente e pede
nova confirmação se o preço ou o vencimento mudou.

Em **Pagamentos → Adicionar plano**, o responsável autorizado usa o mesmo
catálogo para solicitar uma oferta no vínculo ativo. Em **Planos para famílias**,
a coordenação pode ativar **Mostrar na inscrição** em cada oferta publicada.
O pedido de inscrição segue a análise de vínculo e a cobrança segue o fluxo
financeiro próprio.

A migração `20261127211000_family_plan_offers.sql` funda as ofertas familiares.
A migração `20261128001652_family_enrollment_discovery_offers.sql` adiciona o
catálogo da entrada e está validada no ambiente local de QA.
