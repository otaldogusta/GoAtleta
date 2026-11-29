# Acesso, organizações e administração

Leitura do código em 05/10/2026, base `d5120cff`. Este mapa descreve o checkout;
não confirma configuração, migrações aplicadas ou disponibilidade em produção.

## Responsabilidades e entradas

Autenticar a conta, confirmar identidade, resolver os papéis disponíveis e selecionar
a instituição de trabalho. Coordenação administra pessoas da própria instituição;
plataforma tem uma fronteira de acesso própria. Leia este módulo ao alterar login,
recuperação, `/pending`, provedores globais, permissões ou navegação por papel.

Em `/pending`, **Quero me inscrever** abre os planos que a instituição exibiu
na inscrição. A confirmação guarda a oferta e seus valores com o pedido de
vínculo. **Solicitar vínculo** continua disponível para quem já tem cadastro.

A retomada offline da chamada no Android depende da sessão, da organização e
do desbloqueio biométrico quando habilitado. O destino salvo identifica a
última chamada aberta e acompanha o ciclo dos caches de leitura da conta.
[Contrato de chamada](../../architecture/offline-write-identity.md#contrato-de-chamada).

A busca no Painel da Plataforma reutiliza os nomes de instituições já carregadas
pela tela autorizada e oferece o atalho para Acessos.

Em **Gestão → Instituição**, administradores podem selecionar, pré-visualizar,
editar a foto e a capa pelo cabeçalho. Clicar na imagem da capa abre a foto inteira com as ações **Alterar capa** e **Remover capa**. No computador, o ícone de câmera e a ação **Alterar capa** abrem direto os arquivos. **Configurações → Gerenciar capa** também abre a prévia. Na busca, contas conectadas
veem a foto institucional e podem consultar a capa. A foto cadastrada da
unidade tem prioridade. Imagens são armazenadas em bucket privado, consultadas
por URLs assinadas de até uma hora e publicadas separadamente dos dados de
contato. A troca ou remoção atualiza o ponteiro; versões anteriores ficam
retidas no Storage e links já emitidos podem funcionar até expirar.
A [migração da foto e da capa](../../../supabase/migrations/20261127170706_organization_branding.sql)
foi aplicada em 27/11/2026 ao Supabase usado pelo localhost. Os dois editores
foram conferidos com o seletor habilitado na ficha da instituição ativa.

Em `/pending`, a solicitação profissional pede a instituição. O formulário
não apresenta escolha de plano. Na web, os resultados se sobrepõem ao
formulário logo abaixo do campo de busca.
O resultado selecionado fecha a lista. **Trocar instituição** limpa o campo e
mantém a ficha atual disponível enquanto a pessoa digita e consulta resultados.
A ficha muda ao escolher outra instituição. Enquanto o texto diverge da seleção,
o pedido de vínculo fica desabilitado. Fechar a lista ou pressionar Escape restaura
o nome selecionado. A mesma consulta reaproveita o último resultado da conta e
falhas oferecem nova tentativa no próprio seletor.

Ao selecionar uma instituição, a conta autenticada pode ver o endereço, a foto
e o telefone que a instituição publicou, antes de solicitar vínculo. Em
**Gestão → Instituição → Ficha na busca**, a administração cadastra os campos,
pode copiar o endereço oficial e controla a publicação dos dados gerais. Cada
unidade tem exibição independente em **Unidades na busca**. A busca lê nome,
endereço, foto e WhatsApp próprios das unidades ativadas. A seleção troca esses
campos antes do pedido de vínculo, que continua associado à instituição. O CNPJ
e as prévias do Maps ficam fora dessa ficha. Em **Gestão → Instituição → Unidades**,
selecionar uma unidade abre **Editar perfil do local** diretamente em um único
modal. O cartão de vinculação fica em **Mídia**, consulta a ficha publicada e
sinaliza quando a unidade está fora da busca. O formulário tem três abas. **Geral** reúne
nomes, contatos, endereço e descrição. **Estrutura** reúne piso e comodidades.
**Mídia** reúne a prévia na busca e dois ícones sobre a foto. O ícone de link
abre um campo flutuante sobre a foto e atualiza a imagem do rascunho no mesmo cartão. O outro abre arquivos no computador
e oferece câmera e galeria no celular.
O rascunho é compartilhado entre
as abas. O rodapé fica visível durante a rolagem, e o fechamento com mudanças
pendentes pede confirmação. Em Geral, **Localização** aceita endereço manual e
sugere locais ao digitar. Escolher uma sugestão preenche o endereço e mantém
o ponto no rascunho até **Salvar alterações**. A [RPC de perfil e ponto](../../../supabase/migrations/20261127191700_organization_unit_profile_with_place.sql)
grava os dois na mesma transação. A migração foi validada em banco isolado e aplicada em 27/11/2026 ao Supabase usado pelo localhost. A gravação com dados reais ficou para teste na ficha.
**Salvar alterações** grava o nome oficial e a ficha numa operação com controle
de revisão. O nome público da unidade preserva sua chave nas turmas.
A [migração do perfil da unidade](../../../supabase/migrations/20261127175426_organization_unit_inline_preview.sql)
foi testada em banco isolado e aplicada em 27/11/2026 ao Supabase usado pelo localhost.
O endereço e o WhatsApp da unidade pedem confirmação antes de abrir outra aba na web. A [migração da ficha na busca](../../../supabase/migrations/20261127134504_organization_discovery_profiles.sql)
autoriza leitura apenas dos campos publicados e protege a edição por organização
e revisão. Aplicada em 27/11/2026 ao Supabase usado pelo localhost. A leitura do formulário de Gestão foi conferida com a instituição ativa. A [migração do seletor de unidades](../../../supabase/migrations/20261127140048_organization_discovery_units.sql) foi aplicada em 27/11/2026 ao Supabase usado pelo localhost. A [Política de Privacidade](../../../app/privacy.tsx) descreve a visibilidade.

Em `/pending`, **Quero me inscrever** abre os planos que a instituição exibiu
na inscrição. A confirmação guarda a oferta e seus valores com o pedido de
vínculo. **Solicitar vínculo** continua disponível para quem já tem cadastro.

| Arquivo principal | Responsabilidade atual |
| --- | --- |
| [app/_layout.tsx](../../../app/_layout.tsx) | Bootstrap, composição dos provedores, interceptação de links e bloqueios de rota. |
| [auth.tsx](../../../src/auth/auth.tsx), [session.ts](../../../src/auth/session.ts) | Sessão, autenticação, atualização de identidade e obtenção do token. |
| [email-verification-state.ts](../../../src/auth/email-verification-state.ts) | Prova de e-mail confiável e restrições antes da confirmação. |
| [role.tsx](../../../src/auth/role.tsx), [role-resolution.ts](../../../src/auth/role-resolution.ts) | Papéis `trainer`, `student`, `family`, `pending`; preferência válida e reconciliação do atleta. |
| [OrganizationProvider.tsx](../../../src/providers/OrganizationProvider.tsx) | Instituição ativa, permissões do membro, limpeza de cache e proteção de identidade assíncrona. |
| [route-permissions.ts](../../../src/auth/route-permissions.ts) | Prefixos por papel e permissões funcionais de membros. |
| [platform-route-access.ts](../../../src/auth/platform-route-access.ts), [use-platform-admin-access.ts](../../../src/auth/use-platform-admin-access.ts) | Consulta de acesso à plataforma e bloqueio antes da renderização. |
| [pending.tsx](../../../app/pending.tsx), [organization-access-requests.ts](../../../src/api/organization-access-requests.ts) | Solicitações, convites e estados de acesso ainda não liberado. |
| [coordination.tsx](../../../app/coordination.tsx), [CoordinationPeopleWorkspace.tsx](../../../src/screens/coordination/CoordinationPeopleWorkspace.tsx) | Gestão institucional, equipe, convites e revisão de vínculos. |
| [PlatformDashboard.tsx](../../../src/screens/platform/PlatformDashboard.tsx), [platform-institutions.ts](../../../src/api/platform-institutions.ts) | Gestão de instituições e ciclo de vida na plataforma. |

## Contratos a preservar

- Em **Gestão → Instituição**, a ficha usa a capa dos perfis e abre na **Visão geral** com nome oficial, CNPJ e endereço. **Unidades** reúne os locais cadastrados e **Editar perfil** abre **Configurações**, onde a administração edita os dados e a ficha na busca.
  A coordenação pode cadastrar uma unidade mesmo antes de criar sua primeira turma.
  O nome da unidade abre a ficha do local. Coordenação e dono editam a descrição, o endereço, a estrutura, os contatos e a capa opcional por link. A ficha reutiliza o vínculo de mapa existente e o nome usado nas turmas. O [perfil por unidade](../../../supabase/migrations/20261127111218_organization_unit_profiles.sql) é isolado por instituição e usa revisão para preservar alterações concorrentes. A migração foi aplicada em 27/11/2026 ao banco usado pelo localhost. A ficha real de Pinhais abriu com edição disponível. Ao abrir uma ficha com identificador Google e endereço próprio vazio, o app consulta e exibe o endereço atual com atribuição. O endereço consultado fica fora do rascunho e a informação gravada pela coordenação tem prioridade.
  A busca de locais consulta a Places API do Google pela função `organization-unit-places`, com `GOOGLE_PLACES_API_KEY` no servidor. A Geoapify atende ambientes sem essa chave e filtra correspondências parciais. A seleção usa a mesma sessão da busca e consulta apenas o endereço e as atribuições antes da confirmação. A função está publicada no Supabase usado pelo localhost, com busca e consulta de endereço reais verificadas em Pinhais. A coordenação confirma o local antes de vincular. O [vínculo existente](../../../supabase/migrations/20261127004249_organization_unit_places.sql) guarda o identificador do Google, as coordenadas de resultados Geoapify (`geoapify:`) ou o link colado (`google-maps:`). A ficha aceita links completos e compartilhados do Google Maps e mantém a abertura do ponto no mapa.
  Para Capão da Imbuia na Rede Esportes Promoon, confirmar um resultado Google grava o vínculo e solicita uma prévia da foto quando falta capa própria. A função verifica a administração da instituição e o vínculo antes de consultar Places. A prévia com créditos dura enquanto a ficha está aberta. A busca usa a capa que a instituição cadastrou. O tratamento dos dados externos consta na [política de privacidade](../../../app/privacy.tsx).
  O [editor da unidade](../../../src/screens/coordination/OrganizationUnitProfile.tsx) abre diretamente e mostra o cartão da busca em Mídia. Em **Editar perfil do local → Geral → Localização**, a pessoa pode buscar por nome ou endereço e salvar o ponto junto com o perfil. A lista de unidades também mantém o acesso ao mapa.
  A exportação usa o nome oficial da instituição ativa como padrão.
  A personalização feita no PDF vale apenas para aquela exportação.
  A [migração do perfil](../../../supabase/migrations/20261127003507_organization_profile.sql) foi aplicada ao banco usado pelo localhost em 26/11/2026.

- A preferência local de workspace é salva por conta e sobrevive ao logout.
  A restauração usa somente instituições retornadas por `get_my_organizations`
  para a sessão atual e recorre à primeira da lista se a preferência estiver
  ausente ou indisponível. A chave de escopo das consultas acompanha a escolha
  validada e é limpa ao sair ou mudar de conta.

- No login web, Enter no campo de e-mail aciona Entrar quando ambos os campos
  estão preenchidos. Com a senha vazia, move o foco para Senha.
  Com sessão ativa, o login exibe carregamento enquanto aguarda o redirecionamento.
  [Padrões de formulários](../../ui/FORM_SETTINGS_PATTERNS.md).

- O redirecionamento do índice web usa o caminho reativo do Expo Router.
  Após aceitar convite de equipe, a troca de rota deve chegar à página inicial
  do papel ativado mesmo quando o histórico do navegador ainda está mudando.

- Na fila da Plataforma, seleção e ações de revisão pertencem à página e aos
  filtros atuais. Um erro ao listar invalida o detalhe até a próxima leitura.
  [Revisão operacional](../../ui/REVISAO_OPERACIONAL_2026-11-13.md).

- O título web pertence ao `Head` de `app/_layout.tsx`; `app/+html.tsx` não
  duplica `<title>`, para evitar nome concatenado nas prévias de links.

- `/court/shared` é uma rota pública explícita, como `/scouting/shared`.
  Somente a projeção autorizada por ID/código é lida; o editor/turma continua
  protegido. [Contrato, ativação e validação](../../ui/QUADRA_COMPARTILHAMENTO_2026-10-27.md).

- Sessão autenticada, e-mail verificado, vínculo institucional e acesso à plataforma
  são decisões distintas. Metadados editáveis `user_metadata` não comprovam identidade.
- `hasVerifiedEmailAccess` usa `app_metadata.email_verified_hybrid_at` ou provedores
  OAuth confiáveis. Sem essa prova, `RoleProvider` mantém papel pendente sem liberar dados.
- Um recibo de reconciliação de atleta não basta: `role.tsx` recarrega o cadastro sob
  RLS antes de liberar o papel. Respostas da sessão anterior são descartadas.
- Preferências locais escolhem entre papéis realmente disponíveis; não concedem
  autorização. Prévias de desenvolvimento não substituem os controles do servidor.
- Administração institucional usa associação da organização ativa (`role_level >= 50`);
  o acesso à plataforma é consultado separadamente. Não converter um no outro.
- Troca de usuário/instituição invalida dados e respostas antigas. Preservar as chaves
  de identidade e limpeza de caches antes de publicar o novo contexto.
- A matriz de rotas é proteção de interface; RLS/RPC/Edge continuam responsáveis por
  negar leitura e escrita indevidas. Alterar somente um redirecionamento é insuficiente.
- Entradas diretas aguardam organização e permissões, ocultando os filhos sem
  redirecionar antes da decisão final. MemberPermissionBoundary mostra o estado
  FullscreenLoadingState durante essa espera e o redirecionamento negado; não
  monta o conteúdo protegido para preencher a área vazia.
- A rota `/platform` e o prefixo `/platform/` aguardam restauração do Auth e consulta
  administrativa da sessão/geração atual antes do redirecionamento. Papel
  institucional `pending` não substitui acesso à Plataforma confirmado nem
  concede outras rotas. O [refinamento local de 30/10](../../ui/CONSISTENCIA_PLATAFORMA_2026-10-30.md)
  registra administrador puro, login/reload e negação para Família conferidos
  localmente. O login conserva destino/query pelo sanitizador existente; não
  libera destino externo. Limites e um desvio intermediário constam no registro.
- Links de recuperação/expiração são interceptados no bootstrap. O parâmetro `next`
  passa por [post-login-redirect.ts](../../../src/auth/post-login-redirect.ts), que aceita destinos internos seguros.

- `browser-pending-edits.ts`, importado pelo layout raiz, só registra `popstate`
  quando existem listeners DOM, histórico e URL de navegador. React Native também
  define `window`; isso não comprova APIs web. Seis testes cobrem histórico de
  rascunhos e importação em um ambiente nativo sem essas APIs.

## Decisões atuais e limites

- Leitura de papel com falha transitória tem recuperação limitada e nova tentativa
  ao retomar a aba/conexão, sem restaurar autorização de cache após falha.
  [Correção e testes locais de retomada](../../operations/startup-resume-local-2026-10-25.md).
- No web, a falha de rede ao reabrir uma chamada permite editar a cópia local
  da turma/data carregada pela sessão vigente. A rota institucional continua
  aguardando autorização. Na reconexão, a busca de organizações também é refeita.
  [Contrato offline](../../architecture/offline-write-identity.md#contrato-de-chamada).
  Eventos simultâneos de retomada não reiniciam o contador de uma tentativa já
  iniciada; [revisão do pacote](../../operations/entry-package-review-local-2026-10-25.md).
  Link de equipe só com código encaminha conta existente à validação normal em
  `/pending`; conclusão de senha exige a marca confiável de cadastro pendente.
  Uma solicitação já aprovada não pode ocultar o formulário ao usar outro convite.
- Entrada revisada localmente em 25/10/2026: o layout resolve confirmação de e-mail,
  convite persistido e destino do papel antes de sair de login/cadastro. Código de
  equipe não é código OAuth. Cadastro sem sessão continua em OTP; conta sem vínculo
  conserva a área pessoal de atleta. Aprovação de solicitação só entra no portal
  após o papel autorizado estar disponível. [Fluxos e evidências locais](../../operations/entry-flow-local-2026-10-25.md).
  O convite escolhido substitui intenções antigas de outros tipos, com gravações
  serializadas. Ciclo com cadastro, OTP recebido e claim real passou em Supabase
  e Mailpit locais; [prints e limites](../../operations/entry-cycle-local-2026-10-25.md).
  Logout limpa as três intenções de convite; rota explícita de convite legado
  repersiste seu token ao trocar a conta. Ciclo sem convite também passou: cadastro,
  OTP, solicitação, conferência e aprovação como atleta, sem papel de equipe.
  [Evidência sem convite](../../operations/entry-no-invite-local-2026-10-25.md).
  Ambiente hospedado não exercitado e nenhuma publicação.
- A navegação web reutiliza somente um branch de workspace ou um detalhe com
  contexto integral idêntico; mudanças de contexto mantêm entradas distintas.
  A troca de workspace aguarda a guarda de edição antes de alterar papel/prévia.
  O histórico Voltar/Avançar é parte do contrato, inclusive ao reutilizar telas.
  Entradas e IDs pertencem ao SDK: abas web usam `fullHistory` e a raiz compõe
  snapshots públicos de navegação por visita, sem armazenar estado de editores.
  POP de outra rota e invalidação de chaves conservam o resultado do SDK.
  O nativo mantém seu padrão; testes locais não confirmam o soak final.
  A volta da turma à agenda verifica a chave pública da origem e conserva seu
  estado local; essa chave não participa da autorização dos dados.
  [Teste prolongado e validação local de 24/10](../../operations/performance-boot-soak-local-2026-10-24.md).
- Em 23/10, consumidores de acesso à plataforma passaram a compartilhar somente
  a consulta pendente da mesma identidade/geração. Sem TTL de concessão; chamada
  posterior consulta o servidor. Loading nega e novo login da mesma conta invalida
  respostas anteriores. [Testes e limites locais](../../operations/performance-local-2026-10-23.md).

- Presença no avatar usa heartbeat autenticado por instituição e leitura
  administrativa. Backend ativado em 22/10/2026; publicação do frontend autorizada,
  disponibilidade depende do deploy. Sem sinal, mostra desconhecido;
  não deriva online de último acesso. [Contrato e pendências](../../operations/member-presence.md).

- A gestão da equipe edita função/permissões na aba Acesso do perfil e vínculos
  na aba Turmas, compartilhando rascunho e barra fixa de salvar. Grupos usam as
  13 permissões atuais; RPC, defaults e limites administrativos são preservados.
  [Implementação local e validação](../../operations/staff-access-profile.md).

- `classes_create` separa criação do acesso `classes`: desligada por padrão
  para professores, com liberação por membro/instituição pela coordenação/dono.
  Convites exigem opção explícita; ausência/carregamento da chave nega na UI.
  Migration aplicada no Supabase e Edge de convites v42 ativa em 22/10/2026;
  QA autenticado do professor hospedado ainda pendente.
  [Contrato e validação de 22/10/2026](../../operations/class-creation-permissions.md).

- Desvinculação de celular consulta identidades em `GET /auth/v1/user`; falhas
  não equivalem a vínculo ausente. Só confirma remoção após reler o usuário e
  verificar ausência de telefone e identidade phone. Publicada na PR #103; não libera
  automaticamente números que permaneceram vinculados após falha antiga.

- Link completo de equipe colado no cadastro mantém a prova apenas em memória.
  Na submissão explícita usa aceite/conclusão existentes, sem recriar a conta
  preparada pelo convite. Sessão temporária é reaproveitada em falha de conclusão;
  conta já concluída não recebe alteração de senha. Código isolado não é prova.

- Convite de equipe indisponível mostra apenas título, orientação para pedir
  outro convite e voltar ao início, preservando a sessão. Erros definitivos do
  link removem as ações de aceite; falhas recuperáveis mantêm nova tentativa.

- Barra de senha no cadastro usa estimativa local por comprimento e padrões
  previsíveis (`src/auth/password-strength.ts`), sem checklist de composição.
  Não é consulta de vazamentos nem garantia de força; não altera aceite no Auth.
- No cadastro, o aviso de e-mail usa camada estável para preservar a edição do
  campo. Avançar com e-mail inválido mantém o foco no e-mail. O ajuste segue o
  [contrato de formulários](../../ui/FORM_SETTINGS_PATTERNS.md#paridade-visual-entre-campos).
- Em `/verify-email`, o lápis do cadastro pendente permite corrigir o destino.
  Com uma sessão pendente válida, `correct-signup-email` abre uma tentativa
  isolada com a senha já cadastrada e envia o código ao novo endereço. A
  tentativa anterior continua pendente. A RPC de preparação é restrita ao
  servidor e limita as tentativas. Convites seguem a validação de destinatário.
  A edição mantém a instrução e as caixas de código visíveis. O × limpa o
  campo. Cancelar edição restaura o endereço e conserva o código já digitado.
  Em instalações que criam o cadastro sem sessão, a tentativa recém-iniciada
  ainda permite a correção enquanto estiver em memória.
- Cadastro público permite verificar o código antes de criar a conta, incluindo
  códigos recebidos por link (`inviteCode` ou `/staff-invite#code=`). Extrai
  apenas o código para a consulta. O e-mail do link é sugestão editável quando o
  campo está vazio e somente após validação bem-sucedida do código, nunca prova de identidade. A consulta pública retorna somente disponibilidade;
  não consome o convite nem comprova a identidade do destinatário. Alterar o código
  invalida a confirmação anterior. Edge publicada em 09/10/2026; cadastro e conclusão compartilham o componente de senha.
  [Contrato e validação local](../../operations/signup-invite-validation.md).
- A prova do link `/staff-invite` permanece apenas em memória acima dos gates de
  bootstrap, sobrevivendo à remontagem da tela após limpar a URL. É descartada
  ao concluir ou sair da rota; não implica aceite automático. Publicada na PR #100.
  [Correção e validação](../../operations/staff-invite-entry-fix.md).
- A conta sem vínculo pode solicitar acesso em `/pending`; não recebe criação livre
  de instituição. A RPC legada de provisionamento está restrita no contrato SQL.
- Atleta e familiar não são cargos da equipe; aprovação de acesso deve preservar
  essa separação. Detalhes em [atletas e famílias](atletas-familias.md).
- A carga da coordenação separa snapshot operacional obrigatório de indicadores
  opcionais; falha na leitura de membros não pode aparecer como organização vazia.
- Existência de telas/RPCs no repositório não comprova liberação comercial ou aplicação
  das migrations no ambiente conectado.

## Documentação existente e precedência

- [Pacote de acesso](../../audits/2026-09-09-access-package.md): decisões e inventário
  do pacote de setembro; estados de publicação e contagens de testes são históricos.
- [Solicitação de atleta](../../operations/athlete-access-requests.md): contrato do
  vínculo e evidência datada; consultar a implementação para o estado atual.
- [Fronteira da coordenação](../../audits/2026-09-05-coordination-data-boundary.md):
  explica a separação ainda presente no código; números e próximos recortes são históricos.

## Validação relevante

Nesta organização documental houve inspeção estática; não foram executados testes
do aplicativo, smoke autenticado ou verificações remotas.

- Para mudanças de acesso: [testes de auth](../../../src/auth/__tests__/) cobrem papéis,
  redirects, verificação, provisionamento, plataforma e reconciliação.
- Para contexto concorrente: [testes do provedor](../../../src/providers/__tests__/)
  e [useCoordinationDashboard.test.ts](../../../src/screens/coordination/hooks/__tests__/useCoordinationDashboard.test.ts).
- Aplicar o nível de dados/segurança da [escada de validação](../../operations/validation-ladder.md):
  testes focados, typecheck, org-scope e smoke autenticado do fluxo afetado.

## Desvinculação de celular

Consultar identidades em GET /auth/v1/user; falhas não equivalem a vínculo
ausente. Após DELETE, confirmar ausência de telefone e identidade phone antes
de atualizar sessão e anunciar sucesso. Preservar outro método de acesso.

- Inicialização e espera de redirecionamento em app/index.tsx reutilizam FullscreenLoadingState, incluindo BootstrapGate; após isso cada tela mantém seu skeleton. A apresentação foi unificada sem alterar os bloqueios de acesso.
- A lista da equipe abre o perfil em ModalSheet sobre a gestão pelo parâmetro memberProfile; fechar pelo backdrop ou voltar passa pela proteção de rascunhos de acesso existente.
- Editar a própria conta a partir desse modal leva fromManagement=1; Voltar no perfil de coordenação retorna à gestão com o modal da conta autenticada, mantendo a confirmação de rascunhos.

Em 14/11, `usePendingAccessRequest` separa falha de consulta de mensagens de
convite/ação, deduplica a leitura e descarta respostas de outra identidade. Renovar
a sessão da mesma conta conserva o acompanhamento do pedido. Na Plataforma,
detalhes exibem apenas dados do contrato e podem ser fechados sem decidir acesso.
Convite de atleta mantém auth/claim; abas aceitam teclado e controles de senha
vazia não são expostos. [Escopo local e limites](../../ui/PENDENCIAS_ATUAIS_2026-11-14.md).
