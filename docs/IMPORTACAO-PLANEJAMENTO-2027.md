# Preparação e importação do planejamento anual

O [esquema estrutural JSON v1](planejamento-anual-v1.schema.json) serve para preparar o arquivo. A [validação do aplicativo](../src/planner/planning-import.js) é a referência para datas no ano, recorrências, vínculos, conflitos, duplicidades e permissões. Um arquivo incompatível é recusado antes da confirmação. O importador não faz aplicação parcial de itens inválidos. Movimentações financeiras efetivas e configurações que não pertencem ao formato devem ser tratadas pelos fluxos próprios do aplicativo.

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

## Contrato de conversão do planejamento aprovado

O pacote é identificado pela combinação de conta autenticada, `year` e `key`. Preserve as chaves ao corrigir o arquivo antes de importá-lo. O arquivo de teste é o [Planejamento 2027 fictício completo](../test/fixtures/planejamento-2027-ficticio.json).

| Dados do planejamento | Campo ou tipo operacional |
|---|---|
| Visão de vida e até cinco prioridades centrais | `vision` e `priorities`. Permanecem no Perfil e podem ser consultadas pela Aurora. |
| Treze áreas e plano de janeiro | `areas` com `key`, `name` e `summary`. `january` com as ações de início do ano. Itens operacionais de janeiro usam datas em `records`. |
| Sonhos e metas | Tipo `meta`, opção `dream`, `period`, `target` e `unit`. Para progresso por projeto, use `mode: "projetos"` e `project`. Para progresso por conclusão de hábitos, use `mode: "habitos"` e as chaves em `habits`. |
| Projetos e tarefas | Tipo `projeto`, com orçamento previsto opcional em `amount`. Tipo `tarefa`, com a chave `project` e as dependências em `dependencies`. |
| Calendário Mestre | Tipo `agenda`, com `date`, `time` e `minutes`. Uma ocorrência avulsa pode usar `task` para compartilhar o identificador com a tarefa. Séries usam as regras documentadas acima. |
| Finanças | Tipo `orçamento`, com categoria, valor e competência em `category`, `amount` e `month`. Valores previstos do projeto ficam no projeto. Extratos e movimentos efetivos usam a área Finanças. |
| Condições de início e prazo | Tipo `acontecimento`, com `condition`, previsão e alternativa. Um prazo relativo aponta para `event` e `offset`. |
| Atividades recorrentes e rotinas | Tipo `habito`, com frequência, data inicial e versões da rotina. Padrões e feriados ficam em `routineDefaults` e `holidays`. |
| Autoavaliações e evolução | Tipo `avaliacao`, com data inicial, cadência e indicador de referência. Pode apontar para uma meta ou projeto. O resultado real entra em Evolução. |
| Regras, cadências e evidências | `rules`, `review` e `metrics` descrevem o acompanhamento. Registre autoestima, autoconfiança, disciplina e constância por indicadores definidos pela proprietária. As conquistas entram no Pote a partir de realizações registradas. |

Para converter o arquivo definitivo, a proprietária deverá disponibilizar a visão aprovada, as prioridades, os títulos e resumos das 13 áreas, as datas, frequências e condições, o orçamento por competência, o roteiro de janeiro e os indicadores de avaliação. Também são necessárias as relações desejadas entre metas, projetos, tarefas e hábitos. Use o fuso definido na conta. Registros históricos, conquistas, reflexões e resultados pessoais precisam ser distinguidos de projeções antes da conversão. Este procedimento usa dados fictícios até que a importação real seja autorizada.

### Comandos locais da Aurora

- “Resuma meu planejamento de 2027”
- “Quais são minhas prioridades de hoje?”
- “Priorize Preparar o curso hoje”
- “Mova Preparar o curso de hoje para amanhã”
- “Retire Preparar o curso das prioridades de amanhã”
- “Consultar avaliações do planejamento: trimestre”

A Aurora usa o título exato para ligar uma prioridade a uma tarefa existente. Mover ou retirar uma prioridade exige confirmação. Isso altera a lista de prioridades do dia e preserva o prazo, o compromisso de Agenda e o histórico da tarefa.

### Campos obrigatórios e confirmação de resultados

O cabeçalho exige `format`, `version`, `year`, `key`, `vision`, `priorities` e `areas`. Cada área exige `key` e `name`. Cada item operacional exige `key`, `type` e `name`. As chaves usam letras minúsculas sem acento, números e hífens, com até 64 caracteres. Datas são ISO `AAAA-MM-DD` e pertencem ao ano do pacote. Horários usam `HH:MM` no fuso autenticado da conta. Valores são números JSON em reais.

| Tipo | Dados requeridos além dos campos comuns |
|---|---|
| `meta` | Um `project` no modo `projetos` ou `habits` no modo `habitos`. |
| `projeto` | Sem campos adicionais obrigatórios. `amount` representa orçamento previsto. |
| `tarefa` | `project`. Cada dependência precisa existir e o grafo não pode conter ciclos. |
| `agenda` | `date`, `time` e `minutes`. Uma série tem data final dentro do ano. |
| `habito` | Sem campos adicionais para hábito diário. Frequências condicionais exigem `event`. |
| `orçamento` | `category`, `month` no formato `AAAA-MM` e `amount` positivo. |
| `acontecimento` | `condition`. A confirmação da ocorrência é posterior e explícita. |
| `avaliacao` | `date`. A frequência é opcional e assume `unica` quando omitida. |
| `prioridade` | `date` e `task`. Limite de três tarefas por dia. |

A Aurora aceita “registrar resultado da avaliação: [nome exato] | hoje | [resultado]” e a mesma forma com “corrigir”. Também aceita a data ISO da ocorrência prevista. Ambas as operações exibem confirmação e admitem reversão pelo histórico. Corrigir conserva os demais campos da avaliação. Um texto de resultado informado não altera automaticamente o indicador numérico calculado.

## Campos e destinos da Fase 3

Acesse **Do meu jeito → Importar um planejamento anual → Conferir planejamento**. O mesmo importador também continua acessível pelo Perfil. Trocar o arquivo descarta a prévia. Um campo em um tipo de registro incompatível é informado com o identificador do registro e impede aplicar todo o lote. Corrija, gere outra prévia e só então confirme.

| Tipo ou seção | Obrigatório | Opcionais e comportamento |
| --- | --- | --- |
| `months` | Opcional no cabeçalho | Objeto com chaves `01` a `12` e listas de até 100 notas por mês. As notas ficam no histórico do plano. Datas, vínculos e ações operacionais continuam em `records`. |
| `checklist` | Campos comuns, nome até 100 caracteres | `area`. Cria lista no módulo Checklists, que deve estar ativo. |
| `itemChecklist` | Campos comuns e `list` apontando a um `checklist` no pacote | `habit` ou `agenda` para vínculo com um hábito ou compromisso avulso. `deadline` somente para item manual. `area` identifica o contexto. |
| `lembrete` | Campos comuns e `date` ou vínculo `agenda` no pacote | Independente pode ter `time`, `frequency` (`nenhuma`, `diaria`, `semanal`, `mensal`, `anual`) e `end` nas recorrências. Vinculado usa data, horário e regra do compromisso. Ative Lembretes. |
| `habito` | Campos comuns | `period` (`manha`, `tarde`, `noite`, `livre`) e `time` podem ser informados. Sem período, fica sem horário definido. |
| `meta` numérica | Campos comuns e `target` | `unit` explicita a medida. Progresso registrado pertence ao módulo Metas. |
| `projeto` | Campos comuns | `amount` somente quando houver orçamento previsto. A ausência fica sem valor. |

Use o [arquivo fictício completo da Fase 3](../test/fixtures/planejamento-2027-exemplo-completo.json) e o [esquema v1 atualizado](planejamento-anual-v1.schema.json) como contrato da conversão. Crie uma lista separada de lacunas no planejamento original. Não complete datas, horários, valores ou relações desconhecidos. Para campos obrigatórios sem informação, mantenha o item fora do arquivo até a decisão da proprietária. Notas livres em `months` não criam compromissos, transações ou tarefas inferidas. As áreas do cabeçalho organizam o contexto do plano e não substituem preferências de exibição nem criam áreas personalizadas. Movimentos realizados, fotos, anexos e vínculos com registros anteriores ao pacote são tratados pelos fluxos próprios.
