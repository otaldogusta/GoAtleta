# Design Engineering no Go Atleta

## Organização das responsabilidades

As skills de projeto ficam em `.agents/skills`, com um `SKILL.md` por diretório e os campos `name` e `description` no front matter. O Codex carrega as instruções completas quando seleciona a skill. Papéis são responsabilidades de trabalho e podem compartilhar uma skill ou um agente da equipe. Os perfis e o limite de concorrência continuam na [organização da equipe](../operations/equipe-codex.md). [Padrão oficial de skills do Codex](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

| Papel | Skill e recursos | Entrega |
| --- | --- | --- |
| Design Director | [Direção visual](../../.agents/skills/goatleta-art-direction/SKILL.md) | Direção aprovada por superfície, com referência e decisão explicadas. |
| UX Architect | [Arquitetura da jornada](../../.agents/skills/goatleta-ux-architecture/SKILL.md), [Courtside UX](../../.agents/skills/goatleta-courtside-ux/SKILL.md) para quadra | Percurso por papel, custo em interações, estados e critérios. |
| Design System Engineer | [Design System](../../.agents/skills/goatleta-design-system/SKILL.md) | Tokens, primitives e exceções com impacto demonstrado. |
| Mobile UI Engineer | [Design System](../../.agents/skills/goatleta-design-system/SKILL.md) e [Courtside UX](../../.agents/skills/goatleta-courtside-ux/SKILL.md), com [Web UI](../../.codex/skills/goatleta-web-ui/SKILL.md) para Expo Web | Fluxo compacto responsivo e evidência de cada plataforma exercitada. |
| Motion Designer | [Design System](../../.agents/skills/goatleta-design-system/SKILL.md) com a [referência de movimento](../../.agents/skills/goatleta-design-system/references/motion.md) | Mudança de estado legível, interrupção e alternativa de movimento reduzido. |
| Typography Specialist | [Direção visual](../../.agents/skills/goatleta-art-direction/SKILL.md) e [Design System](../../.agents/skills/goatleta-design-system/SKILL.md) | Hierarquia, legibilidade e quebra em texto real. |
| Visual Engineer | [Direção visual](../../.agents/skills/goatleta-art-direction/SKILL.md) e skill oficial do gerador ou Figma quando necessário | Mídia com origem, licença, proporção, crédito e fallback definidos. |
| Design Critic | [Crítica de design](../../.agents/skills/goatleta-design-critique/SKILL.md) | Achados reproduzíveis que orientam o próximo ajuste. |
| Accessibility Auditor | [Auditoria de acessibilidade](../../.agents/skills/goatleta-accessibility-audit/SKILL.md) | Evidência manual e automatizada, com limites por plataforma. |
| Visual QA Engineer | [QA visual](../../.agents/skills/goatleta-visual-qa/SKILL.md) e [Testes](../../.agents/skills/goatleta-testing/SKILL.md) | Comparativos, regressões executadas e lacunas registradas. |

## Ciclo de trabalho

1. **Delimite.** Identifique perfil, rota, dados, tarefa principal e caminhos críticos. Classifique a mudança pela [escada](../operations/validation-ladder.md). Abra o [guia de contexto](../context/README.md), a implementação existente e apenas as referências necessárias.
2. **Capture.** Rode o app local com conta e dados sintéticos. Salve o estado anterior com dimensões, tema, papel, fixture e estado. Registre fontes históricas ou ausência de uma captura equivalente.
3. **Proponha e implemente.** Use o [DESIGN.md](../../DESIGN.md). Separe a intenção da referência do componente a reutilizar e preserve navegação, dados, permissões e funcionamento offline. Faça a primeira aplicação em uma superfície representativa.
4. **Inspecione e critique.** Exercite entrada, execução e saída. Compare o render com a referência escolhida, registre diferenças concretas e corrija regressões dentro do escopo. Use perfis de revisão e teste independentes conforme as regras da equipe.
5. **Valide e registre.** Salve capturas antes e depois no [Inventário Visual](README.md), acrescente comandos e resultados reais ao recorte validado e mantenha a decisão de publicação separada.

## Ferramentas por evidência

| Evidência | Ferramenta principal | Uso e limite |
| --- | --- | --- |
| Estado web e fluxo repetível | Chromium com Playwright ou navegador conectado | Playwright oferece asserts, viewport e fixtures de rede. A inspeção via navegador conectado complementa o teste repetível. Compare os mesmos dados nos dois estados. |
| Interação nativa | Maestro quando disponível, ou dispositivo/emulador com ADB e interação manual | Verifique gestos, teclado, áreas seguras, texto ampliado e leitor de tela quando aplicável. Registre sistema e dispositivo. |
| Acessibilidade web | Axe quando disponível, somado a teclado manual e inspeção da árvore | A varredura cobre regras automatizáveis. Valide ordem, foco, recuperação, contraste e compreensão manualmente nos estados relevantes. |
| Desempenho | DevTools ou Playwright trace e Lighthouse para o recorte web quando disponível | Repita condições equivalentes. Colete a medida que corresponde à hipótese. Uma auditoria de carregamento web mede uma superfície diferente da latência de toque nativa. |
| Figma | Conector Figma existente no Codex e skills oficiais correspondentes à operação | Confirme a presença no host. Use `figma-design-to-code` antes de acessar o contexto de um design e `figma-use` antes de executar operações no canvas. O código e o design system do projeto continuam sendo as fontes de implementação. |
| Inspeção de artefato distribuído | REA quando conectado e pertinente ao pedido | Use apenas quando for necessário investigar um artefato ou comportamento que o código do projeto não resolve. A checagem do pacote e do registro é distinta da conexão ativa no host. |

Quando o Codex já oferece conector ou skill oficial para uma tarefa, prefira a integração presente. Só instale uma alternativa depois de comparar o que falta, suas permissões e as dependências. Mantenha referências externas versionadas em documentação quando servirem apenas para consulta. Antes de executar um helper novo ou atualizado, aplique a [revisão de execução](../operations/skill-governance.md#execução-de-helpers).

## Matriz de QA visual

Use `http://localhost:8081` como primeiro alvo web. Uma alteração estrutural responsiva deve incluir a largura reportada e o recorte de `390 × 844`, `834 × 1194` e `1440 × 1024` quando aplicável, com claro e escuro e tamanhos limítrofes se o componente muda de composição. Use o ciclo rápido da escada para alterações pequenas. Valide conteúdo curto e longo, carregando, vazio, falha, retorno de foco e persistência conforme os comportamentos realmente afetados.

Capture com tema, viewport, papel, estado, fixture e versão identificáveis. Exercite navegação por teclado e os alvos clicáveis. Revise capturas pela hierarquia, overflow, cortes e relação com navegação e áreas fixas. Diferencie comparação manual de screenshot, regressão Playwright, teste nativo e diagnóstico estático. Guarde dados sintéticos e evidência no diretório apropriado. Sessões, traces e capturas com dados pessoais ficam fora do Git.

Verifique o destino local antes de testes que gravam. [`scripts/test-e2e.js`](../../scripts/test-e2e.js) executa reset por padrão e deve ser usado somente com banco local descartável. Mocks e contas sintéticas precisam estar isolados de serviços reais. Registre estado e observação separados por plataforma e indique as etapas que ainda precisam de dispositivo ou serviço externo.

## Piloto em Gestão → Instituição → Capão da Imbuia

O [teste visual da ficha](../../scripts/validation/unit-profile-visual.cjs) parte do Expo Web em `localhost:8081`, intercepta o Supabase e o Maps com dados fictícios e bloqueia os demais serviços externos. Execute `node scripts/validation/unit-profile-visual.cjs` com o módulo Playwright acessível. `GOATLETA_PLAYWRIGHT_PATH` aceita um caminho absoluto para uma instalação existente. `GOATLETA_BROWSER_CHANNEL` escolhe o navegador instalado e usa Chrome por padrão. `GOATLETA_VISUAL_OUTPUT` define onde gravar as capturas para o Inventário.

O percurso verifica a foto por solicitação, uma falha seguida de nova tentativa, layout de capa, links e crédito, ordem de Tab, retorno de foco e edição com rascunho preservado. As medidas do clique até a foto usam a rede simulada e servem para comparar o percurso da fixture. Latência do Google e desempenho sob luz ou em rede de quadra requerem uma rodada própria.

Em 27/11/2026, passaram 16 testes focados em Jest, checagem de tipos, lint do piloto e oito cenários Playwright. A matriz combinou claro e escuro em 390 × 844, 834 × 1194, 1272 × 867 e 1440 × 1024. Rota e ligação passaram no contraste de 4,5:1 para os textos medidos e tinham alvos de pelo menos 44 px de altura. O acionamento por toque foi simulado no viewport compacto. O antes no Inventário vem da captura histórica da mesma superfície com a mesma imagem de teste. O nome e o endereço da fixture foram ajustados para identificar o piloto.

Neste host, o conector oficial de Figma respondeu ao teste de autenticação. O REA 6.10.1 foi registrado como MCP do Codex, com skill alinhada no diagnóstico e 263 ferramentas listadas por stdio. As sessões abertas antes da configuração precisam recarregar a lista de ferramentas. A inspeção visual e os testes web usam o navegador existente e Playwright. O ADB respondeu sem dispositivo conectado e não encontrou um AVD local no recorte testado.
