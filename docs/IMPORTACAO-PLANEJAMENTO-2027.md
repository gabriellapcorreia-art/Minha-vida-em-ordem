# Preparação e importação do planejamento anual

1. Faça uma cópia de segurança cifrada da conta fictícia de homologação.
2. Prepare um JSON UTF-8 do formato `mvo-planejamento`, versão 1, com até 256 KB. Use uma chave permanente para cada área e registro. O exemplo adiante usa somente dados fictícios.
3. Entre na conta de destino. Em **Perfil → Importar um planejamento anual**, selecione o arquivo e toque em **Validar e visualizar**. Confira ano, visão, número de áreas, nomes e prazos.
4. Confirme a prévia apenas se ela corresponder à conta e ao plano pretendidos. O lote cria registros em suas áreas, associa tarefas a projetos e mantém o resumo em Perfil. Não sobrescreve registros existentes.
5. Confira Metas, Projetos, Hábitos, Agenda e Finanças em outra sessão da mesma conta. Um acontecimento esperado ainda não libera o prazo. Confirme-o em Evolução depois da ocorrência.
6. Se houver erro, abra o planejamento em Perfil e use **Reverter este lote**. O aplicativo bloqueia reversões quando detecta alterações ou novos vínculos com os registros importados. Agenda é arquivada e hábitos são desativados, com seus registros históricos preservados.

```json
{
  "format": "mvo-planejamento",
  "version": 1,
  "year": 2027,
  "key": "exemplo-ficticio",
  "vision": "Reservar tempo para aprender e descansar.",
  "priorities": ["Estudo", "Descanso", "Saúde", "Casa", "Organização"],
  "areas": [{"key": "aprendizado", "name": "Aprendizado", "summary": "Preparar o curso."}],
  "january": ["Organizar as primeiras leituras."],
  "rules": ["Rever a agenda antes de assumir novos prazos."],
  "review": ["semanal", "mensal", "trimestral", "anual"],
  "metrics": ["Sessões registradas e observações da revisão."],
  "routines": {"minima": "Ler", "habitual": "Ler e revisar", "completa": "Ler, revisar e planejar"},
  "records": [
    {"key": "prova", "type": "acontecimento", "name": "Prova fictícia", "condition": "Comparecer à prova", "date": "2027-01-18", "alternative": "2027-01-25"},
    {"key": "curso", "type": "projeto", "name": "Curso fictício", "event": "prova", "offset": 1},
    {"key": "etapa-1", "type": "tarefa", "name": "Reunir materiais", "project": "curso"},
    {"key": "etapa-2", "type": "tarefa", "name": "Escolher aulas", "project": "curso", "dependencies": ["etapa-1"]},
    {"key": "meta", "type": "meta", "name": "Concluir formação", "mode": "projetos", "project": "curso", "period": "anual", "dream": true, "area": "aprendizado"},
    {"key": "leitura", "type": "habito", "name": "Leitura fictícia", "versions": ["minima", "habitual", "completa"]},
    {"key": "revisao", "type": "agenda", "name": "Revisão fictícia", "date": "2027-01-23", "time": "09:00", "minutes": 30},
    {"key": "cursos", "type": "orçamento", "name": "Orçamento de cursos", "category": "Cursos", "month": "2027-01", "amount": 200}
  ]
}
```

O formato aceita até cinco prioridades centrais, até 60 áreas e até 600 itens declarados. O limite se aplica aos itens declarados. As recorrências da Agenda e dos Hábitos são guardadas como regras. As ocorrências da Agenda são projetadas para a prévia e materializadas nas janelas de uso. Um pacote pode prever milhares de ocorrências sem esgotar o lote de gravações. O arquivo continua limitado a 256 KB e o espaço da conta à cota do banco. Agenda e Hábitos exigem sessão autenticada e módulos ativos. A gravação e a reversão passam pelo servidor em segmentos de até 16 ações, dentro de uma única transação. Se um segmento falhar, o pacote não fica aplicado pela metade.

Se a conexão cair, reabra o mesmo arquivo depois de reconectar. Se o servidor chegou a gravá-lo, a prévia informa que ele já foi aplicado. Se não gravou, é possível confirmar novamente. Preserve o arquivo original para que a verificação de identidade use o mesmo conteúdo. A mesma chave com conteúdo diferente exige uma nova revisão. Os vínculos por chave têm escopo dentro do pacote.

A Agenda aceita `frequency` diária, semanal, quinzenal, mensal, trimestral, anual ou personalizada, com `interval`, `end`, `count` e, em séries semanais, `weekdays`. O [arquivo fictício completo](../test/fixtures/planejamento-2027-ficticio.json) contém 13 áreas, cinco prioridades, 15 hábitos, mais de mil horários projetados, orçamento, janeiro e avaliações. O formato usa os valores de código sem acentos (`diaria`, `semanal`, `quinzenal`, `mensal`, `trimestral`, `anual`, `personalizada`). Sem data final, as ocorrências do planejamento terminam em 31 de dezembro. Datas mensais inexistentes são puladas na Agenda. Em Hábitos, o último dia disponível do mês substitui a data inexistente. Para um hábito com `frequency: "condicional"`, informe `event` e, se necessário, `habitFrequency`. O hábito só é ativado depois que a ocorrência for confirmada e nunca começa antes da data mínima planejada.

Use `routineDefaults` para definir a versão de dias úteis (`util`), fins de semana (`fim`) e feriados (`feriado`). Cadastre as datas em `holidays` e associe cada hábito às suas `versions`. Um pacote não substitui uma rotina já configurada. Para uma prioridade do dia, use um item do tipo `prioridade` com `date` e chave `task`, respeitando o limite de três e preservando prioridades existentes. Para uma avaliação planejada, use `avaliacao` com `date`, `frequency`, `indicator` e, se pertinente, `goal`. A Evolução exibe datas previstas e registra resultados informados pela cliente, associados à meta ou ao projeto pelas chaves opcionais `goal` e `project`. Nenhuma nota nem progresso é criada automaticamente. A Aurora consulta com “minhas avaliações” ou “consultar avaliações do planejamento: trimestre”.

Visão, prioridades centrais, janeiro e regras permanecem consultáveis no Perfil. Metas, tarefas, orçamentos e avaliações vinculadas aparecem nas áreas correspondentes. Acontecimentos condicionam metas, projetos e hábitos. Acionar automaticamente um convite ou compromisso a partir de uma condição e importar a movimentação financeira detalhada permanecem fora deste formato.
