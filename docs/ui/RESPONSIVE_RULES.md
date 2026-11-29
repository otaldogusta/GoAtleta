# Regras responsivas

## Princípio

O celular tem uma experiência específica. Tablet e computador compartilham o
mesmo workspace, que libera navegação, painéis e densidade conforme a largura
real disponível. `tablet` é apenas o nome de uma faixa de largura; não significa
"mobile ampliado".

A orientação não define diretamente o layout. Ao girar o dispositivo, a largura
disponível muda e o sistema responsivo recalcula automaticamente suas
capacidades.

Não detectar layout por sistema operacional, user agent, nome do aparelho ou
orientação isolada quando a largura resolve o problema. `Platform.OS` pode
selecionar uma implementação compatível com a plataforma, mas não decide se a
interface é mobile ou workspace.

## Tiers e capacidades globais

| Faixa | Largura | Gutter | Comportamento inicial |
| --- | ---: | ---: | --- |
| `mobile` | `< 768` | 16 | Uma coluna e navegação inferior |
| `tablet` | `768–1099` | 24 | Workspace com sidebar compacta |
| `desktop` | `1100–1439` | 24 | Workspace com expansão da sidebar disponível |
| `wide` | `1440–1599` | 32 | Workspace com grid denso disponível |
| `ultrawide` | `≥ 1600` | 32 | Workspace amplo, limitado pela largura máxima da página |

Os breakpoints globais ficam em `src/ui/responsive-layout.ts`:

| Capacidade | Limite | Uso |
| --- | ---: | --- |
| `isMobile` | `< 768` | Experiência mobile dedicada |
| `usesWorkspaceShell` | `≥ 768` | Sidebar e ausência de navegação inferior |
| `supportsSplitView` | `≥ 960` | Autoriza painéis lado a lado se o container também couber |
| `canExpandSidebar` | `≥ 768` | Autoriza expansão temporária da sidebar sobre o conteúdo |
| `canPersistExpandedSidebar` | `≥ 1100` | Autoriza salvar a sidebar expandida no desktop |
| `supportsDenseGrid` | `≥ 1440` | Autoriza maior densidade de colunas |

Telas devem preferir essas capacidades a comparações de tier ou variáveis como
`isDesktop` e `isTablet`.

## Viewport e container

A viewport define as capacidades do shell. A largura interna do container define
se um componente realmente comporta colunas, tabela ou painel permanente.

- `useResponsiveLayout` resolve as capacidades da viewport.
- No web, a largura responsiva vem da viewport de layout do documento. Isso
  preserva o mobile normal e permite que “site para computador” no navegador
  móvel ative o workspace, mesmo quando o navegador reduz a escala visual.
- `useContainerResponsiveLayout` mede o container com `onLayout` e,
  quando disponível na web, `ResizeObserver`.
- `ResponsiveGrid` só divide regiões quando a viewport autoriza split view e o
  container possui pelo menos a largura mínima centralizada para o grid.
- Uma sidebar expandida pode reduzir o conteúdo; por isso largura de viewport
  sozinha não autoriza a divisão de um grid.

Breakpoints locais de container são permitidos quando representam a capacidade
intrínseca do conteúdo. Exemplo: a lista de turmas mantém `1040 px` para acomodar
painel de unidades e tabela sem comprimir colunas. Esses limites devem ter nomes
de capacidade, como `UNIT_PANE_MIN_CONTENT_WIDTH` e
`TABLE_LAYOUT_MIN_WIDTH`, nunca nomes de dispositivo.

Na lista de alunos, `STUDENT_TABLE_MIN_CONTENT_WIDTH` preserva a tabela a partir
de `760 px`. O filtro de unidade permanece um dropdown ancorado em todas as
larguras; abaixo desse limite, os alunos usam o layout compacto.

## Shell e navegação

No workspace nativo, a barra lateral fixa acomoda as barras do sistema nas
áreas seguras superior e inferior. No menu modal do celular, a área segura é
aplicada pelo contêiner do menu.

- Abaixo de `768 px`, a sidebar compacta não é renderizada e a navegação
  inferior fica disponível, respeitando as exceções de rota existentes. O
  botão de menu do cabeçalho abre a navegação lateral apenas como overlay.
- A partir de `768 px`, web, Android e iPadOS usam o workspace lateral e a
  navegação inferior desaparece.
- De `768` a `1099 px`, a sidebar começa compacta, entre 72 e 88 px, mas pode
  ser expandida temporariamente sobre o conteúdo.
- A partir de `1100 px`, a preferência expandida pode ser salva. Ao reduzir a
  janela abaixo desse limite, a sidebar recolhe automaticamente.
- A implementação web preserva tooltip, hover, foco e persistência local. A
  implementação native usa labels de acessibilidade e mantém expansão apenas na
  sessão.
- Sidebar e navegação inferior nunca aparecem ao mesmo tempo.

## Páginas, grids e painéis

- `ResponsivePage` controla gutter, largura máxima e centralização.
- `ResponsiveGrid` organiza composições `1`, `8/4`, `4/8` e `6/6`, mas só abre colunas
  quando viewport e container têm capacidade.
- Em workspace compacto, painéis secundários devem recolher, empilhar ou abrir
  sobre o conteúdo. Não reduzir destrutivamente a região principal.
- Em workspace amplo, usar painéis lado a lado e respeitar `maxContentWidth`.
- Tabelas podem ter rolagem interna controlada; a página inteira não deve criar
  rolagem horizontal.

## Mobile

No mobile, preservar uma coluna, gutter de 16 px, alvos de toque, ações
principais e todas as informações. Quando algo não couber: empilhar, recolher,
abrir em modal ou sheet, aplicar rolagem interna, ou levar para uma tela de
detalhe. Não esconder uma operação apenas por falta de espaço.

A densidade visual vem de `responsiveLayout.density`: títulos, corpo,
metadados, espaçamento de página e padding de cards variam por faixa, enquanto
alvos interativos permanecem com pelo menos 40–44 px. Componentes repetidos
devem receber a capacidade calculada pelo pai, evitando um listener de viewport
por item de lista.

## Proporção dos elementos

A escala de `responsiveLayout.density` descrita no
[Design System](DESIGN_SYSTEM.md#tipografia) é o padrão operacional: título de
página 18/24 no mobile e 20/26 no workspace, seção 16, corpo/card 12 e metadado 11.
O gap de página é 12, o de seção 8 e o padding de card é 10 no mobile e 12 no
workspace. Mais largura permite reorganizar conteúdo e regiões, sem aumentar
automaticamente fontes, ícones ou controles. Não usar uma imagem de anotação
redimensionada como medida CSS: conferir os elementos no viewport real.

`compactUiMetrics`, em `src/theme/compact-ui-metrics.ts` e reexportado por
`src/theme/tokens.ts`, reúne ícones de 16/14, controles visuais de 32 e alvos de
44 px, gaps e navegação. `OperationalText` fornece o corpo implícito de 12 px na
UI operacional; estilos explícitos prevalecem e textos operacionais aninhados herdam o pai.
O [contrato completo](DESIGN_SYSTEM.md#escala-operacional-compacta) preserva props
nativas e escala de texto. Aplicar a escala ao conjunto da composição; não criar
uma terceira escala inline por tela. Auth mantém bloco de 440 px e campos de
50 px; canvas, gráficos, mídia e exportações mantêm suas medidas específicas.

Em um ajuste de compactação, revisar fonte, ícones, espaçamento, padding e
composição dos controles em conjunto. Preservar alvos de toque e a escala de
texto do usuário sem transformar o alvo inteiro em um ícone ou botão visual
ampliado. As exceções de autenticação e primitives especializadas continuam
definidas nos próprios contratos.

Compacidade depende da composição, não só da fonte. Indicadores mantêm valor e
rótulo na mesma linha quando couberem e altura guiada pelo conteúdo. No mobile,
encurtar um rótulo claro ou refluir o conjunto sem inflar cards nem esticar ações
por toda a largura sem necessidade. Separar a pintura do controle de seu alvo de
toque; hover discreto, sem escala, com cores do tema e a mesma hierarquia das
referências aprovadas do produto.

Fichas e menus curtos ajustam a altura ao conteúdo; o limite vem da área útil
depois de safe area, teclado e ações fixas. Conteúdo longo ganha rolagem interna,
sem esconder o fechamento ou as ações principais. A reserva de navegação deve
acompanhar a barra real, evitando espaços excessivos e sobreposição com criação
rápida, chat ou outra ação flutuante.

Não aplicar `zoom` global ou `transform: scale` à página, alterar o zoom do
navegador ou desabilitar escala de texto para obter uma captura menor. A
responsividade pertence ao layout real e mantém foco, toque, seleção e leitura.

## Antes de criar um breakpoint local

1. Verificar se uma capacidade global já representa a decisão.
2. Confirmar se a decisão depende da viewport ou da largura do container.
3. Medir o container com o hook compartilhado quando a largura interna for a
   restrição real.
4. Definir o limite pelo conteúdo mínimo que precisa caber, não pelo nome de um
   aparelho.
5. Dar ao token um nome semântico e documentar a justificativa aqui.
6. Cobrir o limite exato, um valor abaixo e um acima em teste.

## Contratos de validação

- `resolveResponsiveTier` e `resolveResponsiveLayout` são puros e não acessam
  React, `window` ou `Platform`.
- Validar pelo menos mobile, tablet vertical, tablet horizontal, janela compacta
  de computador e desktop amplo.
- Conferir temas claro/escuro, foco, teclado, toque, URLs longas, modais, tabelas
  e ausência de overflow horizontal global.
- Não introduzir breakpoint local sem passar pelo processo acima.
