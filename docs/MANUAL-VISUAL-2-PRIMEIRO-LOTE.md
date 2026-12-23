# Manual Visual 2.0 — primeiro lote

Base de comparação: `e75efe2`, na branch `desenvolvimento-2027`. Os quatro arquivos oficiais foram usados para mapear a estrutura, o sistema visual e as restrições de implementação. O Manual descreve 23 conceitos e preserva dois fluxos de acesso. O HTML e o CSS ilustram as composições.

## Implementação

- Sistema visual. Playfair Display e Plus Jakarta Sans locais, tokens Rosé & Amora, divisórias, superfícies e escala compacta. As alterações são aplicadas nas telas deste lote e no Menu.
- Início. Intenção, Aurora, Meu dia e indicadores na ordem aprovada. A faixa de cada compromisso usa a mesma cor real da Agenda. O avatar usa iniciais e a fotografia continua no Perfil privado.
- Aurora. Ajustes de tipografia, espaçamento, balões e confirmações sobre o fluxo funcional existente. Nome, ditado local quando disponível, revisão e reversão foram preservados.
- Agenda. Data selecionada visível sobre a lista, faixas por categoria e controles de período preservados.
- Menu. Quatro colunas por grupo, favoritos, busca, ordem configurada e acesso separado à personalização. A Agenda permanece na navegação inferior.
- Rituais. Progresso, períodos expansíveis em linhas compactas e copo SVG calculado a partir do consumo e da meta existentes. Os estados e o histórico continuam acessíveis pelos controles originais.

## Validação

`test/manual-v2-captures.mjs` carrega o aplicativo real com a mesma conta fictícia nas duas revisões. Exercita as cinco telas em 390 × 844 e 320 × 640, verifica ausência de overflow horizontal, contraste dos pares de texto principais, alvos da navegação, fechamento do Menu por Escape e posição do compositor. Comandos e indicadores da prévia usam a implementação do aplicativo com a persistência fictícia de teste.

Não houve alteração de esquema, infraestrutura ou ambientes hospedados. A validação física de Safari, VoiceOver, teclado, zoom, áreas seguras e instalação continua pendente. As demais composições aguardam a avaliação deste lote. Vision board, capas, potes e personagens existentes foram preservados para as próximas etapas. Custo adicional R$ 0,00.
