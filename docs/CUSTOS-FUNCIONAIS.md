# Custos e viabilidade

Câmbio de referência para as estimativas: PTAX de venda de 11/12/2026, US$ 1 = R$ 5,7407. Preços de API consultados em 12/12/2026. Não incluem spread, IOF, impostos, transcrição, tokens extras de raciocínio, armazenamento de backups externos, ferramentas, cache ou retentativas. O consumo real deve ser medido por operação concluída.

## IA mensal

Uma chamada de planejamento por solicitação com 1.000 tokens de entrada e 240 de saída. Leve = 60 chamadas por mês, moderado = 250 e intensivo = 1.000. Plano complexo pode consumir duas ou mais chamadas. Nenhum modelo foi ativado. Capacidade de interpretar texto e emitir ferramentas tipadas é capacidade oferecida pelo fornecedor, e a qualidade esperada em português brasileiro e a latência precisam ser validadas em um corpus fictício.

| Fornecedor e modelo | Entrada / saída por milhão | Uso esperado |
| --- | ---: | --- |
| OpenAI GPT-6 Luna | US$ 0,10 / 0,50 | Interpretação curta e extração de argumentos. Bom candidato para comandos cotidianos em pt-BR, sem benchmark executado. |
| Anthropic Claude Haiku 5.5 | US$ 0,10 / 0,50 | Classificação e ferramentas para texto breve, preço de entrada até 100 mil tokens. Candidato equivalente para comparar completude e ambiguidades em pt-BR. |
| Google Gemini 3.1 Flash-Lite | US$ 0,25 / 1,50 | Modelo de baixa latência anunciada para alto volume, com chamadas de função. Avaliar formulações coloquiais e campos de data em pt-BR. |
| OpenAI GPT-6.2 Sol | US$ 2,00 / 10,00 | Candidato para planos longos, dependências e ambiguidade que não passam na validação econômica. A vantagem em pt-BR precisa ser medida. |

Valores mensais na forma US$ / R$.

| Modelo | Uso | 1 usuário | 10 | 100 | 500 | 1.000 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Luna ou Haiku | Leve | 0,0132 / 0,08 | 0,132 / 0,76 | 1,32 / 7,58 | 6,60 / 37,89 | 13,20 / 75,78 |
| Luna ou Haiku | Moderado | 0,055 / 0,32 | 0,55 / 3,16 | 5,50 / 31,57 | 27,50 / 157,87 | 55 / 315,74 |
| Luna ou Haiku | Intensivo | 0,22 / 1,26 | 2,20 / 12,63 | 22 / 126,30 | 110 / 631,48 | 220 / 1.262,95 |
| Gemini | Leve | 0,0366 / 0,21 | 0,366 / 2,10 | 3,66 / 21,01 | 18,30 / 105,05 | 36,60 / 210,11 |
| Gemini | Moderado | 0,1525 / 0,88 | 1,525 / 8,75 | 15,25 / 87,55 | 76,25 / 437,73 | 152,50 / 875,46 |
| Gemini | Intensivo | 0,61 / 3,50 | 6,10 / 35,02 | 61 / 350,18 | 305 / 1.750,91 | 610 / 3.501,83 |
| Sol | Leve | 0,264 / 1,52 | 2,64 / 15,16 | 26,40 / 151,55 | 132 / 757,77 | 264 / 1.515,54 |
| Sol | Moderado | 1,10 / 6,31 | 11 / 63,15 | 110 / 631,48 | 550 / 3.157,38 | 1.100 / 6.314,77 |
| Sol | Intensivo | 4,40 / 25,26 | 44 / 252,59 | 440 / 2.525,91 | 2.200 / 12.629,54 | 4.400 / 25.259,08 |

Usar regras locais sempre que suficiente. Comparar Luna e Haiku primeiro, com Gemini como controle. Encaminhar ao Sol apenas planos complexos cuja taxa de revisão no modelo econômico justifique o custo. Medir acerto de intenção, campos de data, escopo de ferramentas e p95 da latência. O modelo não recebe credenciais, não define a conta e não confirma suas próprias operações. Antes de transmitir dados, aprovar retenção, residência e política do fornecedor.

## Infraestrutura e manutenção

| Item | Piloto pessoal | Planejamento comercial |
| --- | --- | --- |
| App, Auth, banco e funções | Servidor local e Supabase descartável sem mensalidade. Um futuro plano Free oferece 500 MB de banco, 1 GB de arquivos e 5 GB de saída. O provedor pode pausar após uma semana inativa. | Supabase Pro a partir de US$ 25/mês, cerca de R$ 143,52, primeiro projeto incluído. Homologação separada pode acrescentar US$ 10/mês conforme configuração. Medir disco, concorrência, tempo de retenção e custo real antes de assumir escala. |
| Arquivos | 20 MB por pessoa como hipótese. A cota Free de 1 GB equivaleria a cerca de 50 pessoas antes de considerar versões e cópias. | 1.000 pessoas × 20 MB = cerca de 20 GB. O Pro indica 100 GB incluídos, com excedente de US$ 0,0213/GB-mês de arquivos. Banco e transferência têm cotas próprias. |
| Monitor e notificações | Processo local enquanto o computador permanece ligado. Web Push com VAPID pode usar protocolos sem tarifa por mensagem. A entrega depende de servidor ativo. | Reservar US$ 5–15/mês para um worker leve à parte se funções já incluídas não comportarem a carga. Valor de planejamento, sem proposta contratada. Tráfego, retries e outros canais podem acrescentar custo. |
| Backup | Arquivo cifrado local, com guarda e teste manual. | Incluir cópia separada, exercício de restauração, retenção e gestão de chaves. Limites e região afetam custo. |
| Manutenção | Faixa ilustrativa de 2–4 h/mês a R$ 100/h = R$ 200–400, se remunerada. | Para 100–1.000 usuários, reservar inicialmente 6–20 h/mês = R$ 600–2.000 sob a mesma premissa, sem SLA ou suporte 24h. Ajustar por incidentes e chamados. |

Nenhum serviço pago ativado. Fontes: [PTAX do Banco Central](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/aplicacao#!/recursos), [OpenAI](https://developers.openai.com/api/docs/pricing), [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [Google](https://ai.google.dev/gemini-api/docs/pricing), [Supabase](https://supabase.com/pricing).
