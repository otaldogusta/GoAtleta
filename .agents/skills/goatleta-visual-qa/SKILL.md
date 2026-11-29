---
name: goatleta-visual-qa
description: Verificar mudanças visuais renderizadas no Go Atleta com capturas equivalentes, matriz responsiva proporcional e testes de navegação, layout e estados.
---

# QA visual do Go Atleta

1. Classifique a alteração pela [escada de validação](../../../docs/operations/validation-ladder.md). Comece em `http://localhost:8081`. Prepare conta e registros sintéticos e preserve a mesma fixture nos dois estados. Valide o isolamento do destino antes de usar qualquer helper que escreva dados.
2. Capture o antes, a mudança e estados afetados com viewport, tema, papel, dados e versão. Para mudanças estruturais, cubra a dimensão reportada, fronteiras da composição e os recortes relevantes da [matriz](../../../docs/ui/DESIGN_ENGINEERING_FLUXO.md#matriz-de-qa-visual). Para testes web repetíveis, prefira Playwright com asserts de papéis, foco e geometria.
3. Confira as imagens pessoalmente e compare a composição com [DESIGN.md](../../../DESIGN.md). Percorra ação, feedback e saída. Verifique rolagem, elementos cortados, ausência de overflow, targets, foco, menus e teclado. Examine carregamento, vazio e erro quando a mudança os alcançar.
4. Exercite interações nativas em dispositivo ou emulador com ferramenta disponível quando fizer parte do recorte. Separe esse resultado de Expo Web. Para desempenho, use condições equivalentes antes e depois e registre a unidade medida.
5. Atualize o mesmo [Inventário Visual](../../../docs/ui/README.md) com capturas comparáveis e estado real da validação. Registre fixtures, comandos, resultados e lacunas. Use a skill [Testes do Go Atleta](../goatleta-testing/SKILL.md) para as regressões funcionais pertinentes.
