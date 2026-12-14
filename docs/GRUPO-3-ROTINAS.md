# Grupo 3 · Matriz de aceitação

| Área | Fluxos exercitados | Validação |
| --- | --- | --- |
| Finanças | Despesa e consulta, vínculo a Família e Saúde e isolamento. A cobertura anterior de cartões, faturas, extratos e estornos integra a suíte de regressão. | Mês fictício autenticado |
| Casa | Conclusão com Agenda, Hábitos e reposição. Reversão arquiva apenas a pendência criada pelo lote. Alteração posterior ou compra atendida impede a reversão integral. | Duas sessões autenticadas e consulta privada por conta |
| Beleza | Conclusão conjunta com Agenda, Hábitos e checklist. Frequência e produto a partir da vigência. Exceções individuais com compromisso próprio e preservação do identificador ao adiar. | Cenário autenticado e checklist misto |
| Saúde geral | Consultas, exames, laudo privado, despesas e retorno ginecológico. Ciclo observado e sintomas corrigíveis. Reagendamento e encerramento do lembrete de retorno. | Cenário mensal autenticado, trilha restaurada e lembrete simulado |
| Saúde Intestinal | Quatro estados, Bristol, correção retroativa, alimentação, hidratação, sintomas e utilização registrada, sem inferência causal. | Cenário mensal e regressão da interface |
| Atividade Física | Medidas, bioimpedância, comparações e metas. Upload e visualização de fotografia privada, troca, desvinculação, isolamento e restauração cifrada. | Chromium em tela estreita, conta separada e cópia cifrada restaurada |
| Família | Recorrência, mudança de referências, edição, reagendamento, cancelamento e arquivo em oito modalidades. Preservação de dependentes, duração e ID da Agenda. | Chromium em tela estreita, mês integrado em duas sessões e conta separada |

O Grupo 3 foi encerrado em desenvolvimento no checkpoint `30f9f40`, com 261 testes aprovados na [execução descartável 49407683840](https://github.com/gabriellapcorreia-art/Minha-vida-em-ordem/actions/runs/49407683840). O mês integrado cobriu as sete áreas em duas sessões, com conta separada, backup cifrado e restauração. As provas usam contas e conteúdo fictícios. Os encerramentos dos Grupos 1 e 2 foram preservados.

## Homologação posterior

Homologação privada persistente, notificações reais, ditado no iPhone, funcionamento offline integral, restauração de anexos maiores e integração oficial com ChatGPT ficam na etapa transversal. A IA externa segue desativada. A aprovação em Chromium e Supabase descartável é de desenvolvimento.
