# Roteiro da versão pessoal no iPhone

Use somente as duas contas fictícias e o endereço privado entregues para a homologação. Faça os testes físicos depois da autorização. Ao terminar cada linha, anote **Passou**, **Falhou** ou **Não testado**, e descreva o que apareceu, sem fotografar senhas ou registros privados.

| Etapa | O que fazer | O que deve acontecer |
| --- | --- | --- |
| Instalar | Abra o endereço no Safari, toque em Compartilhar, escolha Adicionar à Tela de Início e toque no ícone criado. | A interface abre pelo ícone. Na primeira vez exige login. |
| Sessão | Entre na conta A. Feche o app e abra novamente. Depois saia e reabra. | A sessão válida permite reabrir. Após sair, o app pede login e remove a cópia offline do aparelho. |
| Aparência e navegação | Escolha Rosé & Amora e alterne tema claro e escuro. Percorra as áreas em retrato e paisagem. Faça uma rodada com VoiceOver. | O tema é salvo por conta. Botões e campos têm rótulos legíveis. O teclado e a navegação não escondem a confirmação. |
| Ditado e Aurora | No campo da Aurora, use o microfone do teclado e dite “gastei doze reais na feira ontem; bebi 250 ml”. Confira o texto antes de enviar. Depois tente uma correção de data e peça um balanço. | A despesa e a hidratação vão às áreas corretas. A Aurora pede esclarecimento se a intenção for ambígua e não grava duas vezes ao revisar uma resposta. |
| Notificações | No piloto autorizado, aceite avisos pelo próprio app, agende um lembrete fictício e feche o app. Bloqueie a tela. Depois teste reagendar e cancelar. | Chega um aviso genérico no horário previsto, sem detalhes privados. A hora cancelada fica em silêncio. Se só houver simulação, marque entrega física como **Não testado**. |
| Offline | Prepare a cópia offline num aparelho pessoal com a senha da fila. Ative modo avião, feche e reabra pelo ícone. Consulte a cópia, guarde um rascunho, desative modo avião e revise o envio. | Sem senha a cópia não abre. O rascunho aparece para revisar e chega ao destino uma vez. Registros que não integram a cópia exigem conexão. |
| Backup | Com a conta A, use um documento fictício com anexo, faça a cópia cifrada e restaure em homologação com a mesma conta. Repita a restauração. | O anexo e seus vínculos aparecem uma vez. Um anexo existente com outros bytes permanece intacto. |
| Isolamento | Saia da conta A e entre na B. Procure um nome de teste da primeira conta e tente validar a cópia da A usando a B. | A busca não mostra os dados da A e a cópia é recusada. |

Para o retorno, registre versão do iOS, modelo do aparelho, etapa e resultado. As falhas de privacidade, perda de dados ou aviso duplicado precisam ser resolvidas antes da liberação.

Na conta A, importe o [planejamento fictício](IMPORTACAO-PLANEJAMENTO-2027.md). Antes da confirmação, confira se nenhum registro foi criado. Depois, confira um vínculo entre meta e projeto e procure os dados na conta B para validar o isolamento. Em Evolução, registre um acontecimento previsto e confira que o prazo dependente só aparece depois de confirmar a data real. Ao fim de uma revisão trimestral, selecione duas propostas e desmarque uma. Confira que apenas a selecionada foi aplicada.

### Importação anual e Agenda

1. Use o pacote fictício com mais de 16 gravações de Agenda e Hábitos. Com VoiceOver, abra a prévia e confira o total e os vínculos. Feche a tela sem confirmar e verifique que os dados seguem como estavam.
2. Confirme e interrompa a conexão antes da resposta. Volte ao aplicativo, reconecte e selecione o mesmo arquivo. O app deve informar que ele já foi aplicado ou permitir confirmar novamente, conforme o resultado da primeira tentativa.
3. Em outra sessão da conta A, tente incluir um compromisso no mesmo horário da proposta confirmada. Confira a mensagem e a existência de apenas uma reserva. Teste também na conta B, que deve manter uma agenda independente.
4. Na conta A, confirme um acontecimento fictício e confira a ativação do hábito vinculado e o prazo dependente. Compare a data da primeira avaliação com a previsão em Evolução.
5. Reverta o pacote. Confira que os hábitos foram desativados, as ocorrências arquivadas e os registros anteriores preservados. Repita o exercício com um horário modificado para verificar que a reversão é bloqueada.

No [arquivo fictício completo](../test/fixtures/planejamento-2027-ficticio.json), escolha uma ocorrência semanal a mais de 30 dias. Em outra sessão, tente ocupar aquele horário antes de abrir seu mês na Agenda. A proposta deve ser recusada. Cancele apenas uma ocorrência e confirme que ela libera o horário. Registre duas avaliações em datas previstas, compare o resultado anterior em Evolução e consulte “minhas avaliações” na Aurora. Verifique que ausência de resultado aparece como falta de registro.

Na conta fictícia, dite “Resuma meu planejamento de 2027”. Escolha uma tarefa existente e diga “Priorize [nome da tarefa] hoje”. Consulte as prioridades e tente “Mova [nome da tarefa] de hoje para amanhã”. Verifique que a lista só muda após confirmar. Confira que o prazo e o compromisso da tarefa permanecem nos horários previstos. Em um dia que também tenha uma avaliação, selecione a rotina mínima e confirme que a avaliação continua separada.
