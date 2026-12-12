# Primeira versão pessoal

## Alterações desta etapa

- A assistente local aceita consulta, cadastro, alteração e transições compatíveis com as coleções catalogadas. Usa títulos exatos para editar e identifica o espaço de filhos antes de executar. Áreas próprias aceitam consulta, cadastro, correção, reagendamento e conclusão. A Agenda aceita reagendamento, conclusão, cancelamento e renomeação em fluxo separado. Registros vinculados, tratamentos e anexos usam seus fluxos originais. Ainda faltam cobertura de ciclo completo dos módulos legados, operações do planejador com regras próprias, auditoria unificada de mudanças da Agenda e execução transacional de lotes que misturam Supabase legado e planejador.
- O monitor acrescenta projeção percentual de orçamento, contagem de tarefas atrasadas e sugestões sobre dependências, prazos e hábitos. Sugestões são determinísticas e aguardam revisão humana.
- A entrega Web Push usa VAPID e AES128GCM. A integração HTTPS no loopback verifica assinatura, abre o pacote com chaves fictícias do dispositivo e classifica aceite, revogação e retentativa. O navegador mantém o service worker original. A inscrição, a fila durável do emissor e a entrega de ponta a ponta para APNs ainda precisam ser conectadas ao ciclo do monitor.
- O backup limita bytes durante a leitura, verifica a assinatura do arquivo antes de iniciar a restauração e conserva o limite total de 18 MB para anexos externos. O teste usa arquivo de 5 MB e simula falha após preparação e conflito de anexo. A restauração real de nota e foto pequena foi validada no ciclo anterior. O formato cobre fotos vinculadas e anexos embutidos. Objetos órfãos, credenciais, segredos de infraestrutura e diários temporários internos de desfazer ficam fora do exportador.
- No modo autenticado, Atualizar dados relê o servidor. Ao recuperar conexão, é possível sincronizar sem recarregar a página toda. Edição offline exige protótipo separado com fila cifrada vinculada à conta, expiração e descarte no logout, versão da entidade, reautenticação e resolução explícita de conflito. Não há cache de registros privados no service worker.
- Provedores têm adaptadores de contrato para OpenAI, Anthropic e Google, com transporte injetável. O medidor usa orçamento em milionésimos de dólar e limite diário por conta. O livro-razão SQLite reserva o pior custo de forma atômica e sobrevive a reinício local. Falhas com consumo desconhecido mantêm a reserva. Antes de ativar, definir transporte, normalização, custos máximos por modelo, tela de configuração e estratégia de implantação com múltiplas instâncias.
- O contrato de acesso comercial combina permissões básicas, permanentes e temporárias ligadas ao titular. Está separado do cadastro de contas e pode sustentar pagamento único e assinatura futuros. As cobranças e o catálogo comercial dependem de uma etapa própria.

## Modelos verificados

Consulta documental em 12/12/2026, sem chamadas de inferência. Valores em US$ por milhão de tokens, entrada e saída padrão.

| Identificador oficial | Entrada / saída | Tratamento e retenção informados |
| --- | ---: | --- |
| `gpt-6-luna` | 0,10 / 0,50 | A API OpenAI não usa dados para treinamento por padrão. Logs de abuso podem ficar até 30 dias, com exceções e controles sujeitos a elegibilidade. |
| `gpt-6.2-sol` | 2,00 / 10,00 | A política OpenAI também se aplica. A retenção do estado da aplicação depende da API e da configuração escolhidas. |
| `claude-haiku-5-5` | 0,10 / 0,50 até 100 mil tokens de entrada, 0,50 / 2,50 acima | A Anthropic informa exclusão de entradas e saídas em até 30 dias por padrão, com exceções para contratos, serviços e segurança. |
| `gemini-3.1-flash-lite` | 0,25 / 1,50 para texto | A modalidade gratuita pode usar conteúdo para melhoria e revisão humana. Na modalidade paga, a documentação descreve registro limitado para segurança e cumprimento legal. Validar modalidade, região e termos contratuais antes de enviar dados. |

[OpenAI preços](https://developers.openai.com/api/docs/pricing) · [OpenAI dados](https://developers.openai.com/api/docs/guides/your-data) · [Anthropic modelos](https://docs.anthropic.com/en/docs/about-claude/models/overview) · [Anthropic preços](https://docs.anthropic.com/en/docs/about-claude/pricing) · [Anthropic retenção](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) · [Google preços](https://ai.google.dev/gemini-api/docs/pricing) · [Google termos](https://ai.google.dev/gemini-api/terms)

## Corpus e critérios para comparação futura

`test/assistant-regression.test.mjs` executa um conjunto de 120 variações fictícias da regra local. Inclui valores monetários, lote, data relativa, correções, consultas, conflitos, deduplicação, comandos ambíguos e exigência de confirmação. Há casos complementares de espaços individuais dos filhos e Agenda. O p95 local mede interpretação, preparação e execução no fixture. Para comparar provedores, usar as mesmas entradas e estado, medir acerto de intenção, campos, efeito executado, bloqueio seguro, correções, tokens e latências p50/p95. Calcular custo por operação correta com a tarifa do modelo. Uma simulação de transporte verifica o envelope, mas não mede a qualidade dos modelos externos.

### Resultado local

A suíte local passou 180 testes. O corpus completou 120 casos com p95 de 0,84 ms na sessão de referência. O piloto Chromium em 390 px mediu 2,5 s para registrar uma despesa por texto e 4,3 s para o lote com dois módulos, incluindo digitação simulada. A revisão em um iPhone físico continua a cargo do piloto manual.

O custo de inferência da execução local foi zero. Para um comando de 1.000 tokens de entrada e 240 de saída a tarifa estimada de uma única chamada é US$ 0,00022 em Luna ou Haiku, US$ 0,00061 em Gemini e US$ 0,0044 em Sol. Se todos os 120 casos fossem enviados uma vez, a estimativa seria US$ 0,0264, US$ 0,0732 e US$ 0,528, respectivamente. Retentativas, áudio e testes repetidos alteram a conta.

### Aprovações de produto

Definir provedor e política de dados, inclusive campos que podem ser enviados, região, retenção e orçamento. Autorizar a validação externa do Web Push e selecionar dispositivos, janela e informações visíveis nas notificações. Antes de edição offline com dados pessoais, definir retenção e política para aparelhos compartilhados. O formato comercial, os direitos incluídos e a migração de usuários entre planos ficam para uma etapa posterior.
