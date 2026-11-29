# Desempenho da chamada, planejamento, scouting e exportações

Conferência local de 23/11/2026 das 31 dicas do material de referência. As medições abaixo usam dados fictícios e delimitam qual parte do fluxo foi cronometrada.

## Mudanças e medidas

| Fluxo | Evidência local |
| --- | --- |
| Chamada web integrada | Antes, uma foto pendente impedia a primeira marcação. O teste mantém a foto pendente, marca presença e confere o rascunho. A lista passa a ser utilizável após as verificações de identidade e rascunho. Uma resposta de foto antiga é descartada ao trocar de data. O resumo e o histórico da visão geral são carregados na sua própria aba. |
| Planejamento | Na rota unificada, montar 12 meses com 52 semanas passou de 624 para 52 construções de calendário semanal. O teste cobre a semana que atravessa dois meses com uma aula cancelada. A agenda mensal também reutiliza a seleção de semanas na busca dos planos diários. |
| Scouting de vídeo | A timeline ordena os contatos uma vez e usa os limites de tempo para selecionar cada rally. A bancada calcula apenas os grupos de marcadores exibidos. Com 10 mil contatos já ordenados e 500 intervalos, a seleção levou 25,07 ms com uma varredura por intervalo e 0,24 ms com busca binária, considerando todos os 500 intervalos (medianas). Essa medida exclui desenho e decodificação do vídeo. |
| Exportação de chamadas | Metadados e contadores de cada turma são reutilizados, e a ordenação por nome usa um comparador pt-BR compartilhado. Com 80 turmas, 2 mil atletas e 40 mil marcações em 20 datas, a mediana de montagem dos dados passou de 5.945,2 ms para 88,7 ms em Node local. O ensaio exclui banco, criação do PDF/XLSX e download. |
| Larguras do XLSX | Colunas com largura definida dispensam a medição das células. Colunas automáticas continuam considerando o conteúdo, inclusive quando as linhas têm comprimentos diferentes. |
| Busca dentro da turma | A filtragem local responde à mudança de texto sem a espera fixa de 250 ms. Uma busca só com letras compara os campos de texto e deixa de casar com qualquer telefone ou matrícula via sequência numérica vazia. |

Nos dois ensaios cronometrados, foram feitas duas passagens de aquecimento e sete medidas. A revisão comparou os valores retornados antes e depois em 288 combinações de filtros da exportação, 15 configurações de largura da planilha e 4.489 intervalos da timeline. Os testes de componente exercitam foco, rascunhos e rallies sobrepostos.

## Navegador móvel e falha de rede

O Chrome em 390 × 844 acessou o Expo e o backend locais com uma conta fictícia. Com 100 ms adicionais por requisição REST, uma abertura do editor com o elenco reduzido levou 479 ms até o commit da lista. A marcação levou 167 ms até o commit, a confirmação online de Salvar levou 1.694 ms e a reabertura levou 442 ms. O banco local confirmou uma escrita e a marca esperada.

Na execução final com as duas projeções, a ficha da turma recebeu cinco campos para contar atletas e contatos ausentes. O editor recebeu quatro campos por atleta e três vínculos retornaram apenas o ID do atleta. Os três atletas já faziam parte da turma principal. A inclusão por vínculo adicional exclusivo foi exercitada nos testes de repositório. O monitor também observou uma leitura integral de alunos no percurso que inclui inicialização e relatório, sem atribuição a uma etapa específica.

Ao cortar o acesso à API, a marcação e a observação sobreviveram ao fechamento e à reabertura. Uma segunda marcação também ficou na fila. Ao restaurar a rede, uma RPC confirmou os dois registros, a fila esvaziou e o relatório mostrou um presente. Nessa execução, a abertura levou 726 ms e a marcação 109 ms. São amostras de desenvolvimento.

No planejamento, a conta local abriu a turma sem ciclo e exibiu “Configurar periodização”. Em um segundo cenário, o navegador recebeu uma semana sintética e abriu os detalhes de duas datas no workspace unificado. O teste de artefatos produziu PDF e reabriu o XLSX para conferir suas abas e os dados de presença.

A rodada final passou em 152 testes de dez suítes. O diagnóstico de encerramento do Jest identificou um timer de limpeza do SDK Sentry importado pela suíte de chamada. Também passaram a verificação de tipos do app, o guardrail de organização, a checagem de performance do repositório e a conferência do diff.

## Verificação em aparelho físico

O Samsung Galaxy S25 (SM-S931B, Android 17) executou o app web no Chrome 158 em uma aba privada, com viewport real de 411 × 796 CSS px e DPR 2,625. ADB encaminhou o tráfego por USB ao Expo de desenvolvimento e ao backend local com dados fictícios. Cada requisição REST recebeu 100 ms adicionais de latência.

| Etapa da chamada online | Uma execução no aparelho |
| --- | ---: |
| Início da leitura até o commit da lista no React | 535 ms |
| Marcação aceita até o commit da alteração no React | 91 ms |
| Salvar até a confirmação do servidor | 1.715 ms |
| Reabertura até o commit da lista | 520 ms |

O banco e a tela reaberta confirmaram a marcação após uma única RPC. A ficha, o editor e as matrículas usaram as projeções esperadas com filtro de organização. Os tempos descrevem uma execução local e não medem o paint físico, o APK ou a latência do piloto em rede móvel.

Com a API bloqueada e o estado de rede alterado somente na aba privada, o rascunho conservou a marcação e a nota de 24 caracteres após fechar e reabrir a aba. A segunda marcação também ficou disponível sem conexão. Ao reconectar, uma única RPC confirmou os dois registros, a fila esvaziou e o relatório indicou um presente. Nessa execução, a lista levou 605 ms e a marcação, 96 ms até o commit. O Metro permaneceu acessível para servir o app.

No planejamento unificado, o professor autenticado no backend local abriu o detalhe de 02/11 às 18h, fechou o painel e abriu o de 04/11 às 18h. O navegador do aparelho recebeu respostas sintéticas para turma, ciclo e semana.

## APK Android

No Galaxy S25, o pacote já instalado `com.otaldogusta.goatleta` informou versão 1.0.3, código 4. Três inicializações a frio por `am start -S -W` retornaram 374, 363 e 408 ms de `TotalTime` para a atividade (mediana de 374 ms). A tela de entrada ofereceu Entrar e Criar conta. A medição Android termina na apresentação da atividade e não inclui autenticação ou disponibilidade da chamada.

A validação autenticada usou o APK independente `com.otaldogusta.goatleta.performanceqa20261123`, arm64, com bytecode Hermes embarcado e OTA desativado. A instalação foi separada da versão 1.0.3 e o hash do APK no aparelho coincidiu com o arquivo local (SHA-256 `5705f9bda14236af8b59a644a462d7ef4bf07766ba10a49f5c91e47a65a380be`). O build de QA excluiu o lint vital da variante após esgotar o Metaspace do Gradle. A configuração de teste encaminhou o backend local por USB, com 100 ms adicionais por requisição REST. O Metro não participou da execução.

| Cenário nativo no painel de chamada da turma | Resultado observado |
| --- | --- |
| Marcar, salvar e reabrir online | Em data inicialmente vazia, uma RPC confirmou a presença. Foram 302 ms do comando de toque via ADB à resposta da RPC observada pelo proxy em uma execução. A marca foi conferida no banco e na interface após encerrar e reabrir o processo. Esse intervalo difere da métrica de commit do React usada no Chrome. |
| Rascunho e início a frio sem API | Após marcar e anotar com a API bloqueada, o painel mostrou “Rascunho salvo neste dispositivo”. Após force-stop, o APK apresentou “Ocorreu um erro ao iniciar” e “Tentar novamente”. A chamada ficou inacessível enquanto a API estava indisponível. Ao reconectar e tentar novamente, abriu o início. Voltando à mesma turma e data, a marca e a nota estavam intactas, com o banco ainda vazio para essa data. |
| Salvar offline e sincronizar | Com o painel aberto, foi possível salvar sem API, acrescentar a falta do segundo aluno e salvar novamente. O banco continuava vazio. Após restabelecer a API, houve uma confirmação da substituição do dia, e o banco mostrou uma presença com a nota de 19 caracteres e uma falta. Nova abertura a frio online exibiu as duas marcações selecionadas. |

O bloqueio atingiu o backend da instalação de QA e preservou a rede do aparelho. Nesse primeiro APK, o início a frio falhou antes da abertura do editor.

Na tela nativa separada `/class/[id]/attendance`, a presença também foi salva e reaberta após encerrar o processo. O banco confirmou o registro para a data escolhida, e o controle do aluno reabriu marcado. Em uma execução, o intervalo do comando de toque à resposta da RPC no proxy foi de 284 ms.

O planejamento nativo abriu e fechou os detalhes de 02/11 e 04/11, ambos às 18h. O professor autenticado acessou registros de turma, ciclo e semana no Supabase local. A turma sintética dedicada foi removida após o teste.

### Retomada pelo ícone no Galaxy S25 após a correção

A revisão testada guardou o último destino da chamada integrada por conta e
organização, recuperou o editor local sem APIs do navegador e reconheceu a
exceção de transporte do Expo no Android. O primeiro reteste físico ainda
barrava o professor na resolução de papel e organização. O APK corrigido tem
SHA-256 `67dda2034d24c29339634d996333d1fd008f49ac1b447f22d11be036c4efc039`;
o arquivo instalado por atualização manteve a assinatura e os dados de QA.

Com a turma de teste aberta em 14/11, o proxy interrompeu a API antes da
primeira marcação. O professor registrou uma presença e concluiu a observação.
Após encerrar o processo, a abertura pela ação Android `MAIN/LAUNCHER`, sem URI,
mostrou a turma, a data, a presença e o texto da nota. O professor marcou uma
falta ainda offline. A leitura independente do banco continuou vazia. Ao liberar
somente as consultas de papel, as duas marcações continuaram disponíveis.
Com o vínculo da organização novamente acessível, a sincronização enviou as
alterações. O banco confirmou exatamente uma presença com a nota original e
uma falta. Ao reabrir online, o painel mostrou os dois alunos marcados.
O proxy registrou uma única escrita confirmada. Em seguida, o professor saiu
da conta e o APK foi encerrado. Abrir pelo ícone sem API mostrou a entrada,
sem expor o elenco. A retomada autenticada levou 9,05 s em uma execução,
incluindo a espera e leitura da interface pelo UI Automator.

O teste usou a API local encaminhada por USB no APK arm64 de QA. A verificação
da biometria e da expiração da sessão foi automatizada. Os módulos de retomada
conferiram com o bundle. Três telas receberam alterações concorrentes após
o recorte usado no build (agenda, ficha da turma e início do professor).

## Conferência das 31 dicas

| Itens | Resultado no código |
| --- | --- |
| 1, 2 | O planejamento usa skeleton em `UnifiedPlanningWorkspace.tsx`. A galeria de vídeo observa visibilidade em `VideoGallery.web.tsx`. Na chamada, as fotos agora chegam depois da lista. |
| 3, 4 | A turma filtra localmente de imediato. A verificação de nome no cadastro mantém debounce. O painel de presença já marca no estado local, mantém rascunho e distingue gravação local e sincronização. |
| 5, 6, 7 | `load-xlsx.ts` carrega a biblioteca de planilhas e suporte a codepages sob demanda. Há carregamento tardio do PDF e do estúdio compartilhado. O bootstrap em `app/+html.tsx` inicializa tema e navegação. Remoção de dependências ou adiamento adicional requer atribuição de custo no bundle inicial. |
| 8, 9 | A lista de turmas já usa `FlatList`. O trabalho repetido identificado na timeline foi reduzido. Não houve medição de redesenho de todas as linhas da chamada em dispositivo. |
| 10, 11 | A câmera web do scouting usa Inter local com `font-display: swap`. Há textura WebP na quadra. A escolha de formato e tamanho de outras imagens requer medir a transferência e conferir a qualidade por superfície. |
| 12, 13, 14 | Uma requisição HEAD a um bundle público versionado de goatleta.com retornou HTTP 200 pela Vercel com Brotli e `Cache-Control: public, max-age=0, must-revalidate`. O navegador pode guardar o arquivo e precisa revalidá-lo. Esse resultado cobre um arquivo JS público. O serviço de vídeo privado define `no-store`. |
| 15, 16, 17 | A chamada integrada evita buscar o mesmo editor para a visão geral enquanto ela está fechada. O scouting tem histórico paginado. Na chamada, elenco e registros são lidos em lote e as leituras independentes já ocorrem em paralelo. |
| 18, 19 | `src/api/ai.ts` implementa limites de espera e streaming do assistente. O resultado pedagógico estruturado segue seu fluxo de geração e salvamento. |
| 20, 21 | A montagem local da exportação tinha custo repetido comprovado. Fila de processamento e Redis precisariam de medidas de espera residual e de volume de leituras compartilhadas. |
| 22, 23, 24 | O Expo web já usa saída estática. Região de execução, distância até o banco e saturação no pico exigem observação do serviço em operação. |
| 25, 26, 27, 28 | O carregador de presença lê por turma e data. A migration `2026021404_refine_admin_reports_views.sql` contém índice por organização, turma e data. O editor passou a solicitar quatro campos dos atletas e o resumo de contatos da turma passou a usar a própria projeção. Vínculos adicionais ativos seguem em lote e o cache offline do editor guarda apenas ID e nome do atleta junto aos registros do dia. As consultas seguem a camada de acesso existente. Plano SQL e utilização do pool em produção permanecem sem medição. |
| 29, 30, 31 | O app já tem breadcrumbs de duração em `src/observability/perf.ts`. O painel integrado disponibiliza três medidas locais na Performance Timeline. A chamada foi exercitada em aparelho físico. A distribuição de latências com usuários reais permanece pendente. |

No navegador, `performance.getEntriesByType("measure")` inclui o registro mais recente de cada etapa do painel. `attendance.roster.commit` mede do início da carga ao commit da lista no React. `attendance.mark.commit` mede da marcação aceita ao commit da alteração. `attendance.save.confirmed` mede de Salvar à confirmação sincronizada e exclui a fila offline. As medidas contêm nomes fixos e duração. O tempo até o próximo quadro físico e a distribuição de latências no piloto exigem coleta própria.
