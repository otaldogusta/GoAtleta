# Financeiro e provedores

Referência inspecionada: `d5120cff`, 05/10/2026. [Índice e regra de leitura](../README.md).

## Responsabilidade e implementação atual

Mensalidades, contratos, cobranças internas, baixa manual e consulta de recebíveis
externos. Existe conector Asaas com sincronização/webhook e credencial protegida no
backend. A fundação de pagamentos possui providers mock e
`REAL_MONEY_PAYMENTS_ENABLED = false`; isso não elimina o conector de leitura nem
autoriza emissão/captura real. Ativação/configuração remota não foi consultada.

| Entrada | Responsabilidade |
| --- | --- |
| [CoordinationFinanceDashboard.tsx](../../../src/screens/finance/CoordinationFinanceDashboard.tsx) | Resumo financeiro da coordenação |
| [CoordinationReceivables.tsx](../../../src/screens/finance/CoordinationReceivables.tsx), [CoordinationTuitionSetup.tsx](../../../src/screens/finance/CoordinationTuitionSetup.tsx) | Cobranças e configuração de mensalidades |
| [finance.ts](../../../src/api/finance.ts) | DTOs e RPCs de planos, acordos, faturas e pagamentos manuais |
| [family-plans.ts](../../../src/api/family-plans.ts), [FamilyPlansPanel.tsx](../../../src/screens/family/FamilyPlansPanel.tsx) | Ofertas institucionais e solicitações do vínculo familiar. |
| [finance-provider.ts](../../../src/api/finance-provider.ts) | Conexão, verificação, sincronização, webhook e desconexão |
| [application](../../../src/finance/application/), [provider-receivables.ts](../../../src/finance/domain/provider-receivables.ts) | Permissões de UI, datas, estados e projeções |
| [payments/types.ts](../../../src/core/payments/types.ts), [providers.ts](../../../src/core/payments/providers.ts) | Dinheiro, escopos e interfaces dos providers |
| [finance-provider-connection](../../../supabase/functions/finance-provider-connection/index.ts), [asaas-webhook](../../../supabase/functions/asaas-webhook/index.ts) | Autorização e fronteira com Asaas |
| [asaas-sync.ts](../../../supabase/functions/_shared/asaas-sync.ts), [provider-secret.ts](../../../supabase/functions/_shared/provider-secret.ts) | Importação e proteção da credencial |

## Contratos a preservar

- **Planos para famílias → Mostrar na inscrição** publica a oferta também na
  busca autenticada de instituições. O financeiro consulta o plano escolhido e
  o estado do vínculo em **Inscrições pela busca de instituições**. A decisão
  de acesso, a matrícula em turma e as cobranças seguem fluxos próprios.

- Falha ao consultar o Asaas deve ter nova tentativa antes de exibir a ação de
  conectar conta. [Revisão por abas](../../ui/REVISAO_POR_ABAS_LOTE_2_2026-11-13.md).

- Valores monetários em centavos/inteiros; não misturar reais exibidos com payload.
- `platform_saas` e `institution_tuition` são escopos distintos. Provider mock não
  comprova pagamento real; baixa manual registra recebimento, não processa cartão/PIX.
- `organizationId` explícito nas RPCs; permissão `financial` e vínculo verificados
  no servidor. Permissão financeira e gestão de alunos/família são capacidades distintas.
- Namespace externo inclui conexão, conta e ambiente: identificador do pagamento
  isolado não basta. Replay deve manter idempotência e histórico ambíguo em quarentena.
- Perfil do atleta consulta resumo/histórico sem virar gestão financeira paralela.
  Consulte [atletas e famílias](atletas-familias.md) ao mudar esse acesso.
- A família solicita ofertas publicadas pela instituição em **Pagamentos → Adicionar plano**.
  O financeiro analisa a solicitação. A aprovação de mensalidade usa o contrato
  de acordos existente. O fluxo registra a decisão de matrícula e preserva a
  gestão de turmas no cadastro institucional. [Contrato](../../operations/family-access-package.md#cadastro-do-atleta-e-planos-familiares).
- Não expor chave do provedor no DTO, log, Git ou documentação; UI recebe estado
  e indicação mascarada. Conectar, rotacionar ou emitir não faz parte de ler contexto.

## Decisões e fontes

- [Rollout do namespace](../../architecture/finance-provider-rollout.md): explica
  compatibilidade de schema/Edge e rollback. Aplicação em setembro é registro
  histórico; confirmar o destino antes de qualquer operação remota futura.
- [Pacote familiar](../../operations/family-access-package.md): fundamenta acesso
  e finanças, mas seus resultados e pendências são datados.
- O código atual conserva fundação mock e importação do provedor. Propostas de
  checkout, assinaturas e novos providers não equivalem a integração ativada.

## Validação relevante

Localizados, não reexecutados nesta rodada:
[finance.test.ts](../../../src/api/__tests__/finance.test.ts),
[finance-provider.test.ts](../../../src/api/__tests__/finance-provider.test.ts),
[pagamento manual](../../../src/finance/application/__tests__/coordination-manual-payment-contract.test.ts),
[conector seguro](../../../supabase/functions/_shared/__tests__/asaas-connector-security-contract.test.ts),
[SQL financeiro](../../../scripts/validation/finance-audit-sql.mjs).
Mudanças funcionais exigem casos de outra organização, repetição do webhook,
troca sandbox/production, paginação e totalização; `typecheck:app` e
`check:org-scope` conforme a escada. Smoke local usa fixtures, sem cobrar pessoas.

## Continuidade local do inventário · 13/11/2026

Financeiro reutiliza abas sublinhadas e seletor compacto; Planos embutido tem altura pelo conteúdo. Assistente no cabeçalho abaixo de 1100 px libera ações. Valores, filtros, RPCs e condições de baixa permanecem.
[Escopo, evidências e limites](../../ui/REVISAO_INVENTARIO_RESTANTE_2026-11-13.md).

Em 14/11/2026, Configurações embutidas também usam altura pelo conteúdo no
celular, limitada a 94% do espaço do modal, com cabeçalho fixo e rolagem interna.
Modo standalone e lógica do provedor permanecem. Abertura e falha do status não
certificam conexão Asaas. [Validação local](../../ui/REVISAO_TELAS_ATUAIS_2026-11-14.md).
