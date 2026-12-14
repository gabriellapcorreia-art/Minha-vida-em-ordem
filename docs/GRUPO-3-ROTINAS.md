# Grupo 3 · Matriz de continuidade

| Área | Cobertura em desenvolvimento | Próximo critério |
| --- | --- | --- |
| Família | Recorrências, edição de ocorrência individual e validação móvel em ampliação | Exercitar cada modalidade com seus vínculos, incluindo documentos, despesas, previdência e exceções sincronizadas |
| Saúde Intestinal | Estados acessíveis, visualização Bristol, registros independentes, fonte alimentar compartilhada e confirmações locais | Exercitar no iPhone o ditado e lembretes; verificar a apresentação e a restauração autenticada após alimentação |
| Saúde geral | Uso ou omissão com histórico de correções, check-ups e ginecologia vinculáveis à Agenda | Exercitar os ciclos completos com documentos, despesas e lembretes, incluindo tratamentos e ciclo menstrual |
| Atividade Física | Modalidades livres, semana de treino, hidratação, alimentação e comparação de exercícios realizados e medidas | Vincular metas existentes a indicadores físicos e validar fotografias privadas no fluxo integrado |
| Beleza | Etapas personalizáveis, intervalos, consulta por data, histórico de mudanças, troca e adiamento aprovados | Replanejar série com data de vigência, preservar Agenda e validar periodicidades e reposições |
| Casa | Ambientes, previsão por frequência, última execução e conclusão conjunta com Agenda, Hábitos e Compras | Exercitar correções, reagendamentos e reversão com reposição no mês integrado |

Cenário mensal integrado, homologação persistente, ditado e avisos físicos permanecem separados da validação descartável.

Checkpoint de código `973785a` aprovado na [execução 49338228312](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49338228312). A suíte inclui edição familiar em tela estreita, atalho e lembrete intestinal, alimentação, utilização de tratamento registrado e comparações de treino. A aprovação é de desenvolvimento em pilha descartável. Os cenários existentes de semana e mês não substituem o mês integrado de aceitação do Grupo 3.

Casa ganhou conclusão pela interface e pelo comando `Concluir tarefa de casa: <título>`. Usa a ocorrência do dia e mantém a regra recorrente. A reposição vinculada aproveita um item ainda pendente e, se já comprado, abre uma nova pendência somente se nenhuma equivalente estiver aberta. Configurar esse vínculo autoriza a reposição junto à conclusão. Falta fechar correções e reagendamentos integrados de Casa no cenário mensal.

Beleza aceita consulta para hoje, ontem, amanhã ou data ISO. A troca de uma única etapa futura é proposta para aprovação e mantém as demais ocorrências. Correções de cronograma e de utilização ou omissão de medicamento/suplemento registram o estado anterior, visível na área correspondente. Alterações de utilização preservam a orientação do tratamento vinculado. Ainda faltam adiamento, replanejamento de série e a cobertura integrada dos demais fluxos de Saúde.

Atividade Física compara frequência, carga, séries, repetições, peso, medidas e bioimpedância com base nas datas efetivamente registradas. Faltam metas físicas vinculadas, cobertura integrada de fotografia privada e aceitação móvel de Família antes do cenário mensal.

O cenário descartável foi ampliado para a correção aprovada de utilização pela Aurora e para criação e conclusão de atividade extracurricular recorrente no formulário móvel, com conferência em outra sessão. As demais modalidades foram incluídas na verificação das opções do formulário e ainda precisam de exercícios completos por modalidade.

Adiamentos individuais aprovados registram uma exceção para a data anterior e impedem sobreposição com outra ocorrência da série. Replanejamento a partir de uma data de vigência e atualização de etapas vinculadas à Agenda continuam em aberto.

Check-ups e acompanhamentos ginecológicos são tipos de atendimento. Alterações autenticadas de atendimentos já vinculados são transacionais com a Agenda, preservam o identificador e a duração informada quando houver horário. A fila ignora lembretes de atendimentos cancelados ou realizados. A rotina de medicamentos continua baseada nas orientações registradas.

O replanejamento com vigência mantém o segmento anterior da série e preserva as exceções históricas. A interface e a Aurora apresentam a proposta antes da gravação. Séries vinculadas à Agenda ainda exigem tratamento específico.

A meta por dias com treino realizado é calculada nos registros existentes e pode ser configurada em Metas ou pela Aurora. Evolução compara janelas equivalentes. Validação de fotografia privada e outros indicadores como metas automáticas permanece aberta.

Casa preserva o identificador do compromisso ao reagendar um registro vinculado pela interface ou pela Aurora. A conclusão de tarefas vinculadas usa o lote dedicado. A reversão integral com reposição e a validação de todos os tipos de tarefa continuam abertas.

Procedimentos e etapas individuais vinculados à Agenda mantêm o compromisso existente ao corrigir horário, data ou produto. O histórico inclui produto e horário anteriores. O compromisso vinculado continua disponível para o checklist de Agenda. Falta executar vínculos diretos com Hábitos e a edição de séries de Beleza que já possuem compromissos vinculados.

Checkpoint `2ec337f` aprovado na [execução 49404469000](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49404469000), com 260 testes e integração descartável. Julho fictício exercitou os sete módulos, vínculo, alteração de data, cancelamento, correção retroativa, comparação, isolamento e restauração idempotente. Uma prova Chromium separada cobriu oito modalidades familiares e confirmou as referências em outra sessão. Permanecem pendentes a reversão doméstica com reposição, os vínculos de autocuidado com Hábitos e séries na Agenda e o fluxo integrado de fotografia física. Ditado e entrega real de notificações no iPhone seguem para homologação.
