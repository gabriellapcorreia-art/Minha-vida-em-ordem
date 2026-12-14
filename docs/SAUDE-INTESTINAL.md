# Saúde Intestinal · Grupo 3

Planejamento aprovado para desenvolvimento após a conclusão dos Grupos 1 e 2.

## Registro e calendário

A subseção de Saúde terá um registro rápido no dia atual e acesso às datas anteriores. Na tela inicial, a usuária poderá ativar um atalho discreto e ocultá-lo a qualquer momento. O calendário mensal usará ícones e rótulos acessíveis, com a paleta Rosé & Amora disponível entre as escolhas.

| Estado do dia | Indicação visual |
| --- | --- |
| Uma ou mais evacuações sem dificuldade registrada | Cocô feliz |
| Uma ou mais evacuações com dificuldade | Cocô com expressão intermediária |
| Ausência explicitamente confirmada | Cocô triste |
| Dia sem informação | Indicador neutro |

Cada evacuação terá um identificador próprio e data no fuso da conta. Um dia pode reunir várias evacuações, com horário opcional. Escala de Bristol de 1 a 7 com ilustração e descrição acessível, esforço, dor, inchaço, sensação de evacuação incompleta e observações são opcionais. Uma confirmação de ausência contradiz uma evacuação já registrada para o mesmo dia. Nessa situação, pedir revisão e identificar o registro a corrigir. Permitir edição, correção retroativa e histórico por identificador. Repetir o envio da mesma operação deve produzir um único registro. Registros novos e intencionais no mesmo dia podem coexistir.

O balanço semanal e mensal apresenta dias com evacuação, total de ocorrências, dias explicitamente sem evacuação e dias sem informação. A sequência consecutiva conta apenas dias confirmados e é interrompida ao encontrar um dia sem registro. Quaisquer cruzamentos com hidratação, alimentação, medicamentos e suplementos mostram informações registradas no mesmo período sem inferir causa. Se o aplicativo ainda não tiver uma fonte de alimentação, mostrar a indisponibilidade desse cruzamento.

## Aurora e privacidade

A interpretação local contempla “Fiz cocô hoje”, “Hoje não consegui evacuar”, “Consegui, mas tive muita dificuldade”, “Quantos dias estou sem evacuar?” e “Como foi meu intestino neste mês?”. Datas retroativas devem ser explícitas ou resolvidas pelo contexto. Correções consultam o registro existente. Se houver mais de um candidato, a assistente pede hora ou outra referência discriminante.

Os dados são de saúde, associados à conta e protegidos por autenticação e isolamento de armazenamento. Não serão enviados a provedores externos de IA por padrão. Os lembretes são opt-in e personalizáveis, com texto genérico na tela bloqueada. As orientações são informativas e encaminham a atendimento quando apropriado, sem diagnóstico automático, prescrição ou ajuste de tratamento.

## Critérios de aceitação

Validar as quatro situações do calendário e a acessibilidade dos ícones, múltiplas ocorrências no mesmo dia, correção retroativa, duplicidade, cálculo de sequência com lacunas, isolamento e exclusão do contexto externo, restauração cifrada e ausência de conteúdo sensível em notificações. Verificar o registro rápido em tela estreita e o ditado em aparelho autorizado.

## Implementação em desenvolvimento

A tela de Saúde oferece formulário rápido, estados acessíveis, calendário até a data nos períodos diário, semanal e mensal, contagem de dias e ocorrências, edição e arquivo com histórico. A Aurora local interpreta registros e consultas, mostra identificadores para correções ambíguas e exige confirmação. O lembrete opt-in usa texto genérico. Os cruzamentos apresentam hidratação, atividade e registros de medicamentos e suplementos no mesmo período. A fonte de alimentação ainda não está integrada.

O atalho discreto é opt-in. Ainda faltam os dados de alimentação, ilustrações próprias para Bristol e o teste físico de ditado e notificações. A suíte autenticada verifica registros individuais e exportação no workspace com isolamento de conta.

O checkpoint `3cb50a2` passou no [GitHub Actions](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49334097630), incluindo Chromium, registros independentes, correção e restauração cifrada com isolamento. O teste físico e a liberação de uso real seguem pendentes.
