# Validação visual do Manual 1.0

A revisão de código `58dec99` aplica as páginas 4, 5, 6 e 9. A área útil vetorial de 232 × 476 pontos (x 53–285, y 70–546) foi normalizada para 390 × 844 CSS px. A moldura e o recorte ilustrativo foram retirados. Cada folha PNG contém referência, captura funcional e sobreposição com 55% da captura. Duas passagens ajustaram a composição e uma terceira conferiu essas correções. As capturas foram feitas com Chromium e dados fictícios, com verificações adicionais em 320 × 640 e 430 × 932.

| Medida | Referência aproximada após normalização |
| --- | --- |
| Margens horizontais dos quatro quadros | 20 px |
| Início: intenção, entrada da Aurora e cartões de agenda | 135 px, 96 px, 83 px |
| Aurora: abertura, balão da usuária e confirmação | 98 px, 128 px, 115 px |
| Onboarding: grade 2 × 4, intervalo vertical e CTA | 90 px por cartão, 11 px e 71 px |
| Rituais: progresso, resumo do período e hidratação | 115 px, 83 px e 160 px |

O cenário comparável usa Gabi, 1º de janeiro, compromissos às 14h e às 20h30, oito hábitos, 750 de 2.000 ml em Rituais e 1.000 de 2.000 ml no Início. A Aurora grava 500 ml de água e 10 páginas em um lote real de teste. O manifesto das capturas registra o SHA e as somas de cada PNG.

Diferenças que permanecem visíveis: o PDF usa fontes substitutas, enquanto a aplicação usa as fontes de produção; barra inferior e compositor incluem alvos de toque e controles reais; os blocos se expandem para conteúdo longo; o progresso de hábitos mantém o indicador circular. Os oito cartões de onboarding mapeiam áreas disponíveis. A seleção granular continua nas configurações. A meta de água é opcional e gravada na preferência individual.

Próximo ponto: registrar a decisão visual da fundadora para cada uma das quatro telas. Manter os outros módulos fora do escopo até aprovação. Safari e VoiceOver em iPhone físico seguem pendentes.

[GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49914820168)
