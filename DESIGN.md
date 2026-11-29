# Design do Go Atleta

Este documento dirige as decisões visuais do Go Atleta. As medidas e os valores que a interface usa vêm de [tokens](src/theme/tokens.ts), [tema](src/ui/app-theme.tsx), [métricas compactas](src/theme/compact-ui-metrics.ts) e [layout responsivo](src/ui/responsive-layout.ts). O [Design System web](docs/ui/DESIGN_SYSTEM.md) detalha esses contratos. Se houver divergência, confira o componente em execução e corrija a fonte pertinente.

## Identidade e direção de arte

- Use **Go Atleta** em todo texto de marca. Navy, grafite e areia estruturam a experiência. Azul, verde, âmbar e vermelho têm papéis semânticos definidos no tema.
- A direção editorial esportiva serve a apresentação institucional e a superfícies em que uma imagem comunica algo necessário, como a ficha de uma unidade. Use fotografia real e representativa, geometria discreta, tipografia condensada de destaque e área livre proporcional ao conteúdo. Use uma capa autorizada da unidade quando disponível. Conteúdo de terceiros conserva crédito e origem.
- A Home do professor é a referência para superfícies operacionais. Chamada, scouting, Aula do Dia, turmas, planejamento e materiais favorecem leitura repetida, controles previsíveis e foco na ação imediata. Uma ficha de unidade combina apresentação na leitura com o padrão operacional em edição.
- Escolha uma ação primária por região. Dê precedência a informação decisiva, navegação e feedback. Elementos decorativos ficam subordinados à tarefa. Em uma ficha de local, a identidade, o endereço e o acesso à rota precedem detalhes de estrutura e descrição.

## Tipografia e hierarquia

| Papel | Aplicação |
| --- | --- |
| Display | `typography.display` com Inter Tight. Reservado para títulos editoriais e institucionais, com peso forte e espaço suficiente para nomes longos. |
| Corpo operacional | `typography.body` com Inter e fallbacks. Use `OperationalText` e `responsiveLayout.density`. |
| Dados técnicos | `typography.mono` com JetBrains Mono e fallbacks para código, identificadores e valores técnicos. |

Na escala operacional, título de página usa `18/24` no mobile e `20/26` no workspace. Título de seção usa `16`, corpo `12/18` e metadados `11/16`. Confira acentos, nomes com quebra, escalonamento de fonte e alinhamento de dados. Reserve truncamento a informações recuperáveis pelo fluxo. Em larguras maiores, explore regiões de conteúdo antes de ampliar tipografia.

## Paleta e superfícies

| Finalidade | Tokens de referência |
| --- | --- |
| Ambiente | `background`, `backgroundSubtle`, `surface`, `surfaceElevated` |
| Leitura | `textPrimary` para informação decisiva, `textSecondary` para apoio e `textMuted` para metadados com contraste verificado |
| Ação | `primary` e `primaryPressed` conforme o tema. A paleta Quadra identifica ação principal ou sucesso quando aplicada pelo tema. |
| Feedback | `success`, `warning`, `danger`, `info` com texto, forma ou ícone para comunicar o significado |
| Separação | `borderSubtle`, `borderStrong`, `borders.hairline`, `borders.focus` |

Use `spacing` na escala `8, 12, 16, 20, 24, 32`. `compactUiMetrics.gap` e `smallGap` orientam grupos compactos. Use `radius.internal`, `radius.card` e `radius.container` de acordo com a superfície. `radius.full` cabe em um controle circular ou pílula com função. Defina a hierarquia primeiro com superfície, borda e espaço. Reserve `shadow.card` e `shadow.elevated` para separação necessária entre planos. A política de cores e uso em exportações está nas [diretrizes de marca](docs/ui/brand-guidelines.md).

## Grid, navegação e componentes

- Use `ResponsivePage`, `ResponsiveGrid` e as capacidades da viewport e do container. Abaixo de `768 px`, preserve uma sequência única e a navegação inferior da rota. No workspace, a sidebar assume a navegação. A partir de `960 px`, a capacidade de dividir painéis depende também da largura interna. Abra duas colunas principais a partir de `1200 px`, conforme o [guia Web UI](.codex/skills/goatleta-web-ui/SKILL.md).
- Componha leiautes com `ScreenHeader`, `ModalSheet`, `Button`, `Pressable`, `AnchoredDropdown` e os estados de carregamento já existentes. Siga a [biblioteca de componentes](docs/ui/COMPONENT_LIBRARY.md), os [padrões de formulário](docs/ui/FORM_SETTINGS_PATTERNS.md) e as [regras responsivas](docs/ui/RESPONSIVE_RULES.md).
- Use `GoAtletaIcon` e o [registro de ícones](src/ui/icon-registry.tsx). O tamanho visível padrão é `16` ou `14` para hierarquia secundária. Preserve área de toque de `44` em controles compactos previstos pelas primitives. Ícones isolados de ação têm rótulo acessível. Navegação, sheets e ações fixas respeitam áreas seguras, teclado e rolagem.

## Estados, motion e acessibilidade

- Cubra repouso, foco, pressionamento, seleção, bloqueio, progresso, vazio, falha e sucesso conforme o fluxo. Preserve posição, dados editados e ação de recuperação. Distinga rascunho ou fila local de confirmação do servidor quando o fluxo suporta persistência offline.
- Aplique os tokens `motion.durationFast`, `durationBase`, `durationSlow` e a curva existente quando adequados. Uma transição comunica o que mudou e oferece feedback imediato. Preserve interrupção e alternativas de movimento reduzido. Reanimated e Skia ficam reservados a problemas que os controles atuais não resolvem com a fluidez necessária. [Motion do Go Atleta](.agents/skills/goatleta-design-system/references/motion.md)
- Verifique contraste em claro e escuro, semântica, foco visível, ordem de leitura, retorno de foco, zoom ou texto ampliado, alvos de interação e conteúdo sem corte. Para quadra, inclua uma mão, luz forte e recuperação após falha de rede conforme o contrato. Registre reflow web no navegador e gestos, áreas seguras e teclado em dispositivo nativo.

O [fluxo de Design Engineering](docs/ui/DESIGN_ENGINEERING_FLUXO.md) define como investigar, validar e registrar mudanças. A [escada de validação](docs/operations/validation-ladder.md) dimensiona os testes pelo risco.
