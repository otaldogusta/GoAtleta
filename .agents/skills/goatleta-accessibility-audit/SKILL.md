---
name: goatleta-accessibility-audit
description: Auditar acessibilidade de um fluxo do Go Atleta por teclado, semântica, contraste, reflow, leitura de estados e interação nativa quando houver dispositivo.
---

# Auditoria de acessibilidade do Go Atleta

1. Delimite rota, perfil, estados e plataformas. Use [DESIGN.md](../../../DESIGN.md) para os padrões do produto e consulte o critério aplicável da [WCAG 2.2](https://www.w3.org/TR/WCAG22/) quando for classificar um achado normativo.
2. Inspecione nomes, papéis, ordem, estados, ícones isolados e anúncios. Percorra por teclado, com Tab e Shift+Tab, ativação e Esc quando aplicável. Confira foco visível e retorno de foco na navegação, no mapa e nos modais.
3. Exercite contraste dos valores renderizados nos temas atingidos, texto ampliado e viewport estreita. Para o critério AA, compare o texto normal com `4,5:1`, texto grande com `3:1` e elementos não textuais relevantes com `3:1`, observadas as [condições e exceções](https://www.w3.org/TR/WCAG22/#distinguishable). Confira seleção, erro, foco e sucesso com sinais além da cor. Inspecione o alvo de ação e o movimento reduzido quando houver transição.
4. Com Axe disponível, rode somente no ambiente autorizado e complemente com verificação manual. Em dispositivo nativo, valide semântica, gestos e leitor de tela disponível. Registre o que foi executado em cada plataforma.
5. Para cada achado, registre impacto, passos, expectativa, resultado e critério aplicável. Use apontamentos automatizados como evidência parcial e situe o alcance da avaliação.
