# Operação, validação e continuidade

Referência inspecionada: `d5120cff`, 05/10/2026. [Índice e regra de leitura](../README.md).

## Responsabilidade e implementação atual

Preparar ambiente local, validar mudanças e registrar entregas entre máquinas.
O projeto usa Node 24, Expo/React Native/TypeScript e Supabase; versões exatas
ficam em [package.json](../../../package.json) e lockfile. Não instalar ou
atualizar dependências apenas para organizar documentação.

| Entrada | Responsabilidade |
| --- | --- |
| [dev-setup.mjs](../../../scripts/dev-setup.mjs), [.nvmrc](../../../.nvmrc) | Setup e doctor de pré-requisitos |
| [metro.config.js](../../../metro.config.js), [metro-cache-io.cjs](../../../scripts/metro-cache-io.cjs) | I/O de cache get/set em FIFO, oito slots e retry restrito para EMFILE/ENFILE |
| [validate.cjs](../../../scripts/release/validate.cjs), [validation-cache.cjs](../../../scripts/release/validation-cache.cjs) | Executor limitado a dois processos por padrão, recibos por conteúdo/ambiente |
| [core-ci.yml](../../../.github/workflows/core-ci.yml), [eas-update.yml](../../../.github/workflows/eas-update.yml) | Validação do app, build web e teste de concorrência em PostgreSQL rodam em paralelo. O Expo aguarda o sucesso dos três em **Core checks**. |
| [build_inventory.py](../../product/build_inventory.py), [inventory-template.html](../../product/inventory-template.html) | Dados e apresentação do checklist gerado |
| [sentry.ts](../../../src/observability/sentry.ts), [vercel-analytics.ts](../../../src/observability/vercel-analytics.ts) | Observabilidade com tratamento de privacidade |
| [patches](../../../patches/) | Compatibilidades aplicadas pelo postinstall; não remover sem investigação |

## Contratos e decisões

- Inspecionar branch, diff staged/unstaged e untracked antes de editar. Não resetar,
  limpar, trocar checkout ou sobrescrever artefatos de outros trabalhos.
- A [escada de validação](../../operations/validation-ladder.md) decide o nível:
  documental = referências/formato/diff; micro UI = ciclo rápido; funcional =
  testes/tipos/smoke; dados/autorização = integração e escopo; publicação = release.
- `npm run build:small -- --base=<commit> --test=<arquivo>` valida correções
  visuais limitadas com Jest focado e build, sem substituir o CI completo.
  Paths sensíveis e mudanças comportamentais são recusados. Em release direto
  autorizado, push somente para `main` evita o preview duplicado da mesma revisão.
  Critérios em [validação de release](../../operations/release-validation.md).
- `npm run build:verified` executa checks e export; `validate:app` executa checks.
  O executor invalida recibos por inputs e não confia neles no CI. Reaproveitar
  somente o que o executor aceitar; não fabricar registros de aprovação.
- O loop de UI começa em `localhost:8081`. HTTP 200, export e fila de deploy não
  provam fluxo autenticado nem produção pronta.
- Cache Metro em 04/11: get/set compartilham oito slots; somente EMFILE/ENFILE
  têm três retries de 50/150/350 ms, mantendo o slot. `clear` segue síncrono.
  Nove testes/config/lint e export local passaram; reinício preservou companion
  e uma cópia física retomou de 39% para 40% e concluiu a 100% antes do reload.
  Original/nova UI conferidos após reload. O limite cobre I/O de cache, não
  todos os handles; HMR sem ensaio prolongado. [Operação Windows](../../operations/workstations.md#windows-local-node-e-cache-do-metro--04112026).
- `npm run test:e2e` chama reset do banco local por padrão; só usar com banco
  descartável autorizado. Esta tarefa documental não executa esse comando.
- Checklist: preservar títulos/IDs, notas e marcações pessoais; editar o Python
  e regenerar HTML. `code`, `recorded`, `pending`, `verify`, `future` distinguem
  existência, evidência datada, pendência, conferência e proposta.
- Commit, push, PR, migrations e deploy são atos separados que exigem escopo
  autorizado. Scripts disponíveis não constituem autorização para executá-los.
- O patch fixado em `expo-router@57.0.17` sincroniza o índice no POP do navegador
  e compõe `UNSTABLE_router` com `useMemo`, preservando a função Expo original
  quando não há override do chamador. `postinstall` aplica pelo `patch-package`
  existente e verifica versão/hashes dos dois arquivos em
  [check-expo-router-history-patch.cjs](../../../scripts/check-expo-router-history-patch.cjs).
  A aplicação real passou duas vezes numa fixture pristina de dois arquivos,
  com idempotência e sem tentativas de rede/subprocessos; não substitui `npm ci`
  completo. Atualizar o SDK exige revisar esse contrato; [evidências e pendências](../../operations/performance-boot-soak-local-2026-10-24.md).

## Fontes e o que é histórico

- [Listas e memória de 25/10](../../operations/performance-lists-memory-local-2026-10-25.md):
  DTOs, ficha sob demanda, cache web, RPC financeira e histórico de vídeo;
  resultados sintéticos locais separados de memória do isolate e validação remota.
- [Consulta global/startup e soak de 24/10](../../operations/performance-global-startup-round2-local-2026-10-24.md):
  versão local imutável, comparações completas e experimento descartado; não comprova produção.
- [Workstations](../../operations/workstations.md): preparação e continuidade.
- [Handoff](../../operations/handoff.md): log de decisões/entregas com datas;
  localizar a seção pertinente por busca, sem carregar toda a cronologia.
- [Release validation](../../operations/release-validation.md): contrato do
  executor; tempos e contagens de 02/10 são medições históricas.
- [Produção](../../operations/production.md): runbook de publicação/rollback,
  não evidência de implantação do checkout atual.
- [Engineer](engenharia-assistida.md): ferramenta separada do runtime do produto.

## Validação relevante

Nesta organização: inspeção estática e verificações documentais registradas no
[registro da revisão](../revisao-2026-10-05.md). Para mudança do executor, existem
[testes de validação](../../../scripts/release/__tests__/validation.test.ts).
Para entrega funcional futura, seguir a escada e declarar separadamente testes
unitários, SQL, browser, aparelho e ativação remota. Não ampliar checks por hábito.
O [smoke local de consultoria](../../operations/consultation-authenticated-local-smoke-2026-10-05.md)
registra um limite de setup: ligação de dependências pode resolver rotas em outro
checkout. Conferir as fontes carregadas antes de aceitar evidência de navegador.
A [preparação permanente posterior](../../operations/worktree-local-ready-2026-10-05.md)
instalou dependências próprias e configurou o backend local; não alterou o banco
compartilhado nem publicou o pacote.

- Recuperação de 06/11: módulo numérico 3349 voltou a carregar após restart do
  Metro/cache de compilação e reload do cliente, preservando companion e dados.
  Smoke exercitou o lazy de revisão com vídeo/rally reais; [procedimento e limites](../../operations/workstations.md#módulo-numérico-desconhecido-no-metro--recuperação-local-de-06112026).
