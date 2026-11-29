---
name: goatleta-ux-architecture
description: Mapear e melhorar jornadas do Go Atleta por papel, tarefa, número de interações, estados, recuperação e contexto de uso, antes de decidir composição visual.
---

# Arquitetura da jornada do Go Atleta

1. Trace gatilho, entrada, tarefa principal, confirmação e saída no fluxo atual. Registre papel, rota, pré-condições, número de interações e o que mantém a pessoa orientada. Conte ações observadas por cenário em browser ou aparelho. Identifique estimativas por leitura como tal.
2. Exercite caminho habitual, estados vazio e erro, permissão, falha de conexão, recuperação, retorno e prevenção de gravação duplicada quando pertinentes. Confirme a persistência atual nos módulos de contexto e marque estados ainda sem comprovação.
3. Separe alterações de composição de alterações de comportamento. Compare o percurso atual e o proposto pelos mesmos objetivos, preservando rascunhos, permissões, contratos de rede e semântica das ações. Confirme que a ação principal é descobrível após voltar ou rotacionar.
4. Para chamada, scouting e Aula do Dia, abra a skill [Courtside UX](../goatleta-courtside-ux/SKILL.md). Para tornar gap de acesso reproduzível, use [Auditoria de acessibilidade](../goatleta-accessibility-audit/SKILL.md).
5. Entregue um percurso com critérios de aceite, impacto, evidência e situações ainda pendentes. Use a [escada de validação](../../../docs/operations/validation-ladder.md) para dimensionar a validação.
