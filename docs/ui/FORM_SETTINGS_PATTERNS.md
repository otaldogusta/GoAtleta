# Formulários e configurações

## Convites indisponíveis

Usar bloco central de até 440 px, seta circular para o início, título e uma
orientação curta. Não acumular aviso vermelho, identificação da conta e botões
de aceite quando o link já foi recusado definitivamente. Voltar preserva a sessão;
falha de conexão não deve ser confundida com convite expirado.

## Referência e limites

O perfil do atleta (`app/profile.tsx`, rota `/student/profile`) reúne os
padrões aprovados para formulários e configurações. A Home do professor continua
como referência de densidade e hierarquia; não substituir dashboards e listas
operacionais por sanfonas de perfil.

Este documento define comportamento esperado, não certifica que toda a tela ou
todo o app já o cumpre. Reutilizar componentes após verificar suas limitações.
Não copiar o arquivo inteiro, estilos locais ou regras específicas do atleta.

## Edição do aluno pelo elenco

Na aba **Matrícula**, unidade e turma usam seletores compactos e **Frequência**
fica na mesma superfície da seção. Se o perfil tiver autorização financeira,
**Financeiro** aparece ao lado em telas largas e abaixo em telas compactas.
O resumo mostra a cobrança e os planos contratados do atleta em edição.

Na lista de alunos da turma, tocar no nome abre diretamente o mesmo perfil em leitura usado no diretório de Atletas. **Editar perfil** abre os campos para alteração. No perfil, cada aba apresenta os campos de um assunto. Trocar de aba preserva o rascunho. Os controles de salvar e sair da edição continuam acessíveis em todas as abas.

## Editor de Meu perfil

Use o editor dedicado para dados pessoais, endereço e segurança da conta.
A aba **Configurações** concentra aparência, notificações, integrações e
ações de conta. A troca de aba preserva as alterações no editor até salvar
ou confirmar o descarte.

## Paridade visual entre campos

Em formulários Android, use `TextInput` e `ScrollView` de
`KeyboardAwareFields`. O contêiner vertical revela o campo em foco ao
abrir o teclado ou ao trocar de campo. Use `KeyboardFieldBox` ao redor
de caixas com borda ou acessórios fora do campo nativo. Em modais, limite
a área rolável antes do rodapé de ações. Campos fixos precisam caber na
área reduzida pelo teclado.

Antes de implementar feedback, localizar o equivalente aprovado na própria tela,
ler o JSX/estilo e reutilizar a primitive disponível. Não inventar outra aparência
para o mesmo estado. Se ainda for inline, manter o contrato abaixo; uma extração
compartilhada deve preservar a aparência e ficar restrita ao escopo da tarefa.

Para autenticação, a referência concreta é o erro de confirmação de senha em
`src/screens/auth/SignupScreen.tsx` (`confirmError`). O convite em
`src/screens/auth/SignupInviteCode.tsx` deve seguir esse mesmo padrão:

`src/ui/AuthFieldError.tsx` compartilha esse balão entre convite no cadastro e
código de confirmação de e-mail. O wrapper do campo mantém zIndex e overflow;
a primitive não reserva altura nem contém mensagem de sucesso.

- Balão compacto, largura pelo conteúdo, alinhado à esquerda; sem esticar com
  `right: 0` ou `flex: 1`. Limitar largura e permitir quebra em telas estreitas.
- Fundo `colors.dangerSolidBg`; texto e ícone `colors.dangerSolidText`, nunca uma
  cor literal diferente. Texto de 12 px, peso 600, `warningCircle` de 14 px,
  gap 6, raio 8, padding horizontal 10 e vertical 6.
- Sombra web `0px 4px 12px rgba(0, 0, 0, 0.24)` e equivalente nativo da referência.
  Ponta de 6 px com margem esquerda 14 e cor igual ao fundo.
- Overlay absoluto, `top: -38`, sem deslocar o formulário; borda do campo em
  `colors.dangerSolidBg`. Limpar o erro imediatamente ao digitar.
- No cadastro, manter a ordem de empilhamento dos campos quando o erro aparece
  ou some. O balão deixa o toque passar e Avançar leva à senha só com e-mail válido.
- Na confirmação de cadastro, clicar no endereço ou no lápis transforma a linha
  em campo editável. O × limpa o texto e mantém o foco. A seta com o rótulo
  Cancelar edição descarta o rascunho. Manter a instrução e as
  caixas de código na mesma posição e pausar a entrada do código durante a edição.
  Validar com a regra do cadastro e reservar espaço para o balão abaixo da
  instrução. Enviar código usa o endereço corrigido, inclusive ao reabrir com
  uma sessão de cadastro pendente.
- Elevar o contêiner externo do campo com erro acima dos irmãos (na autenticação,
  zIndex 50 e balão 60), além de preservar overflow visível. Aumentar só o zIndex
  do balão não supera o contexto de empilhamento do pai.
- Links secundários iluminam texto e ícone, com sublinhado e
  `suppressWebHoverFeedback`, sem caixa de fundo.
- Loading e sucesso preservam espaço e layout; movimento curto, interrompível e
  compatível com movimento reduzido. Não adicionar botões ou textos redundantes.

Conferir referência e alteração juntas quando possível, com o erro realmente
ativo. Inspecionar a captura: texto legível por inteiro, ponta visível, largura
compacta, borda correta e ausência de corte ou sobreposição indevida. Exercitar
limpeza ao digitar. Não declarar equivalência com base apenas em DOM, screenshot
salvo, HTTP 200 ou testes unitários. Divergências intencionais exigem motivo no
escopo solicitado, não uma preferência visual do agente.

## Organização e conteúdo

- No cadastro, a barra animada de senha é orientação, não validação de composição.
  Todos os trechos preenchidos usam a cor sólida do nível atual (danger, warning,
  success). Não misturar vermelho sólido com fundos amarelo/verde translúcidos.
  Não exibir rótulos Fraca/Média/Forte; usar ajuda clicável (?) com balão neutro,
  explicando comprimento e símbolos opcionais. Repetir o clique fecha a ajuda.
  Não mostrar ausência de maiúscula, número ou símbolo como erro. A estimativa local
  considera comprimento e alguns padrões previsíveis; não detecta todo dicionário,
  dado pessoal ou senha vazada. Não modificar requisitos do Auth por causa da barra.

- Nos perfis próprios de aluno, professor e coordenação, Configurações troca somente o conteúdo abaixo da capa e
  das abas, sem outra navegação ou repetição da identidade. Editar perfil ativa
  Configurações e abre Dados pessoais. Alternar abas preserva o rascunho sem
  confirmação; sair do perfil mantém a proteção contra descarte.
  `/student/profile/settings`, `/prof/profile/settings` e `/coord/profile/settings`
  continuam aceitos como entradas diretas da mesma composição, com Configurações
  selecionada. A aba e Editar perfil não navegam para essas rotas.
  Verificação de contato e senha mantêm ações independentes.
  O código do celular usa um campo que cobre as seis casas e aceita toque,
  digitação e colagem. Após confirmar o número, CPF, gênero e os demais dados
  continuam no rascunho. No perfil do atleta, **Salvar** grava CPF e gênero na
  ficha vinculada à conta. O editor exibe o CPF mascarado após a confirmação
  do servidor e mantém em edição os demais campos recusados.
- O cabeçalho dos perfis próprios oferece troca de workspace quando a conta possui
  mais de uma organização autorizada. Reutiliza o handler existente e protege
  rascunhos; a instituição do atleta continua determinada pelo vínculo dele.
  Campos obrigatórios são indicados pelos rótulos, sem parágrafo repetido.
  A troca de papel permanece disponível conforme os perfis autorizados da conta.
  `browser-pending-edits.ts` é inicializado no layout raiz antes do listener do
  Expo e ativado somente pela página focada com edição ou salvamento em curso.
  “Completar perfil” entra diretamente nas configurações, inclusive para o
  acesso pendente já autorizado.
- Agrupar campos por assunto, com título direto e descrição curta quando útil.
  Dados pessoais, responsável, instituição, modalidades, saúde e segurança são
  assuntos distintos; preferências relacionadas podem usar separadores.
- Preferir hierarquia textual a cards dentro de cards: instituição > unidade >
  turmas vinculadas. Não listar dados de outras instituições nem todas as turmas.
- Estado vazio apresenta situação e próxima ação, sem blocos vazios redundantes.
- Perguntas de sim/não devem fazer sentido como perguntas. Revelar apenas os
  campos dependentes necessários, preservando os rascunhos ao recolher.
- Não expor termos de infraestrutura, nomes internos de provedores ou instruções
  administrativas em mensagens destinadas ao atleta.
- Usar tokens de tema e layout; o limite de 440 px de autenticação não é limite
  universal para a página de configurações.

## Rascunhos, salvar e navegação

- Comparar valores normalizados com o último estado confirmado pelo servidor.
  Alterar um campo deve atualizar imediatamente o estado de salvar; clicar em
  outro card não pode ser necessário para detectar mudanças.
- Um formulário com vários cards tem uma ação flutuante de salvar, não uma por
  card. Exibir somente o botão com sombra leve, sem caixa, borda ou fundo externo.
  Ocultar quando limpo; enquanto salva, mostrar progresso e bloquear
  repetição. Reservar espaço para não cobrir conteúdo, teclado ou navegação.
- Recolher/abrir cards não equivale a sair da tela: não confirmar, descartar,
  gravar automaticamente nem reinicializar campos nessa interação.
- Ao sair de verdade, oferecer continuar editando ou descartar. Aplicar a mesma
  proteção a voltar, sidebar e abas de rotas; proteger fechamento web também.
- Continuar editando sinaliza cada card com mudanças, inclusive recolhidos,
  com balão próximo ao card correto e resumo dos campos pendentes. Não avisar
  em cards sem mudanças. Evitar balões sobrepostos; limpar feedback ao editar.
- Descartar restaura os valores persistidos. Salvar limpa somente o que foi
  confirmado: falha parcial não pode apagar rascunhos ainda pendentes.
- Verificação de contato, vínculo OAuth, senha e exclusão são transações
  independentes. Não submetê-las silenciosamente pelo salvar geral.

## Campos e seleção

- Reusar os padrões de input: container com minHeight 50, radius 12 e padding
  horizontal 14; TextInput interno sem arredondamento para não cortar autofill.
- No desktop web, os campos das Configurações dos perfis de atleta, professor
  e coordenação usam altura mínima de 40 px.
- Usar 14 px no texto digitado e no placeholder dos campos de Dados pessoais,
  seguindo Nome completo. Aplicar a cor `colors.muted` ao placeholder.
- Evitar contorno nativo duplicado dentro do campo; preservar foco perceptível
  por teclado no container e contraste em ambos os temas.
- No login web, o contêiner de E-mail ou Senha indica foco durante a navegação
  por teclado. Clicar ou tocar no campo mantém a borda padrão de digitação.
  Com e-mail e senha preenchidos, Enter no e-mail aciona Entrar. Com a senha
  vazia, Enter no e-mail move o foco para Senha. Tab percorre os controles.
  Após a autenticação, a tela mantém o estado de carregamento até sair de
  `/login`.
  O controle de visibilidade só existe enquanto houver texto na senha e seu
  espaço é reservado para manter a largura de digitação.
- Máscara não é validação nem prova de identidade. Aplicar limites coerentes
  com o dado; não inventar uma máscara nacional única para documentos variáveis.
- Seleção pesquisável usa ícone de busca, lista ancorada e badges para valores
  selecionados. Remoção tem alvo acessível e nome específico.
- Valores derivados de planos/vínculos ficam identificados e protegidos contra
  remoção manual quando a regra do domínio exigir. Não tornar todos os badges
  bloqueados só porque o perfil tem essa possibilidade.
- Setas mudam a opção ativa e a rolagem acompanha; Enter confirma; Escape fecha.
  Tab avança sem prender o foco; autocomplete por Tab só com candidato claro e
  comportamento consistente. Shift+Tab mantém navegação reversa.
- Tratar vazio, busca sem resultado, limite de seleção e rótulos longos.

## Feedback e operações sensíveis

- Progresso imediato com spinner e verbo contextual: Salvando, Removendo,
  Desvinculando ou Conectando. Bloquear cliques duplicados até concluir.
- Confirmação aguarda o resultado. Erro permanece na ação e permite nova
  tentativa; sucesso usa feedback global discreto, sem mensagens duplicadas.
- Balões de preenchimento pertencem ao campo/card, não deslocam o layout,
  não são cortados pelo overflow e desaparecem ao corrigir o dado.
- Código de confirmação: células visuais com entrada acessível, colagem e
  autofill. Ao completar, permitir envio único automático, sem loops de
  tentativas; manter recuperação em caso de erro e reenvio com contador.
- Contato confirmado pode ter apresentação discreta, ícone com significado
  acessível e ação de remover. Nunca marcar confirmado apenas no cliente.
- Conectar provedor no perfil significa vincular à sessão atual, não iniciar
  login de outra conta. Desvincular exige preservar outro acesso utilizável.
- Disponibilidade depende do servidor: não habilitar provedores ou alterar
  configurações de produção apenas para adequar a aparência.

## Movimento e acessibilidade

- Transições curtas (140–200 ms), com opacidade/deslocamento discreto, sem
  bibliotecas adicionais ou medições contínuas só para revelar campos.
- A saída deve terminar antes de desmontar; alternância rápida não pode deixar
  conteúdo preso. Respeitar movimento reduzido e bloquear interação com
  conteúdo fechado, inclusive foco e leitores de tela.
- Cards informam expandido/recolhido; toggles informam seu estado. Ícones não
  substituem rótulos acessíveis e cor não é a única indicação de estado.

## Mapa de reutilização

| Necessidade | Fonte existente |
| --- | --- |
| Salvar flutuante | `src/ui/FloatingSaveBar.tsx` |
| Confirmação com progresso e erro | `src/ui/confirm-dialog.tsx`, `Button.tsx` |
| Listas ancoradas | `src/ui/AnchoredDropdown.tsx` |
| Busca, badges e teclado | `src/ui/PositionPicker.tsx` |
| Feedback de campos | `src/ui/form-validation-feedback.tsx` |
| Revelação de detalhes | `src/ui/AnimatedFieldDetails.tsx` |
| Proteção de saída | `src/navigation/pending-edits-navigation.ts` |
| Contato verificado e OTP | `src/screens/student/SecurityContactFields.tsx` |
| Agrupamento por unidade | `src/screens/student/useInstitutionClasses.ts` |

Os componentes do módulo student são exemplos de domínio, não imports
obrigatórios para telas não relacionadas. Extrair primitives somente quando
houver necessidade real; manter consultas fora dos componentes visuais.

## Checklist para aplicar em outra tela

1. Identificar quais padrões são pertinentes e preservar permissões e domínio.
2. Testar alteração/reversão de campo, troca de cards, salvar, erro, descarte e
   navegação por todas as entradas disponíveis.
3. Testar busca, remoção de badge, setas com scroll, Tab/Shift+Tab, Escape e
   colagem de código quando existirem.
4. Testar rede lenta, rejeição do servidor e cliques repetidos sem mutações reais
   de conta durante o smoke.
5. Conferir localhost em 390×844, 834×1194 e 1440×1024, claro/escuro, texto longo,
   teclado e movimento reduzido. Verificar barra flutuante e overlays.
6. Rodar testes pertinentes, typecheck, perf-hygiene e diff check; org-scope
   quando houver dados ou navegação. Informar o que não foi validado.

A adoção no restante do app deve ocorrer por fluxo, com verificação. Atualizar
esta documentação não significa que todas as telas já foram corrigidas.

### Conferência local de configurações — 08/10/2026

A página própria de professor/coordenação passou por 33 testes focados, typecheck,
build web, org-scope, perf-hygiene e arquitetura. Smoke autenticado conferiu as
seções, rascunho ao alternar cards, saída pelas abas e Voltar do navegador com
cancelamento/descarte; layout escuro em 390×844, 834×1194 e 1440×1024. Não houve
envio de dados pessoais ou credenciais. Tema claro, submissão real e dispositivo
nativo não foram certificados nesta rodada; publicação permanece pendente.

### Unificação dos perfis próprios — 08/10/2026

Aluno, professor e coordenação agora compartilham a composição com edição abaixo
das abas. Validado com 27 testes focados, typecheck, lint e org-scope; smoke local
de professor e coordenação, rascunho entre abas, menu de workspace e link antigo
de configurações. Professor também conferido em 390 px sem overflow horizontal.
Sem gravação de dados pessoais, troca real de workspace ou publicação.

### Entrega integrada — 08/10/2026

O pacote de perfil acompanha o scouting no [PR #98](https://github.com/otaldogusta/GoAtleta/pull/98),
com destino à `main` autorizado pelo usuário. Os checks e a revisão do PR registram
o resultado de release para o commit correspondente; os relatos locais acima
continuam como evidência de cada etapa, não como certificação de produção.

A revisão final também protege a troca de papel antes de alterar seu contexto e
reinicia a guarda ao voltar a focar o perfil. Smoke autenticado: editar nome,
solicitar troca de Coordenação para Professor e cancelar manteve papel, URL e
rascunho. A edição temporária foi revertida sem salvar.

A distribuição usa os fluxos existentes de Vercel e EAS Update. Merge ou aceite
da fila não confirma versão pronta na web nem atualização aplicada no dispositivo.

`PERF_BASE_REF=origin/main npm run build:verified` aprovou o código final em 186s,
sem reaproveitar recibos: 566 suítes / 3.173 testes, 9 suítes PostgreSQL isoladas,
lint sem erros/avisos, tipos, encoding, marca, JWT, escopo, assets, arquitetura,
performance e export web. Depois disso, somente este registro documental e o
checklist receberam o resultado; geração e diff foram conferidos novamente.
O CI valida o commit publicado de forma independente.


## Edição de datas

`src/ui/DateInput.tsx` mantém o rascunho durante a digitação, sem reaplicar
máscara ou selecionar todo o texto a cada edição. Ao sair ou pressionar Enter,
normaliza para DD/MM/AAAA e só confirma uma data válida; uma data impossível
restaura o valor anterior. Na web, o ícone abre o calendário nativo do navegador
por padrão, seguindo o tema. Um `onOpenCalendar` explícito conserva o calendário
do fluxo; o controle HTML não é renderizado no nativo.

Em 26/10/2026, conferência no localhost autenticado do checkout em execução:
os ícones De/Até abriram o calendário nativo; seleção alterou 01/10 para 02/10.
Edição apenas do mês produziu 02/09/2026, com cursor ainda no mês (posição 5),
e o blur confirmou 2026-09-02 sem alterar Até. Nove testes focados e lint
aprovados. Nenhuma chamada gravada ou exportação enviada durante a conferência.

## Estado das preferências e confirmação de saída · 14/11/2026

`SettingsRow` aceita `checked` apenas para preferências que alternam um estado.
No nativo, anuncia switch/checked; na web, button/aria-pressed conserva Enter e
Espaço no renderer instalado. O valor vem da mesma fonte do indicador visual.
Linhas de navegação continuam botões e linhas informativas continuam sem ação.
Não modificar dimensões, cores ou composição para acrescentar essa semântica.

`ConfirmCloseOverlay` expõe Continuar, Descartar e a confirmação opcional com
papel de botão e o respectivo rótulo. Os callbacks e a proteção do rascunho
continuam no consumidor; fechar o diálogo não implica salvar.
[Registro de validação local](REVISAO_TELAS_ATUAIS_2026-11-14.md).

No Perfil, não tratar consulta de status como salvamento: `busy` mantém os
controles protegidos; `mutating` da conta atual protege a navegação durante
request/verify/remove. Uma consulta pendente permite sair sem alterações e
continua exigindo confirmação quando há rascunho. Senha em gravação também
permanece protegida. Nenhuma dessas distinções dispensa confirmação do servidor.
