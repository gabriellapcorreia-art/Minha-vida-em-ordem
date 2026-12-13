# Grupo 1 e homologação gratuita

A ordem adotada é Organização cotidiana, Planejamento e produtividade, Gestão pessoal e familiar e Demais áreas. Os grupos posteriores ficam preservados até a cobertura aplicável do primeiro grupo ser demonstrada em interface, conversa, integração e recuperação de falha.

## Critérios e estado

| Parte | Cobertura desta rodada | O que impede o fechamento |
| --- | --- | --- |
| Agenda | Consulta e alterações conversacionais no ambiente autenticado, vínculo transacional de tarefas já sincronizadas e lembrete que segue novo horário ou cancelamento. | Séries recorrentes editáveis, arquivamento distinto de cancelamento e integração uniforme de todas as origens. |
| Hábitos e rotinas | Consulta, criação, correção de nome, horário, conclusão do dia, arquivamento e reativação. Horário ajusta a seção da rotina. | Repetições personalizadas e alteração de regra sem modificar o histórico de dias anteriores. |
| Checklists | Cadastro, edição e arquivamento da lista e de itens, consulta, adição, correção e conclusão de item manual. Vínculo à Agenda ou hábito pela conversa; interface conserva a ação diretamente na origem. | Conclusão em bloco usando apenas o nome da lista. Prazo avulso e recuperação de itens arquivados foram implementados na interface e na conversa. |
| Lembretes | Cadastro, edição, reagendamento, frequência, arquivo, reativação, conclusão e cancelamento de ocorrência. Compromisso vinculado é fonte da hora e da data. | Integrar cada ocorrência à fila durável de envio e validar notificações de ponta a ponta no iPhone. |
| Hidratação | Cadastro, consulta por dia, correção explícita ou pelo último registro, exclusão lógica por arquivamento. Interface tem edição e reativação. Registros arquivados ficam fora dos totais. | Validar todo o fluxo com ditado e aparelho físico. |
| Página inicial | Resumo consulta agenda, água, hábitos, checklists e lembretes. Ausência de registro de hábito tem mensagem própria. | Abertura integral offline, sincronização de registros legados por evento e cobertura mobile física. |

Comandos para avaliação fictícia:

- “Bebi 250 ml”, seguido de “corrigir para 300 ml” e “consultar hidratação”. Aprove se a correção alterar só o ID do último registro na conversa. A referência expira em dez minutos. 
- “Criar checklist: Manhã”, “adicionar checklist: Manhã | Separar caderno” e “concluir checklist: Manhã | Separar caderno”. Aprove se reexecutar a marca não duplicar o dia.
- “Criar lembrete: Preparar | amanhã | 14h”. Vincule a um compromisso com “vincular lembrete: Preparar | Revisão”. Reagende a origem e confirme que o lembrete acompanha a mudança.
- Em contexto autenticado, “reagendar hábitos: Alongamento | 17h”. Aprove se a rotina mostrar o hábito na tarde sem reescrever as marcações históricas.
- Com a página aberta uma vez online, desconecte e recarregue. Deve abrir apenas uma tela pública de reconexão. As respostas autenticadas e dados pessoais nunca entram no cache. Os rascunhos cifrados continuam sendo uma função separada.

## Homologação privada com orçamento zero

1. Usar Supabase CLI e Docker em equipamento existente que possa permanecer ligado durante o piloto. A instalação seria uma pilha separada, com projeto, volumes, backups e contas sintéticas exclusivos. O GitHub Actions continua útil para comprovar migrações e isolamento em ambiente descartável.
2. Manter Auth, PostgREST e Storage em loopback. Apresentar a aplicação somente na rede local confiável, atrás de acesso privado autenticado e HTTPS com certificado confiável pelo iPhone. O plano atual preserva o servidor vinculado a loopback. A configuração dessa entrada privada precisa de aprovação do dispositivo e da rede do piloto. Não publicar portas do banco.
3. Criar duas contas fictícias com privilégios equivalentes, testar RLS e impedir que a credencial de serviço saia do processo servidor. Simular perda de sessão, dispositivo revogado, falha de energia e restauração em segundo volume.
4. Antes de migrar para uso pessoal, validar backup cifrado, rotina de desligamento e tamanho dos documentos. O manifesto segmentado de laboratório restaura um documento fictício de 19 MB por blocos de até 4 MB e aborta o destino temporário quando falta uma parte. O exportador atual mantém 18 MB para fotos externas. O avanço de restauração depende de isolamento de anexos, leitura progressiva e verificação antes de publicar referências.
5. Sem equipamento para manter a pilha ativa, uma conta Supabase Free separada seria uma alternativa condicionada às cotas, pausa por inatividade, região e aprovação da fundadora. O ambiente hospedado atual fica fora do piloto.

## iPhone e notificações

Primeiro conferir a PWA em Safari e pela Tela de Início, em aparelho com suporte a Web Push para apps instalados. Validar permissão a partir de gesto, notificação genérica, tela bloqueada, abertura no destino, troca de rede, revogação, reagendamento e cancelamento. No laboratório, validar fila e respostas 201, 410 e erros temporários em HTTPS local. O teste de entrega real exige autorização de rede, dispositivo e inscrição. Não ativar emissor externo durante o desenvolvimento.

## ChatGPT, provedores e continuidade

O alias oficial `chat-latest` aponta para o Instant atual do ChatGPT e pode mudar de snapshot. A OpenAI documenta endpoints Responses e Chat Completions, entrada de texto e imagem, função chamável e saída estruturada. Preço padrão de US$ 5 por milhão de tokens de entrada, US$ 0,50 com cache e US$ 30 de saída. O nível gratuito aparece como indisponível. Com 1.000 tokens de entrada e 240 de saída, uma chamada custaria cerca de US$ 0,0122. O teste só compara respostas fictícias. [Ficha oficial](https://developers.openai.com/api/docs/models/chat-latest) · [Preços](https://developers.openai.com/api/docs/pricing)

A integração oficial candidata é um app para ChatGPT com Apps SDK e servidor MCP remoto, com OAuth 2.1 e PKCE. A sessão ChatGPT é separada da sessão Minha Vida em Ordem. A identidade que filtra os registros vem do token validado pelo aplicativo. Começar com escopo de leitura revogável, adicionar escrita separadamente com confirmação e idempotência, e registrar alterações por conta. Evitar documentos, saúde, crianças e dados financeiros na primeira prova. A disponibilidade de instalação depende do plano, workspace e controles da conta. Esse app recebe apenas argumentos de ferramentas e permissões conferidas, sem importar automaticamente conversas nem memória da conta. [Autenticação do Apps SDK](https://developers.openai.com/apps-sdk/build/auth) · [Conectores e MCP](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)

A identidade da assistente continua nas preferências da conta, e a memória autorizada é interpretada pelas regras locais. O contexto de correção da conversa fica separado, ligado ao ID do registro, à data e à vida da sessão. Essa distinção permite substituir o provedor preservando perfil, memória, decisões de segurança e auditoria do aplicativo.
