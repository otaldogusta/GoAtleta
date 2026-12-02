# Exportação de chamadas por turma

Pacote de 26/10/2026, com publicação na main autorizada pelo usuário. Sem mudanças de banco.

## Lista mensal da turma

Na ficha da turma, **Exportar chamada** abre o mês e a matriz de fundamentos.
Na aba de configurações do PDF, o professor pode escolher quais colunas imprimir
e ajustar o nome da turma e da unidade para aquela cópia. Campos em branco usam
os nomes do cadastro. Ao reabrir a exportação, o modal começa com os valores da
turma. O XLSX continua usando os dados cadastrados.

O campo **Professor** da lista mensal e do consolidado usa o titular cadastrado na equipe da turma. Quando não há titular identificado, o PDF exibe **Professor não definido**.

### Folha mensal da Promoon com QR code

Na **Turma Sábado Angels 3**, das 11h às 12h no Capão da Imbuia, escolha o mês em
**Exportar chamada** e use **PDF Promoon com QR**. A folha A4 em paisagem segue
o original da Promoon, com marca, nomes, uma coluna por data, C e F, observações,
linhas livres para experimentais e espaço para a assinatura do professor. As
marcações registradas no mês saem impressas. Os campos sem registro ficam em branco.

O QR da primeira página abre direto o editor de chamada da turma. Depois do
login, quando necessário, o app carrega a Promoon para quem tem permissão e
abre a aula mais recente do mês impresso. Se o mês só tiver aulas futuras,
abre a primeira. A data considera a grade, as reposições confirmadas e as
chamadas registradas. O professor pode mudar a data pelo calendário do editor
e lançar presença ou falta pelos botões da chamada.

O endereço HTTPS leva apenas os identificadores da turma, da instituição e do
mês. O acesso à turma continua sujeito às permissões vigentes.

Em 02/12/2026, o QA web abriu o editor pelo QR após login, mudou a data com a
seta da chamada, salvou presença e falta fictícias e verificou o bloqueio para
uma conta externa. Publicação e teste em aparelho físico estão pendentes.

## Composição do relatório consolidado

Na lista de turmas, **Exportar chamadas** abre a aba **Filtros**, com o período
e os critérios da consulta. Em **Configurações**, a coordenação pode editar a
instituição, a turma e a unidade para o PDF. O nome da instituição aparece ao
lado de **Go Atleta** no cabeçalho. Em **Turma a personalizar**, cada turma
pode receber um nome de impressão e uma unidade, como Pinhais ou Capão da
Imbuia. Campos vazios usam o cadastro. Os nomes do XLSX vêm do cadastro.

O nome oficial fica em **Gestão → Instituição**.
Depois de salvar, uma nova exportação usa esse nome como padrão.

Os campos de nome seguem a altura dos seletores do modal. As listas de opções
das duas abas abrem sobre o formulário, ancoradas no campo, e mantêm o rodapé
na mesma posição.

O resumo identifica o professor e os estagiários da equipe atual em colunas próprias. Uma turma incluída no recorte pode ter zero presenças e zero faltas. Nesse caso, a frequência aparece como traço.

O PDF A4 paisagem começa com indicadores e resumo das turmas. Abaixo de **Chamadas por turma**, o subtítulo reúne as unidades incluídas e o período. Depois, cada turma
ocupa páginas próprias, com todos os seus meses em ordem antes da próxima turma.
Cabeçalho: nome, unidade, grupo, local, horário e dias, faixa etária, nível e
professores. Horários e nível seguem a apresentação da lista de turmas; estes
metadados representam a configuração atual, não uma reconstrução histórica.

A grade mensal inclui as datas de aula previstas no período, inclusive quando
a turma inteira está sem chamada naquele dia. Os totais de presença, falta e
frequência usam somente as marcações registradas.

A grade mensal mostra atletas em ordem alfabética, vínculo atual, datas,
presenças e faltas. `P` significa presente, `F` faltou e `-` ausência de registro
no recorte. Não inferir falta a partir de matrícula, calendário ou célula vazia.
Identidades de turma e aluno usam IDs para preservar homônimos.

Meses extensos são divididos em até 12 datas por página. A paginação vertical
reserva linhas adicionais para nomes longos, repetindo a identificação completa,
o mês, as datas e a legenda; nenhuma linha é truncada. Os totais P/F por atleta
representam o mês inteiro do recorte e se repetem nas partes, como informa a
legenda. O XLSX conserva registros individuais e adiciona os mesmos metadados nas
abas por turma; Contexto e Resumo permanecem disponíveis.

## Filtros e limites

Preservados período, unidade, turma, professor, atleta, presença e vínculo.
Os indicadores gerais mantêm o cálculo anterior ao filtro de presença; a nota
do resumo explica isso. Grades e seus totais incluem apenas os registros
exportados. Não adicionar notas, dados de saúde, financeiro ou fotos ao documento.

## Evidência local

Testes focados cobrem metadados, meses/anos, homônimos, célula sem registro,
paginação com 35 atletas e 31 datas, preservação de cada marcação e XLSX reaberto.
Amostra fictícia gerada pelo renderer real (`node scripts/validate-attendance-artifacts.mjs --review`),
com 33 atletas em uma turma, 18 datas por mês, duas turmas e dois meses. Páginas
renderizadas e inspecionadas localmente; artefatos em `.tmp/attendance-review/`,
fora do Git. Isso não confirma o download pelo fluxo autenticado do navegador.

Fontes: `src/screens/classes/application/attendance-export.ts`,
`attendance-export-groups.ts`, `src/pdf/attendance-summary-document.web.tsx` e
`src/pdf/templates/attendance-summary.ts`.

## Sincronização do localhost

Em 26/10, a implementação foi copiada do checkout 031b para o 577e que atende
localhost:8081, após confirmar ausência de alterações concorrentes nesses arquivos.
A página precisou ser recarregada para abandonar o módulo PDF já carregado.
Download autenticado confirmado: chamadas-organizacao-2026-10-01-2026-10-26 (2).pdf,
15 páginas. Página de Hipopótamos renderizada e inspecionada: horário, dias,
idade/nível e grade mensal com P/F. 23 testes focados e tipos passaram.
A publicação ocorre pela integração Git da main; confirmação do deploy e CI permanece separada das evidências locais.

Conferência adicional: fluxo global com Todos os professores, Todas as unidades,
Todas as turmas e intervalo 01/09/2026–30/09/2026 gerou o PDF novo de 12 páginas,
712 registros e seis turmas com chamadas no período. Resumo e página mensal
de Hipopótamos foram renderizados e inspecionados. Não foi necessário alterar
o exportador individual da turma; a investigação desse caminho foi descartada
após o usuário confirmar o fluxo global.

## Preparação da release

O pacote inclui exportação consolidada, DateInput e retenção da navegação web.
A validação de release usa build:verified. O checkout de validação exigiu npm ci
para restaurar os patches já versionados do decoder e Expo Router. Não foi
necessária mudança na configuração Jest nem troca de dependências.
Nenhuma migration, Edge Function ou variável de ambiente integra esta alteração.
O push da main aciona Vercel e os workflows existentes, inclusive EAS após CI.
Artefatos de downloads e capturas ficam ignorados e fora do commit.
