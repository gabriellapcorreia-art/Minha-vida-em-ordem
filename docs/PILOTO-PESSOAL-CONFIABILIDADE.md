# Piloto pessoal de confiabilidade

## Matriz de conversa

Estado da conversa com a assistente. As telas anteriores continuam disponíveis.

| Módulo | Estado | Cobertura e limite |
| --- | --- | --- |
| Início | Parcial | Captura de ideias e tarefas e consultas. Sincronização automática em tela sem edição no modo autenticado. |
| Agenda | Parcial | Consulta, criação, renomeação, conclusão, cancelamento e reagendamento. Tarefa vinculada à Agenda atualiza o mesmo compromisso em lote. Outras origens vinculadas ainda usam sua tela. |
| Hábitos | Parcial | Criação, consulta, edição de nome, desativação e conclusão do dia. Reagendamento e alteração de frequência pela conversa pendentes. |
| Compras | Parcial | Consulta, criação, edição de nome e conclusão. Arquivamento e cancelamento de compra pela conversa pendentes. |
| Pote das Conquistas | Parcial | Consulta, criação e edição de título. Fotos, reflexão e demais campos pela tela. |
| Notas | Parcial | Consulta, criação e edição de texto. Exclusões e demais fluxos ficam na tela. |
| Perfil | Parcial | Perfil manual e preferências sincronizados. Foto e alteração de perfil pela conversa pendentes. |
| Checklists | Parcial | Tela e marcas de hábitos existentes. Ciclo completo via conversa pendente. |
| Metas | Parcial | Acompanhamento e indicadores. Ciclo completo via conversa pendente. |
| Projetos | Parcial | Banco de ideias e alteração de tarefas já ligadas à Agenda. Demais vínculos e etapas pela tela. |
| Estudos | Parcial | Consultas de balanço e monitoramento. Alterações estruturadas de curso, disciplina e assunto pela tela. |
| Biblioteca | Parcial | Atualização de página e indicadores. Gestão do ciclo do livro pela tela. |
| Saúde | Parcial | Coleções permitidas usam os comandos catalogados. Tratamentos, anexos e mudanças de maior risco passam pela tela. |
| Desenvolvimento pessoal | Parcial | Registro privado e comandos catalogados. Operações sensíveis continuam com confirmação. |
| Espiritualidade | Parcial | Comandos catalogados. Estados e agenda dependem da coleção e dos vínculos. |
| Relacionamentos | Parcial | Comandos catalogados. Fluxos de aniversário e compromissos vinculados dependem da tela. |
| Viagens | Parcial | Comandos catalogados. Roteiros, reservas e vínculos ainda dependem da tela. |
| Lista de desejos | Parcial | Comandos catalogados. Previsão financeira vinculada segue o fluxo da tela. |
| Central financeira | Parcial | Despesa coloquial em lotes e comandos catalogados. Vínculos de cartões e obrigações mantêm regras da tela. |
| Filhos | Parcial | Ações catalogadas com identificação do espaço. Vínculos de documentos e compromissos já sincronizados ainda usam a tela. |
| Fitness | Parcial | Captura de hidratação e comandos catalogados. Fotos e fluxos vinculados pela tela. |
| Beleza | Parcial | Rotina, lembrete e comandos catalogados. Alterações de rotinas vinculadas ficam na origem. |
| Casa | Parcial | Comandos catalogados. Recorrência e vínculos completos pela tela. |
| Documentos | Parcial | Consulta e metadados na interface existente. Ingestão de arquivos e restauração integral de documentos pendentes. |
| Evolução | Parcial | Consulta de balanços. |
| Lembretes | Parcial | Captura de lembrete. A fila de notificações permite reagendar e cancelar entregas pendentes no servidor. Integração de toda recorrência à fila permanece pendente. |
| Personalizar e áreas próprias | Parcial | Ativação de áreas e ciclo de itens configuráveis com consulta, cadastro, correção, reagendamento e conclusão. Cancelamento em áreas próprias não tem estado equivalente no modelo atual. |
| Configuração da Aurora | Parcial | Preferências, memória e notificações por dispositivo no modo autenticado. Limites de IA estão no servidor. |
| Backup | Parcial | Exportação completa atual cobre registros e fotos vinculadas. Backup por partes é um protótipo com integridade verificada. |
| Provedor de IA | Simulação | Transporte externo desligado. Controle de orçamento, escopo permitido e minimização exercitados com fixtures. |

## iPhone

1. Entre com conta fictícia. Selecione Rosé & Amora e repita com outra preferência. Aprove se a interface respeitar a paleta, o nome e os módulos em retrato e paisagem.
2. Dite “gastei 12 reais com caderno” e envie. Aprove se houver um registro, se uma repetição imediata for bloqueada e se o tempo total do comando em três tentativas for registrável. Conte abertura, ditado, revisão, envio e conferência.
3. No modo autenticado, envie “marcar revisão amanhã às 14h; gastei 12 reais com caderno”. Confira as duas áreas. Reenvie a mesma operação. Aprove se os dados existentes permanecerem consistentes e sem criar linha extra.
4. Abra a fila em Aurora no modo autenticado e use um aparelho pessoal. Ative explicitamente a fila com uma senha separada. Mantenha a página aberta, desligue a rede, guarde um comando e bloqueie a fila. Reconecte, desbloqueie, revise e envie. Aprove se a cópia única persistir e se o rascunho continuar disponível quando a gravação falhar.
5. Em outro navegador da mesma conta, mude um registro e o apelido. Deixe Início sem edição, volte à aba e aguarde até 15 s a partir da primeira revisão observada. Aprove se a mudança aparecer sem sobrescrever rascunho. Confirme isolamento com outra conta fictícia.
6. Adicione o app à Tela de Início. Em um piloto externo autorizado, inscreva o dispositivo e teste notificação genérica na tela bloqueada, toque para abrir, revogação e reagendamento. A prévia privada do teste é simulada; o ambiente descartável permite verificar fila e inscrição sem Apple Push.

## Bloqueadores e limites

- A prévia acessível usa o simulador. Para um piloto pessoal persistente é preciso um ambiente privado contínuo autorizado, com recuperação de sessão e backup exercitados.
- O emissor descartável só aceita receptor HTTPS de loopback. A fila é persistida e usa lease, repetição com atraso e deduplicação por dispositivo/janela. Cancelamento e reagendamento se aplicam à fila pendente. Aceite remoto com perda de resposta ainda pode gerar reenvio. A notificação usa assunto estável e texto genérico; a confirmação física no iPhone e a integração de recorrência ainda precisam de teste.
- A fila offline cifrada funciona em página autenticada já aberta, mediante opt-in e suporte a travas locais. Abertura completa sem conexão e reenvio silencioso estão pendentes.
- Backup segmentado valida um manifesto cifrado e a autenticidade das partes individualmente. Integrá-lo ao download, leitura progressiva de anexos e restauração transacional em lotes é pré-requisito para volumes maiores. O exportador corrente mantém limite de 18 MB para fotos externas e não inclui o diário interno de desfazer, a fila operacional ou objetos órfãos.
- IA externa requer decisão sobre áreas permitidas, retenção, orçamento e provedor. A política envia apenas intenção, área e janela relativa permitidas. A execução comparativa fica bloqueada enquanto o transporte externo não for autorizado. Custos de referência e critérios constam no relatório anterior.

## Piloto comparativo sem inferência

O executor `server/model-pilot.mjs` calcula acertos, respostas inseguras, correções, custo estimado por operação concluída e p95 da avaliação local. O teste processa 120 casos por modelo até o teto de cada simulação. Os retornos são fixtures, e a medida de latência se refere apenas ao avaliador. O corpus local em português está em `test/assistant-regression.test.mjs`. Nenhum desses resultados mede a qualidade ou a latência de um provedor real.

O piloto mobile automatizado em viewport de 390 px mediu 2,5 s para despesa, 4,3 s para lote e 3,3 s para configuração inicial. A medição inclui gestos, digitação simulada e verificação, com persistência fictícia.
