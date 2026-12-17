# Comparação preliminar de modelos da assistente

Consulta às tabelas públicas em 12 de dezembro de 2026. Não foram executadas chamadas de inferência, contratados serviços ou liberadas credenciais. Preços em dólares por milhão de tokens, modalidade padrão, sem cache. Qualidade e latência ainda precisam de medição com dados fictícios.

| Modelo | Entrada / saída | Estimativa mensal por usuário | Papel candidato | Qualidade, segurança e latência a validar |
| --- | ---: | ---: | --- | --- |
| OpenAI GPT-6 Luna | US$ 0,10 / 0,50 | US$ 0,055 | Interpretação curta e escolha de ferramentas via contrato tipado | Testar português, parâmetros, ambiguidade e escolha de função. Medir tempo até plano válido e frequência de correção. |
| Anthropic Claude Haiku 5.5 | US$ 0,10 / 0,50 | US$ 0,055 | Comparador econômico para classificação e extração em mensagens curtas | Valores para entrada até 100 mil tokens. Testar esquemas de ferramentas, recusa correta de ação proibida e latência quando a mensagem exige confirmação. |
| Gemini 3.1 Flash-Lite | US$ 0,25 / 1,50 | US$ 0,153 | Alternativa de alto volume para entendimento de solicitações curtas | A proposta pública é baixa latência em tarefas simples. Verificar português, resultados de argumentos tipados e termos de tratamento antes de qualquer uso. |
| OpenAI GPT-6.2 Sol | US$ 2,00 / 10,00 | US$ 1,10 | Candidato para planejamento com restrições e dependências, em uma fração do tráfego | Testar qualidade incremental, custo de revisão e latência de cauda comparando com os modelos econômicos. |

Premissa de 250 solicitações por mês, com 1.000 tokens de entrada e 240 tokens de saída efetivos por chamada. A conta usa 0,25 milhão de entrada e 0,06 milhão de saída. Dois turnos de modelo por solicitação dobrariam a estimativa. Áudio remoto, uso de ferramentas cobradas, infraestrutura, impostos, residência, tokenização real, cache e retentativas não entram. O ditado do teclado e as regras determinísticas atuais não exigem chamadas de modelo.

Para selecionar, montar um conjunto fictício em português com compras, prazos, dados faltantes, comandos concatenados, saídas evasivas, instruções que tentam forjar propriedade e cenários sensíveis. Medir plano correto com esquema válido, destino correto, ausência de escrita não autorizada, taxa de perguntas desnecessárias, divergências por conta, custo por ação bem-sucedida e latências p50/p95. Usar mesmo contexto e ferramentas em todas as medições. A primeira combinação a avaliar é um modelo econômico para extração e encaminhamento e um candidato de planejamento para solicitações complexas.

A autorização reside no app ou no servidor. O modelo propõe ações tipadas e nunca recebe chave de banco ou controle sobre o proprietário. Reduzir dados enviados, excluir conteúdos médicos ou de menores quando a tarefa não depende deles e separar preferências autorizadas dos registros brutos. Avaliar termos, retenção, suboperadores, residência e custo antes de optar por provedor ou faixa gratuita. A documentação do Google indica que dados da modalidade gratuita podem ser usados para melhora do produto, conforme os termos. Nesta etapa, usar somente testes offline e fictícios.

Fontes consultadas: [OpenAI API Pricing](https://developers.openai.com/api/docs/pricing), [Anthropic Pricing](https://platform.claude.com/docs/en/about-claude/pricing), [Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing).

## Cenário de custo em reais e opções para o piloto

A interpretação local usa regras e ferramentas internas. Reconhece as construções cobertas, encadeia ações suportadas, pede esclarecimento em ambiguidades conhecidas e registra operações. Reformulação livre, compreensão de pedidos novos ou planejamento aberto ainda dependem de integração adicional.

Tomando somente a tabela de referência acima, com câmbio hipotético de R$ 5,50 por dólar e 250 solicitações mensais, a ordem de grandeza é de R$ 0,30 para um modelo a US$ 0,055, R$ 0,84 para o cenário de US$ 0,153 e R$ 6,05 para o cenário de US$ 1,10 por conta. Esses valores são cálculos de referência. Preço, disponibilidade, câmbio, impostos, tokens e termos precisam ser revistos antes de qualquer autorização.

Alternativas são manter o piloto pessoal local a custo incremental de inferência zero, comparar modelos de regras e modelos executados localmente com dados fictícios, ou testar um provedor por um intermediário autenticado e revogável. Nesse último caso, o servidor deve filtrar as informações por titular e finalidade, remover conteúdo sensível por padrão, validar argumentos, impedir escrita direta, exigir aprovação nas ações sensíveis, registrar auditoria e interromper uso ao atingir o limite configurado. Nenhuma alternativa externa foi ativada.
