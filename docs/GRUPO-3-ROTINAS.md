# Grupo 3 · Matriz de continuidade

| Área | Cobertura em desenvolvimento | Próximo critério |
| --- | --- | --- |
| Família | Recorrências familiares e edição de ocorrência individual, com vínculos existentes mantidos | Cobrir pela interface móvel todas as modalidades familiares e sincronização de exceções |
| Saúde Intestinal | Estados acessíveis, visualização Bristol, registros independentes, fonte alimentar compartilhada e confirmações locais | Exercitar no iPhone o ditado e lembretes; verificar a apresentação e a restauração autenticada após alimentação |
| Saúde geral | Uso ou omissão informados sem alterar tratamentos, profissionais e vínculo financeiro de consultas | Completar correções de utilização, ginecologia e calendário de check-ups, preservando as instruções registradas |
| Atividade Física | Modalidades livres, semana de treino, hidratação e leitura da alimentação existente | Fechar metas, evolução por modalidades e comparação de períodos |
| Beleza | Etapas personalizáveis, intervalos em dias, leitura do dia e previsão de dias sem lavagem | Validar mudança de cronograma, históricos e reposição com múltiplos produtos |
| Casa | Ambientes e tipos de tarefa, previsão por frequência e última execução registrada | Testar vínculos com Hábitos e Compras e o efeito de correções na série |

Cenário mensal integrado, homologação persistente, ditado e avisos físicos permanecem separados da validação descartável.

Checkpoint de código `973785a` aprovado na [execução 49338228312](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49338228312). A suíte inclui edição familiar em tela estreita, atalho e lembrete intestinal, alimentação, utilização de tratamento registrado e comparações de treino. A aprovação é de desenvolvimento em pilha descartável. Os cenários existentes de semana e mês não substituem o mês integrado de aceitação do Grupo 3.

Casa ganhou conclusão pela interface e pelo comando `Concluir tarefa de casa: <título>`. Usa a ocorrência do dia e mantém a regra recorrente. A reposição vinculada aproveita um item ainda pendente e, se já comprado, abre uma nova pendência somente se nenhuma equivalente estiver aberta. Configurar esse vínculo autoriza a reposição junto à conclusão. Falta fechar correções e reagendamentos integrados de Casa no cenário mensal.

Beleza aceita consulta para hoje, ontem, amanhã ou data ISO. A troca de uma única etapa futura é proposta para aprovação e mantém as demais ocorrências. Correções de cronograma e de utilização ou omissão de medicamento/suplemento registram o estado anterior, visível na área correspondente. Alterações de utilização preservam a orientação do tratamento vinculado. Ainda faltam adiamento, replanejamento de série e a cobertura integrada dos demais fluxos de Saúde.

Atividade Física compara frequência, carga, séries, repetições, peso, medidas e bioimpedância com base nas datas efetivamente registradas. Faltam metas físicas vinculadas, cobertura integrada de fotografia privada e aceitação móvel de Família antes do cenário mensal.

O cenário descartável foi ampliado para a correção aprovada de utilização pela Aurora e para criação e conclusão de atividade extracurricular recorrente no formulário móvel, com conferência em outra sessão. As demais modalidades foram incluídas na verificação das opções do formulário e ainda precisam de exercícios completos por modalidade.

Adiamentos individuais aprovados registram uma exceção para a data anterior e impedem sobreposição com outra ocorrência da série. Replanejamento a partir de uma data de vigência e atualização de etapas vinculadas à Agenda continuam em aberto.

Check-ups e acompanhamentos ginecológicos são tipos de atendimento. Alterações autenticadas de atendimentos já vinculados são transacionais com a Agenda, preservam o identificador e a duração informada quando houver horário. A fila ignora lembretes de atendimentos cancelados ou realizados. A rotina de medicamentos continua baseada nas orientações registradas.
