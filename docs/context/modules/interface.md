# Interface compartilhada e plataformas

Referência inspecionada: `d5120cff`, 05/10/2026. [Índice e regra de leitura](../README.md).

## Responsabilidade e implementação atual

Em **Meu perfil**, o botão **Editar perfil** abre o editor em abas e reúne
dados pessoais, endereço e segurança da conta. **Configurações** apresenta
preferências do app, integrações e ações de conta. O editor mantém o
rascunho ao alternar as abas e confirma antes de descartar.

No Android, [KeyboardAwareFields](../../../src/ui/KeyboardAwareFields.tsx)
revela o campo em foco no contêiner rolável mais próximo. Os formulários com
rodapé medem o espaço até o rodapé, e modais nativos também reduzem a área
disponível quando o teclado abre. Use a mesma entrada e o mesmo contêiner em
novos formulários. Uma caixa com borda ou ícone externo pode declarar seus
limites com `KeyboardFieldBox`.

A janela de imagem do perfil pessoal e os editores da foto e da capa da
instituição compartilham [ProfileImageSheet](../../../src/screens/profiles/ProfileImageSheet.tsx).
As ações de câmera e galeria usam as mesmas linhas. No perfil institucional,
a prévia aparece depois da escolha e só é publicada ao salvar.

O [Inventário Visual](../../ui/inventory/README.md) mostra os estados atuais
catalogados por área. O catálogo preserva as referências e os links de recortes
reunidos em uma versão mais recente. Evidências anteriores ficam no acervo de QA.

O token `compactUiMetrics.modalFieldHeight` define os 39 px dos campos de
uma linha nos modais que adotam a densidade de Turmas. A adoção é local ao
formulário. Áreas de toque, editores de várias linhas, autenticação e
controles que exibem mais de uma informação têm seus próprios tamanhos.

O shell web separa foco de teclado e de ponteiro. Campos comuns recebem um
indicador interno ao navegar com Tab e mantêm a borda de repouso no clique.
Login e Regulamentos usam o contêiner do próprio campo como indicador.
Os campos de texto do Relatório da aula e as buscas de Turmas e da Agenda
mensal também mostram o indicador no contêiner arredondado, com espaço entre
a linha e o texto.
O editor de plano aplica a regra dentro do documento embutido.

Na galeria web de foto de perfil, quando a imagem pode ser decodificada, a
normalização mantém a proporção, limita o lado maior a 512 px e grava JPEG.
O limite de envio ao Storage é 2 MiB. A partir de 8 KiB, um worker tenta gerar
uma variante JPEG XL, publicada apenas quando válida, menor e aceita pelo
bucket. A URL persistida mantém o objeto JPEG e sinaliza a variante quando
ela foi gravada. O cabeçalho web usa a variante em navegadores compatíveis e
retorna ao JPEG se ela falhar. As duas versões são removidas ao excluir a foto.
O MIME `image/jxl` depende da migration do bucket `profile-photos`.

`ModalSheet` coordena Tab/Escape pela camada superior e captura no card os eventos
interrompidos por TextInput web. Calendário e confirmação usam diálogo semântico;
seletores portados mantêm controle próprio. [Validação local de 13/11](../../ui/REVISAO_INVENTARIO_CONTINUIDADE_2026-11-13.md).

Expo Router compõe rotas; telas de feature usam primitives em `src/ui` e
componentes compartilhados. Existem adaptações `.web` e nativas. O contrato de
camadas está em [higiene arquitetural](../../architecture-hygiene.md); estas
primitives não devem conhecer banco, RLS ou integrações privilegiadas.

| Entrada | Responsabilidade |
| --- | --- |
| [app/_layout.tsx](../../../app/_layout.tsx), [AppShell.tsx](../../../src/ui/AppShell.tsx) | Composição raiz e shell |
| [RootWebShell.tsx](../../../src/ui/RootWebShell.tsx), [NativeSidebar.tsx](../../../src/ui/NativeSidebar.tsx) | Navegação/layout por plataforma |
| [tokens.ts](../../../src/theme/tokens.ts), [compact-ui-metrics.ts](../../../src/theme/compact-ui-metrics.ts), [app-theme.tsx](../../../src/ui/app-theme.tsx) | Tokens, escala operacional e tema |
| [OperationalText.tsx](../../../src/ui/OperationalText.tsx) | Corpo operacional, com estilo explícito e herança nativa preservados |
| [Pressable.tsx](../../../src/ui/Pressable.tsx), [Button.tsx](../../../src/ui/Button.tsx), [ScreenHeader.tsx](../../../src/ui/ScreenHeader.tsx) | Interação e hierarquia comuns |
| [AnchoredDropdown.tsx](../../../src/ui/AnchoredDropdown.tsx), [overlay-layers.ts](../../../src/ui/overlay-layers.ts) | Portal, ancoragem e sobreposição |
| [auth-layout.ts](../../../src/ui/auth-layout.ts), [form-validation-feedback.tsx](../../../src/ui/form-validation-feedback.tsx) | Métricas e feedback de formulário |
| [responsive-layout.ts](../../../src/ui/responsive-layout.ts), [ModalSheet.tsx](../../../src/ui/ModalSheet.tsx) | Reflow e modais |
| [lazy-screen.tsx](../../../src/ui/lazy-screen.tsx), [perf.ts](../../../src/observability/perf.ts) | Carregamento e medição |

## Contratos a preservar

- A Home do professor no Android usa o controle nativo para atualizar no topo
  da lista. O controle é rearmado ao voltar ao topo por inércia. [Interface](../../ui/README.md).

- `UnderlineTabs` reutiliza a seleção sublinhada do Scouting com teclado na web;
  `CompactSelect` concentra escolhas em lista ancorada; `ListEmptyState` segue o
  vazio sem card de Turmas. `ModalSheet.dialogLabel` ativa, por consumidor, diálogo
  no card, contenção de Tab e retorno do foco. A Consultoria compacta usa o
  Assistente no cabeçalho. [Composição e limites da revisão](../../ui/REVISAO_VISUAL_COMPOSICAO_2026-11-13.md).

- Na web, ações rápidas fechadas saem da navegação por teclado. Escape fecha o
  menu e devolve foco ao gatilho. A lateral marca o destino ativo mais específico.
  [Revisão por abas](../../ui/REVISAO_POR_ABAS_LOTE_2_2026-11-13.md).

- As abas de professor/coordenação definem o fundo da cena com o tema atual,
  incluindo o intervalo em que a rota ainda aguarda permissões ou importação.

- A barra lateral nativa fixa respeita as áreas seguras superior e inferior.
  No menu modal, o contêiner do `AppShell` aplica a área segura.

- Na web, `RootWebShell` conserva os ancestrais do Stack entre rotas;
  `AppShell.chromeVisible` altera apenas o chrome. Não alternar Fragment/shell
  acima do navegador. [Causa e validação local](../../operations/class-return-retention-local-2026-10-26.md).

- Breadcrumbs de `BackTitleHeader` encaminham a leitura atual da árvore de navegação
  a `navigateToPrimaryRoute`, como a sidebar. A leitura ocorre após liberar guardas
  de edição, permitindo reutilizar o workspace existente sem abrir sua tela inicial.

- `DateInput` preserva o texto e o cursor durante a edição; normaliza e valida
  ao sair ou confirmar. Na web, o ícone abre o calendário nativo do navegador
  quando não há callback próprio; calendários explícitos e renderização nativa
  continuam nos caminhos existentes, sem remontar o campo ao mudar o valor.

- Antes de criar um estado visual, reutilizar o equivalente aprovado e comparar
  a renderização. Erros de autenticação seguem o balão da confirmação de senha;
  ver [paridade entre campos](../../ui/FORM_SETTINGS_PATTERNS.md#paridade-visual-entre-campos).
- No [login web](../../../app/login.tsx), a navegação por teclado destaca o
  contêiner do campo ativo. O campo clicado ou tocado mantém sua borda
  padrão. Senha vazia mantém o espaço do ícone sem montar o controle de
  visibilidade na árvore de acessibilidade.
- Marca pública **Go Atleta**, tema e primitives existentes. Selecionar tokens
  antes de criar medidas/cores independentes ou trocar bibliotecas.
- Densidade compacta é o padrão operacional: `responsiveLayout.density` define
  página 18/20, seção 16, corpo/card 12 e metadado 11; `compactUiMetrics` reúne
  controles e navegação. `OperationalText` aplica corpo implícito de 12 sem
  substituir estilos explícitos, herança aninhada ou escala de texto. Ajustar
  fonte, ícone, padding, gaps e reflow em conjunto, preservando alvos de toque.
  Ficha curta acompanha o conteúdo; navegação reserva apenas seu espaço real.
  Não simular compactação com zoom/escala global. Ver [proporções](../../ui/RESPONSIVE_RULES.md#proporção-dos-elementos)
  e [cobertura local de 29/10](../../ui/DENSITY_ROLLOUT_2026-10-29.md).
  A [continuação por papel de 30/10](../../ui/DENSITY_ROLES_2026-10-30.md)
  separa sessão do Aluno, preview de acessos e UI com Supabase real local e dados fictícios;
  registra os pares de antes/depois e os limites de cada recorte.
  A composição dessa rodada foi rejeitada pelo usuário; o
  [refinamento seguinte](../../ui/CONSISTENCIA_PLATAFORMA_2026-10-30.md) separa
  ajuste de indicadores/controles e correção da entrada da Plataforma. Os recortes
  visuais foram conferidos localmente; os limites do smoke de Auth permanecem explícitos.
  A [continuação em Aluno/Família](../../ui/CONSISTENCIA_ALUNO_FAMILIA_2026-10-30.md)
  trata composição de cards, espaçamentos e ações por papel; a nova conferência
  local conferiu 390/1440 e recortes adicionais, sem estender o aceite às demais telas.
- Bandeiras web carregam o conjunto de SVGs apenas ao montar o ícone, com a mesma
  área e composição finais. Falha decorativa preserva país/DDI e pode tentar de
  novo numa montagem posterior; o renderer nativo permanece intacto.
- Autenticação: bloco central de até 440 px; campo com altura 50, raio 12 e
  padding horizontal 14 no container. Regras completas estão no `AGENTS.md`.
- `AnchoredDropdown` usa portal no web por padrão; camada `floatingList` fica
  acima do modal. Aumentar só `zIndex` dentro de pai recortado não resolve o portal.
  `visualScale` é opt-in no web (padrão 1): preserva âncoras físicas e ajusta
  conteúdo, limites e altura visual do menu; o nativo mantém suas dimensões.
- Reutilizar `Pressable`; links secundários têm feedback textual sem caixa de
  hover (`suppressWebHoverFeedback`). Preservar foco, teclado, acessibilidade e
  saída com alterações não salvas.
- `ModalSheet` aceita `reduceMotion` e `onExited` opcionais: o primeiro elimina
  a transição; o segundo avisa só após uma saída concluída e atual, ignorando
  reabertura, blur e callback antigo. `transition="calendar"` é opt-in da Agenda:
  card opaco, entrada lateral 260ms/saída 240ms e progresso contínuo na interrupção;
  a barreira permanece durante a saída. Padrões dos demais consumidores preservados.
  [Aplicação na Agenda](../../ui/AGENDA_SAMSUNG_REFERENCIA_2026-10-29.md).
- `ModalSheet` web respeita o foco da rota, liberando portal, rolagem e Escape
  ao ocultar uma tela retida, sem disparar fechamento/descarte nos chamadores.
  Contexto global fora de telas conserva a visibilidade; o nativo não observa
  esse foco. [Correção e validação local de 24/10](../../operations/performance-boot-soak-local-2026-10-24.md).
- O editor da Agenda usa scrollbar web opt-in de 4px com gutter estável,
  sem herdar o alargamento global de dropdowns. Hovers de Categoria/Esporte/
  Turmas iluminam valor/seta sem caixa pesada ou escala; fonte preservada.
  Anotações cresce inline; anexos usam Adicionar azul, remoção vermelha e prévia
  privada de imagens. [Contrato](../../ui/AGENDA_ANOTACOES_ANEXOS_2026-10-29.md).
- Respeitar variantes web/nativo e reduced motion. Alterações em representação
  visual não devem excluir dados do usuário; ver [quadra](biblioteca-quadra.md).
- Copy curta, sem repetir alertas ou atribuir cada resultado à IA.
- Perfil de funcionário admite aba Acesso e conteúdo administrativo na aba
  Turmas, com uma única `FloatingSaveBar` externa à rolagem. O rascunho pertence
  ao chamador e sobrevive à troca de abas. [Contrato local](../../operations/staff-access-profile.md).
- Em aluno, professor e coordenação, Configurações renderiza os formulários abaixo
  das abas do próprio perfil, preservando a identidade e o rascunho entre abas.
  No desktop web, os campos de Configurações têm altura mínima de 40 px nesses
  três perfis. O texto dentro dos campos pessoais segue o tamanho de 14 px
  de Nome completo.
  A galeria web redimensiona a foto de perfil antes do envio. O seletor mostra
  o limite de 2 MB se a foto ainda exceder o tamanho aceito pelo Storage.
  Campos pessoais vazios não impedem salvar; valores preenchidos são validados.
  Nome vazio preserva a identidade existente. Data profissional opcional exige
  a migration `20261009230000_optional_professional_profile_birth_date.sql`
  (aplicada no Supabase em 09/10/2026; frontend local).
  Conteúdo de cards recolhidos é criado sob demanda; rascunhos ficam no perfil,
  sem depender da montagem do card. Na web, expansão direta evita frames de animação em JS.
  Entradas `/profile/settings` por papel abrem a mesma composição. A edição
  reutiliza os formulários e a proteção ao sair.
  No próprio perfil, o nome do workspace abre as organizações autorizadas da
  conta; trocar também respeita o rascunho pendente.
  Ver [padrão de configurações](../../ui/FORM_SETTINGS_PATTERNS.md).

## Decisões e fontes

- Agenda da coordenação: o menu web oferece `Agenda` após `Planejamento`, em
  `/coord/calendar`, reutilizando o calendário mensal e a boundary `calendar`.
  A rota mantém o shell de coordenação; `Eventos` continua como entrada de gestão.
  Em 26/10/2026, navegação e calendário carregado conferidos em localhost:8081;
  testes de menu/permissão, tipos e org-scope passaram. Ajuste local, sem publicação.

- Atalhos do painel de coordenação reutilizam `ShortcutCard` para as áreas
  principais do menu e Perfil, incluindo Agenda e Atletas. Eventos identifica
  criação e gestão; Agenda abre o calendário. Fonte: `HomeProfessorBelowFold.tsx`.
  Menu e cards priorizam Turmas, Atletas, Planejamento e Agenda após o início;
  ferramentas complementares vêm depois. Ordem conferida em localhost:8081.

- Professor: após Início, o menu prioriza Turmas, Alunos, Planejamento e Agenda.
  Os cards seguem a mesma ordem e mantêm as condições de permissão existentes.
  Fontes: `web-sidebar-navigation.ts` e `HomeProfessorBelowFold.tsx`.

- Atleta usa o mesmo `CalendarScreen` de professor/coordenação, com dados do
  vínculo fornecidos pelo adaptador de agenda e gestão desativada. Ver contrato
  e validação em [atletas e famílias](atletas-familias.md).

[Índice UI](../../ui/README.md) é a fonte visual existente: abra somente o guia
de tokens, componentes, formulário ou responsividade afetado. Home do professor
é referência de densidade. [Auditoria de densidade](../../ui/DENSITY_AUDIT.md) e
revisões datadas descrevem estados e recomendações daquele momento; mockups em
`public/mockups` são referências visuais, não funcionalidades certificadas.

## Validação relevante

Testes de contrato disponíveis:
[overlay-layers](../../../src/ui/__tests__/overlay-layers.test.ts),
[anchored-dropdown-viewport](../../../src/ui/__tests__/anchored-dropdown-viewport.test.ts),
[responsive-layout](../../../src/ui/__tests__/responsive-layout.test.ts),
[OperationalText](../../../src/ui/__tests__/OperationalText.test.ts),
[form-validation-feedback](../../../src/ui/__tests__/form-validation-feedback.test.ts).
Resultados e limites desta rodada estão no [registro de densidade](../../ui/DENSITY_ROLLOUT_2026-10-29.md).
Microcopy/estilo: diff e uma interação/viewport no `localhost:8081`, sem build
amplo. Mudança de foco, estado ou primitive: testes focados, tipos e smoke do
comportamento. Medir performance antes/depois quando esse for o objetivo.

- Confirmação de celular no perfil usa ModalSheet central de até 440px, compartilhado
  entre papéis. Abrir após envio; fechar preserva número/código e reabrir não
  reenvia. Reenvio temporizado no modal; sucesso fecha, erro permanece no campo.

- OTP de celular usa seis casas no padrão de verify-email; completar ou colar
  seis dígitos dispara uma tentativa, sem repetição por renderização. Resposta
  ambígua do servidor mantém a mensagem inválido ou expirado.

## Continuidade local do inventário · 13/11/2026

ClassContextHeader e PersonProfilePage aceitam headerAction opcional; ausência da prop preserva a estrutura anterior. Consumidores específicos usam o Assistente no cabeçalho e a mesma regra de rota no Provider, sem alterar os demais hosts.
[Escopo, evidências e limites](../../ui/REVISAO_INVENTARIO_RESTANTE_2026-11-13.md).

Em 14/11/2026, `SettingsRow.checked` passa a ser opt-in: switch/checked nativo e
botão alternável/aria-pressed na web, preservando teclado e aparência. Sem a prop,
navegação continua botão; sem onPress, informação continua View. `ConfirmCloseOverlay`
nomeia suas ações como botões, mantendo descarte e continuação separados.
[Revisão das jornadas atuais](../../ui/REVISAO_TELAS_ATUAIS_2026-11-14.md).

No Perfil, leitura pendente de status do contato de segurança não bloqueia sair.
`useSecurityContactVerification.busy` continua abrangendo leitura e ação nos
controles; `mutating` identifica somente ação da conta atual para a navegação.
Rascunhos exigem confirmação; gravações de contato/senha seguem protegidas.
