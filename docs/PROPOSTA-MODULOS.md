# Proposta para metas, projetos, estudos e biblioteca

Status em 11 de dezembro de 2026 — proposta para decisão. Os campos, estados e relações abaixo ainda precisam de aprovação. Os nomes são conceituais e não correspondem a tabelas do Supabase atual.

## Metas

Uma meta descreve um resultado pessoal. O fluxo inicial é criar, acompanhar, concluir e consultar o histórico.

| Campo | Tipo e regra proposta |
| --- | --- |
| Título, descrição, categoria | Título obrigatório. Descrição e categoria opcionais. |
| Data-alvo | Data local opcional. Vencimento aparece como aviso calculado. |
| Tipo de progresso | Manual em porcentagem ou numérico. |
| Alvo, unidade | Obrigatórios no tipo numérico. O alvo deve ser maior que zero. |
| Estado e data de conclusão | Data de conclusão preenchida ao concluir e removida ao reabrir. |
| Histórico de progresso | Data e hora, valor absoluto e nota opcional. O progresso atual vem do último lançamento. |

Estados propostos: **ativa**, **pausada**, **concluída** e **arquivada**. Permitir pausar ou retomar, concluir ou reabrir e arquivar com opção de restaurar. Chegar ao alvo sugere conclusão; a pessoa confirma. Para porcentagem, aceitar de 0 a 100. Para valor numérico, aceitar zero e valores acima do alvo, mantendo o valor original. Lista com filtro por estado e ordem por prazo, seguida de uma página com histórico. Começar com vínculo opcional de uma meta a vários projetos, mantendo o progresso manual. Vínculo a hábitos ou cálculo automático fica para decisão posterior.

**Critérios para aceite** — Uma pessoa cria uma meta sem prazo, registra progresso, reabre uma meta concluída e encontra o histórico intacto depois de arquivar. Alterações na data-alvo não duplicam compromissos.

## Projetos

Um projeto reúne tarefas que compartilham um objetivo. O primeiro fluxo acompanha a execução individual.

| Campo | Tipo e regra proposta |
| --- | --- |
| Título e descrição | Título obrigatório e descrição opcional. |
| Meta vinculada | Uma meta opcional da mesma conta. |
| Prazo e estado | Prazo local opcional. Estado explícito. |
| Tarefa | Título obrigatório, detalhe e prazo opcionais, posição, estado e data de conclusão. |
| Resumo | Tarefas concluídas sobre o total de tarefas ativas, calculado na leitura. |

Estados do projeto: **planejado**, **em andamento**, **pausado**, **concluído** e **arquivado**. Estados da tarefa: **a fazer**, **em andamento**, **concluída** e **arquivada**. A conclusão do projeto é explícita, mesmo com tarefas pendentes. Arquivar o projeto preserva tarefas e vínculos. Fluxo inicial de lista, detalhe, criação e edição de tarefas, marcação de conclusão e ordenação por controles que funcionem com teclado. A tarefa pertence a um só projeto. Em uma etapa posterior, uma ação pode criar um compromisso de agenda com vínculo próprio; mudar prazo por si só não agenda nada.

**Critérios para aceite** — Uma pessoa cria um projeto sem meta, adiciona tarefas, conclui uma, altera a ordem pelo teclado e arquiva o projeto preservando a lista.

## Estudos

O primeiro fluxo organiza matérias e registra sessões realizadas, com duração visível por período.

| Campo | Tipo e regra proposta |
| --- | --- |
| Matéria | Nome obrigatório, descrição e categoria opcionais. |
| Sessão | Matéria da mesma conta, data local obrigatória, minutos maiores que zero e nota opcional. |
| Referência de estudo | Vínculo opcional a item da biblioteca da mesma conta, sujeito à aprovação da relação. |
| Resumo | Soma dos minutos de sessões do período e contagem por matéria. |

Estados da matéria: **ativa** e **arquivada**. A sessão representa um registro realizado e pode ser corrigida. Planejamento de sessões futuras fica na agenda; cronômetro, lembretes e metas de horas são opções de outra etapa. Tela com matérias ativas, formulário de sessão e histórico filtrável por matéria e data. Arquivar a matéria preserva as sessões históricas.

**Critérios para aceite** — Registrar duas sessões no mesmo dia, editar a duração de uma e ver a soma atualizada. Arquivar a matéria mantém o histórico acessível pelo filtro.

## Biblioteca

O primeiro fluxo é um acervo pessoal pesquisável de referências. A proposta inicial guarda metadados, URLs e anotações.

| Campo | Tipo e regra proposta |
| --- | --- |
| Título e tipo | Título obrigatório. Tipos propostos: livro, artigo, link e outro. |
| Autor ou fonte | Texto opcional. |
| URL | Opcional, exceto para itens do tipo link. Validar esquema HTTP ou HTTPS. |
| Estado e categoria | Estado de leitura explícito. Categoria opcional. |
| Notas | Texto opcional, exibido como texto simples. |
| Datas | Data de inclusão e data de conclusão opcional conforme estado. |

Estados propostos: **para consultar**, **em andamento**, **consultado** e **arquivado**. Interface inicial de lista, busca por título ou autor, filtro por tipo e estado e edição do item. Permitir arquivar sem quebrar referências de estudo. Se houver upload após aprovação, definir formatos, limites, metadados, retenção e bucket privado antes de implementar. Abrir links externos com proteção contra acesso à janela de origem.

**Critérios para aceite** — Cadastrar um livro sem URL e um link válido, buscar pelo título, mudar o estado e achar o item arquivado. Endereços com esquemas diferentes de HTTP e HTTPS são recusados.

## Relações e critérios comuns

| Relação | Cardinalidade proposta | Regras |
| --- | --- | --- |
| Meta e projeto | Uma meta pode ter vários projetos; o projeto tem zero ou uma meta. | Arquivar preserva vínculos. Desvincular é ação explícita. |
| Projeto e tarefa | Um projeto pode ter várias tarefas; uma tarefa tem um projeto. | Filtrar arquivadas. Manter o proprietário consistente. |
| Matéria e sessão | Uma matéria pode ter várias sessões; uma sessão tem uma matéria. | Arquivar matéria mantém histórico. |
| Sessão e biblioteca | Uma sessão pode citar um item; um item pode ser citado por várias sessões. | Opcional e posterior se a biblioteca ainda não estiver disponível. |

Todos os módulos partem de propriedade por conta. Validações previstas incluem restrições da base, políticas de leitura e escrita por proprietário e chaves compostas nos vínculos para bloquear referências entre contas. Datas de prazo são datas locais. Os testes devem incluir edição, arquivamento, estados inválidos, vínculos cruzados e navegação por teclado e em tela pequena. O primeiro recorte usa arquivamento reversível. Uma política de exclusão permanente e retenção requer decisão separada.

## Decisões para aprovação

1. Confirmar se o primeiro recorte de cada módulo atende e ordenar as entregas. Sugestão: metas e projetos em uma entrega, estudos e biblioteca em outra.
2. Confirmar tipos de progresso de metas e se o vínculo opcional a projetos basta. Decidir sobre hábitos, tarefas e qualquer cálculo automático de progresso.
3. Confirmar estados de projetos e tarefas e a regra de conclusão explícita. Decidir se alguma integração com a agenda entra já na primeira entrega.
4. Confirmar estudos por matéria e sessões realizadas, unidade em minutos e vínculo opcional à biblioteca. Decidir se planejamento futuro é apenas da agenda.
5. Confirmar quais tipos entram na biblioteca e se a primeira versão usa somente metadados e links ou inclui arquivos.
6. Confirmar arquivamento, relações opcionais e fronteiras de exclusão. Decidir se haverá checklists independentes dos hábitos e das tarefas de projetos.
