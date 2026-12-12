# Aurora 2027 — especificação vigente

Esta especificação substitui as descrições anteriores do papel, escopo e autonomia da Aurora. Mantém todas as regras técnicas, funcionais e de segurança do projeto. A Aurora é uma assistente especializada em organizar e gerir a vida da usuária. Deve reduzir o trabalho manual com execução, acompanhamento, personalização e proatividade. O ChatGPT continua separado para estudos, pesquisa, conversas, aconselhamento e ideias.

## Requisitos consolidados

| Área | Requisito de produto | Critério de aceite |
| --- | --- | --- |
| Execução | Interpretar texto e voz. Consultar, criar, editar e concluir nos módulos. Aceitar vários atos na mesma mensagem e implementar planos aprovados, incluindo horários, recorrências e lembretes. Preservar as telas manuais. | A pessoa dita ou escreve um pedido, aprova o que exige confirmação e encontra o resultado no módulo sem preencher formulários depois. A resposta enumera apenas operações persistidas e explica falhas. |
| Proatividade | Executar verificações programadas mesmo sem conversa ou app aberto. Comparar resultados com o planejamento e antecipar riscos e prazos. Propor e aplicar ajustes aprovados. | Um cenário com prazo, orçamento ou meta em risco gera um alerta único, oportuno e acionável. A mudança aprovada reaproveita o registro existente. |
| Alertas | Finanças, leitura, estudos, hábitos, saúde, autocuidado, projetos, metas e agenda. Preferências de limiar, horário, frequência, prioridade e canal. | O alerta mostra a informação suficiente para agir. A entrega respeita opt-in, horário e limiar, deduplica e separa ausência de dados de atividade não realizada. |
| Memória | Preferências, rotinas, objetivos, prioridades e decisões, com estilo configurável. Importação inicial só mediante autorização. Consulta, correção e exclusão pela pessoa. | A conta começa vazia. Outro usuário não consegue consultar a memória. Uma exclusão confirmada remove seu conteúdo do uso corrente da Aurora. |
| Autonomia | Executar pedidos explícitos, inequívocos, rotineiros e reversíveis. Pedir somente informações indispensáveis. Exigir confirmação para escrita sensível, exclusão importante e ação irreversível. | Uma proposta não executa antes do consentimento. Repetir a mesma operação não duplica. O desfazer preserva edições posteriores. |
| Segurança | Ferramentas autenticadas, escopos por módulo e isolamento. Proibir pagamentos, transferências externas e alterações de tratamentos. Proteger saúde, diário, finanças e menores. | Nenhum comando, modelo ou serviço consegue elevar seus escopos, atribuir titularidade a outro usuário, realizar uma ação proibida ou acessar registros de outra conta. |
| Relatórios | Balanços diários, semanais, mensais e anuais com dados correlacionados, conquistas, progressos, dificuldades e ajustes aplicáveis. | O balanço indica o período e as fontes. Ausência de registro fica explícita. O ajuste precisa de aprovação e altera o módulo canônico. |

## O que existe na prévia isolada

- Comandos de texto e ditado do teclado do dispositivo. A prévia trabalha com frases reconhecidas por regras locais. A interpretação por modelo real e a transcrição pelo app seguem pendentes.
- Lotes de até oito comandos separados por ponto e vírgula nas operações incorporadas ao executor local. Hidratação, atualização de leitura e conclusão de autocuidado sem vínculo de agenda são exemplos de operações reversíveis. Despesas com valor e descrição explícitos são gravadas sem confirmação adicional. Reflexões privadas e planejamento de autocuidado pedem confirmação. O plano de autocuidado cria a rotina e o lembrete com data, hora e recorrência juntos.
- Validação antes da gravação, transação sobre uma única cópia do planejador, identificador de operação, histórico de lotes e desfazer condicionado ao estado anterior. Repetir o identificador devolve a informação de que o lote já foi executado. Uma despesa idêntica no mesmo dia é sinalizada para revisão manual. As ferramentas manuais permanecem disponíveis.
- Atalhos anteriores para compras, hábitos e agenda continuam disponíveis individualmente. A transação entre as tabelas legadas e o planejador, o suporte por linguagem natural nos demais módulos e o replanejamento amplo ainda precisam ser implementados.
- Memória por categoria, com criação explícita, correção e exclusão confirmada. O estilo é aplicado aos balanços. Entradas autorizadas de horário e prioridade orientam propostas e ordenação de alertas. Nenhuma memória inicial é inferida ou importada.
- Verificações determinísticas opt-in a cada cinco minutos durante uma sessão da prévia, sem depender de conversa. Horário local, frequência diária ou semanal, áreas, prioridade geral, orçamento, saldo inicial, limiar, antecedência e metas simples de estudos e hábitos podem ser configurados. Exibe alertas internos, deduplicados por condição e janela. A fila privada de verificações está preparada no SQL. O processador sem interface reivindica janelas com lease e retenta até três vezes. A ativação contínua com o app fechado, a prioridade por regra e push ainda precisam de homologação.
- Balanços diários, semanais, mensais e anuais agregam hábitos, estudos, hidratação e conquistas. O monitor usa ritmo financeiro, vencimentos, metas mensais e anuais de leitura, carga de estudos, tarefas e prazos, registros de saúde e autocuidado. Revisões de estudo e avaliações dependem dos prazos lançados. A previsão financeira depende dos dados registrados e do saldo inicial informado.
- O executor privado de SQL foi testado para hidratação e despesa na mesma transação, incluindo reversão quando falta confirmação, duplicidade e tentativa de invocação pelo cliente. O gateway de autenticação e aprovação ainda não está conectado à prévia.
- Dados fictícios separados por conta. As novas tabelas isolam memória, configurações, auditoria e fila. Na prévia, os snapshots privados necessários para desfazer ficam separados do histórico visível e fora do backup exportável.

## Contrato para integração futura

1. Texto ou voz revisada produz intenções tipadas. O modelo recebe um catálogo de ações e somente o contexto necessário para a função. Saídas do modelo são tratadas como dados e passam por validação de esquema, limites e escopos.
2. A conta autenticada pelo servidor determina o proprietário. Nenhuma ferramenta aceita titularidade fornecida pelo modelo. Cada módulo valida relações, concorrência, regras de negócio e permissões em seu adaptador. Consultas agregadas podem evitar transferir conteúdo bruto.
3. O serviço monta um plano versionado com IDs idempotentes e precondições dos registros. A classificação de risco é determinística. A autorização para um plano sensível vincula o plano, a conta, o prazo de validade e uma confirmação de uso único. A proibição de pagamentos, transferências e mudanças de tratamento é aplicada no servidor.
4. A execução grava resultados e auditoria sem copiar texto privado ao histórico. Compensações ou desfazer verificam se os registros ainda estão na versão produzida pelo lote. Transações entre módulos do mesmo banco devem ser atômicas. Uma operação externa exige um contrato próprio e tratamento de retomada.
5. Um agendador independente da conversa enfileira cada janela uma vez. Um worker autenticado reivindica a janela, usa o motor determinístico, grava alertas deduplicados e registra o estado. Retentativas são limitadas e o envio usa conteúdo genérico. Verificações simples e cálculos ficam fora do modelo. Prioridade, silêncio, canais, limites e revogação são configurações.
6. Uma futura integração com ChatGPT deve ter OAuth, scopes de leitura por coleção, seleção de registros e revogação. A memória do ChatGPT e conversas pessoais não são importadas automaticamente. Conferir os caminhos oficiais em [Rotinas 2027](ROTINAS-2027.md).

## Decisões pendentes

- Provedor, modelo, orçamento, residência, retenção e tratamento de dados antes de transmitir conteúdo ao modelo ou ao serviço de voz.
- Quais dados entram na memória inicial, com consentimento explícito e possibilidade de revisão.
- Operações sensíveis adicionais, autorização por compartilhamento, janela de desfazer e retenção dos snapshots.
- Hospedagem do worker, horários silenciosos, canais, permissões e testes no iPhone, com aprovação anterior a custos.
- Escopos de integração revogável com ChatGPT e homologação da execução persistente de todos os módulos.

A configuração individual, a captura imediata e a exceção de confirmação para despesas inequívocas são complementadas por [Personalização individual](PERSONALIZACAO-INDIVIDUAL.md).
